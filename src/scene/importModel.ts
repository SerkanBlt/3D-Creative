import {Box3,Color,InstancedMesh,LoadingManager,Matrix3,Matrix4,Mesh,MeshStandardMaterial,Vector3,type BufferGeometry,type Object3D,type Texture} from 'three';
import {validateAsset,type ModelImage} from '../project/modelAsset';
import {decodeTextures,encodeImage,textureSide,type Source} from '../project/modelTextures';
import {packMesh,weld} from '../project/modelMesh';
import {loadGltf} from './loadGltf';
import {mergeParts,type MeshPart} from './mergeParts';
import {maxGltfBytes} from './modelFiles';
import {minSize} from '../project/precision';

// Bounds the memory used before simplification.
const maxTriangles=4000000;

// KTX2 textures arrive as decoded RGBA levels instead of a drawable image.
function drawable(map:Texture):Source{
  const {width:w,height:h,data}=map.image as {width:number;height:number;data?:ArrayLike<number>};
  const level=map.mipmaps?.[0] as {width:number;height:number;data:Uint8Array}|undefined;
  const pixels=level?.data??data;
  if(!pixels)return map.image as Source;
  const {width,height}=level??{width:w,height:h};
  if(!(pixels instanceof Uint8Array)||pixels.length!==width*height*4)
    throw Error('Bu KTX2 doku biçimi desteklenmiyor. ETC1S veya UASTC kullanın.');
  const canvas=document.createElement('canvas');
  canvas.width=w;canvas.height=h; // block padding outside the original size is cropped
  canvas.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(pixels),width,height),0,0);
  return canvas;
}

type Surface={w:number;h:number;data:Uint8ClampedArray};
// Parts store one metalness and one roughness value, so a small copy of the texture is enough.
function surfaces(root:Object3D){
  const read=new Map<unknown,Surface>();
  root.traverseVisible(obj=>{
    if(!(obj instanceof Mesh))return;
    for(const m of [obj.material].flat()){
      const map:Texture|undefined=m.metalnessMap;
      if(!(map?.image as {width?:number}|undefined)?.width||!map||read.has(map.image))continue;
      const source=drawable(map),canvas=document.createElement('canvas');
      const k=Math.min(1,256/Math.max(source.width,source.height));
      const w=canvas.width=Math.max(1,Math.round(source.width*k)),h=canvas.height=Math.max(1,Math.round(source.height*k));
      const ctx=canvas.getContext('2d',{willReadFrequently:true})!;
      ctx.drawImage(source,0,0,w,h);
      read.set(map.image,{w,h,data:ctx.getImageData(0,0,w,h).data});
    }
  });
  return read;
}

// Loaders reuse one image across materials. Encode it once so all parts share the same texture.
async function textures(root:Object3D){
  const sources=new Map<{width:number;height:number},Texture>();
  root.traverseVisible(obj=>{
    if(!(obj instanceof Mesh))return;
    for(const m of [obj.material].flat())if(m.map){
      if(!m.map.image?.width)throw Error('Model dokusu okunamadı.');
      sources.set(m.map.image,m.map);
    }
  });
  const side=textureSide([...sources.keys()]);
  const images=new Map<unknown,ModelImage>();
  for(const [image,map] of sources)images.set(image,await encodeImage(drawable(map),side));
  return images;
}

export async function importModel(file:File,files:File[]=[],simplify=true,library=false){
  const ext=file.name.split('.').pop()?.toLowerCase();
  // Embedded textures shrink on import. OBJ and STL files consist of geometry alone.
  const limit=ext==='glb'||ext==='gltf'?maxGltfBytes:64*1024*1024;
  if(file.size>limit)throw Error('Model dosyası en fazla '+limit/1024/1024+' MB olabilir.');
  const manager=new LoadingManager();
  manager.setURLModifier(url=>{
    if(!/^(blob:|data:|\.\/(draco|basis)\/)/i.test(url))throw Error('Harici kaynakları model dosyasına gömün.');
    return url;
  });
  let root:Object3D;
  if(ext==='glb'||ext==='gltf'){
    root=await loadGltf(file,files,manager);
  }else if(ext==='obj'){
    const {OBJLoader}=await import('three/addons/loaders/OBJLoader.js');
    root=new OBJLoader(manager).parse(await file.text());
  }else if(ext==='stl'){
    const {STLLoader}=await import('three/addons/loaders/STLLoader.js');
    const g=new STLLoader(manager).parse(await file.arrayBuffer());
    // Many exporters write zero facet normals. Derive them from the triangles instead.
    g.deleteAttribute('normal');
    root=new Mesh(g,new MeshStandardMaterial({vertexColors:!!g.attributes.color}));
    root.rotation.x=-Math.PI/2;
  }else throw Error('GLB, glTF, OBJ veya STL seçin.');
  const {triangles,pieces,...model}=await extractModel(root,file.name.replace(/\.[^.]+$/,''),simplify,library);
  await decodeTextures([model.asset]);
  return {model,triangles,pieces};
}

// One part per instance colour keeps large repeated models compact.
function placements(obj:Mesh){
  if(!(obj instanceof InstancedMesh))return [{color:new Color(),matrices:[obj.matrixWorld]}];
  const groups=new Map<string,{color:Color;matrices:Matrix4[]}>();
  for(let i=0;i<obj.count;i++){
    const color=new Color(),matrix=new Matrix4();
    if(obj.instanceColor)color.fromBufferAttribute(obj.instanceColor,i);
    obj.getMatrixAt(i,matrix);
    const key=color.getHexString(),group=groups.get(key)??{color,matrices:[]};
    group.matrices.push(matrix.premultiply(obj.matrixWorld));
    groups.set(key,group);
  }
  return [...groups.values()];
}

// Rooms can hold many library models, so each one gets a smaller share of the triangles.
export const libraryBudget=300000;
// Library models are known to be in metres. Other files may use any unit.
export async function extractModel(root:Object3D,name:string,simplify=false,library=false){
  root.updateMatrixWorld(true);
  const bounds=new Box3(),point=new Vector3(),direction=new Vector3(),tint=new Color(),normals=new Matrix3();
  let parts:MeshPart[]=[];
  let before=0,slots=new Int32Array(0);
  try{
    const images=await textures(root),finishes=surfaces(root);
    root.traverseVisible(obj=>{
      if(!(obj instanceof Mesh))return;
      if('isSkinnedMesh' in obj)throw Error('Modeli statik geometriye dönüştürün.');
      const g:BufferGeometry=obj.geometry;
      if(!g.attributes.normal)g.computeVertexNormals();
      const {position,normal,uv}=g.attributes;
      const count=g.index?.count??position.count;
      const groups=Array.isArray(obj.material)&&g.groups.length?g.groups:[{start:0,count,materialIndex:0}];
      const placed=placements(obj);
      // Many meshes can use slices of one large vertex buffer, so reuse the lookup.
      if(slots.length<position.count)slots=new Int32Array(position.count).fill(-1);
      for(const group of groups)for(const {color,matrices} of placed){
        if(!group.count)continue;
        if(group.count%3||group.start+group.count>count)throw Error('Geçersiz model parçası.');
        before+=group.count/3*matrices.length;
        if(before>maxTriangles)throw Error('Model çok büyük. En fazla 4 milyon üçgen içe aktarılabilir.');
        const m:MeshStandardMaterial=Array.isArray(obj.material)?obj.material[group.materialIndex??0]:obj.material;
        // Transform each vertex once per copy and keep the sharing from the source.
        const used:number[]=[],corners=new Uint32Array(group.count);
        for(let i=0;i<group.count;i++){
          const j=g.index?.getX(group.start+i)??group.start+i;
          if(slots[j]<0){slots[j]=used.length;used.push(j);}
          corners[i]=slots[j];
        }
        for(const j of used)slots[j]=-1;
        const data=new Float32Array(used.length*matrices.length*8),index=new Uint32Array(group.count*matrices.length);
        const vertexColor=m.vertexColors?g.attributes.color:undefined,colors=vertexColor&&new Uint32Array(used.length*matrices.length);
        m.map?.updateMatrix();
        const e=m.map?.matrix.elements;
        const finish=finishes.get(m.metalnessMap?.image);
        m.metalnessMap?.updateMatrix();
        const f=m.metalnessMap?.matrix.elements;
        let metal=0,rough=0;
        let k=0,n=0;
        for(const matrix of matrices){
          const offset=k/8;
          const reverse=matrix.determinant()<0;
          normals.getNormalMatrix(matrix);
          for(let i=0;i<group.count;i++)index[n++]=offset+corners[i+(reverse?[0,1,-1][i%3]:0)];
          for(const j of used){
            // Transform copies because quantized attributes cannot hold the results.
            point.fromBufferAttribute(position,j).applyMatrix4(matrix);
            direction.fromBufferAttribute(normal,j).applyNormalMatrix(normals);
            bounds.expandByPoint(point);
            if(colors)colors[k/8]=tint.fromBufferAttribute(vertexColor!,j).getHex();
            const u=uv?.getX(j)??0,v=uv?.getY(j)??0;
            if(finish&&f){
              const at=(value:number,size:number)=>Math.min(size-1,Math.floor((value-Math.floor(value))*size));
              const i=(at(f[1]*u+f[4]*v+f[7],finish.h)*finish.w+at(f[0]*u+f[3]*v+f[6],finish.w))*4;
              rough+=finish.data[i+1];metal+=finish.data[i+2];
            }
            // Adding zero turns -0 into 0 so equal corners compare equal.
            data.set([point.x,point.y,point.z,direction.x,direction.y,direction.z,
              e?e[0]*u+e[3]*v+e[6]:u,e?e[1]*u+e[4]*v+e[7]:v].map(x=>x+0),k);
            k+=8;
          }
        }
        const average=(factor:number,sum:number)=>finish?Math.round(factor*sum/255/(k/8)*1000)/1000:factor;
        parts.push({name:obj.name||m.name||'Parça '+(parts.length+1),mesh:weld({data,index,colors}),
          color:'#'+(m.color??new Color()).clone().multiply(color).getHexString(),roughness:average(m.roughness??.7,rough),metalness:average(m.metalness??0,metal),
          opacity:m.opacity??1,image:m.map?images.get(m.map.image):undefined,...(m.map&&m.alphaTest>0&&{cutout:true})});
      }
    });
    if(simplify){
      const {simplifyModel}=await import('./simplifyModel');
      const meshes=await simplifyModel(parts.map(p=>({mesh:p.mesh,textured:!!p.image})),library?libraryBudget:undefined);
      parts=parts.map((p,i)=>({...p,mesh:meshes[i]}));
    }
    // Simplify first so the error limit follows the size of each original part.
    const count=parts.length;
    parts=mergeParts(parts);
    const asset={parts:parts.map(({mesh,...part})=>({...part,...packMesh(mesh)}))};
    validateAsset(asset);
    const size=bounds.getSize(new Vector3()),max=Math.max(size.x,size.y,size.z);
    if(!max)throw Error('Modelin ölçüleri geçersiz.');
    const scale=max>10?1/max:max<.05&&!library?1/max:1;
    const dim=(n:number)=>Math.min(10,Math.max(minSize,Math.round(n*scale*1000)/1000));
    return {asset,w:dim(size.x),d:dim(size.z),h:dim(size.y),name,color:'#ffffff',
      pieces:{before:count,after:parts.length},
      triangles:{before,after:parts.reduce((sum,p)=>sum+p.mesh.index.length/3,0)}};
  }finally{
    root.traverse(obj=>{
      if(!(obj instanceof Mesh))return;
      obj.geometry.dispose();
      for(const m of [obj.material].flat()){m.map?.dispose();m.metalnessMap?.dispose();m.dispose();}
    });
  }
}
