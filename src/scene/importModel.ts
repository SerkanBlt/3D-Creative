import {Box3,BufferGeometry,Color,Float32BufferAttribute,LoadingManager,Mesh,MeshStandardMaterial,Vector3,type Object3D,type Texture} from 'three';
import {pack,validateAsset,type ModelImage,type ModelPart} from '../project/modelAsset';
import {decodeTextures,encodeImage,textureSide,type Source} from '../project/modelTextures';
import {loadGltf} from './loadGltf';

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

export async function importModel(file:File){
  const ext=file.name.split('.').pop()?.toLowerCase();
  // Embedded textures shrink on import. OBJ and STL files consist of geometry alone.
  const limit=ext==='glb'||ext==='gltf'?256:64;
  if(file.size>limit*1024*1024)throw Error('Model dosyası en fazla '+limit+' MB olabilir.');
  const manager=new LoadingManager();
  manager.setURLModifier(url=>{
    if(!/^(blob:|data:|\.\/(draco|basis)\/)/i.test(url))throw Error('Harici kaynakları model dosyasına gömün.');
    return url;
  });
  let root:Object3D;
  if(ext==='glb'||ext==='gltf'){
    root=await loadGltf(await file.arrayBuffer(),manager);
  }else if(ext==='obj'){
    const {OBJLoader}=await import('three/addons/loaders/OBJLoader.js');
    root=new OBJLoader(manager).parse(await file.text());
  }else if(ext==='stl'){
    const {STLLoader}=await import('three/addons/loaders/STLLoader.js');
    root=new Mesh(new STLLoader(manager).parse(await file.arrayBuffer()),new MeshStandardMaterial());
    root.rotation.x=-Math.PI/2;
  }else throw Error('GLB, gömülü glTF, OBJ veya STL seçin.');
  const model=await extractModel(root,file.name.replace(/\.[^.]+$/,''));
  await decodeTextures([model.asset]);
  return model;
}

// Quantized attributes cannot hold transformed coordinates.
function floats(g:BufferGeometry,key:'position'|'normal'){
  const source=g.getAttribute(key);
  if(!source||source.array instanceof Float32Array)return;
  const target=new Float32BufferAttribute(source.count*3,3);
  for(let i=0;i<source.count;i++)target.setXYZ(i,source.getX(i),source.getY(i),source.getZ(i));
  g.setAttribute(key,target);
}

export async function extractModel(root:Object3D,name:string){
  root.updateMatrixWorld(true);
  const bounds=new Box3(),point=new Vector3();
  const parts:ModelPart[]=[];
  const geometries=new Set<BufferGeometry>();
  try{
    const images=await textures(root);
    root.traverseVisible(obj=>{
      if(!(obj instanceof Mesh))return;
      if('isSkinnedMesh' in obj||'isInstancedMesh' in obj)throw Error('Modeli statik geometriye dönüştürün.');
      const g:BufferGeometry=obj.geometry.clone();
      geometries.add(g);
      floats(g,'position');floats(g,'normal');
      g.deleteAttribute('tangent');
      g.applyMatrix4(obj.matrixWorld);
      if(!g.attributes.normal)g.computeVertexNormals();
      const {position,normal,uv}=g.attributes;
      const count=g.index?.count??position.count;
      const groups=Array.isArray(obj.material)&&g.groups.length?g.groups:[{start:0,count,materialIndex:0}];
      for(const group of groups){
        if(!group.count)continue;
        if(group.count%3||group.count>2100000||group.start+group.count>count)throw Error('Geçersiz veya çok büyük model parçası.');
        const m:MeshStandardMaterial=Array.isArray(obj.material)?obj.material[group.materialIndex??0]:obj.material;
        const data=new Float32Array(group.count*8);
        const reverse=obj.matrixWorld.determinant()<0;
        m.map?.updateMatrix();
        for(let i=0;i<group.count;i++){
          const offset=group.start+i+(reverse?[0,1,-1][i%3]:0);
          const j=g.index?.getX(offset)??offset;
          point.fromBufferAttribute(position,j);
          bounds.expandByPoint(point);
          const u=uv?.getX(j)??0,v=uv?.getY(j)??0,e=m.map?.matrix.elements;
          data.set([point.x,point.y,point.z,normal.getX(j),normal.getY(j),normal.getZ(j),
            e?e[0]*u+e[3]*v+e[6]:u,e?e[1]*u+e[4]*v+e[7]:v],i*8);
        }
        parts.push({name:obj.name||m.name||'Parça '+(parts.length+1),data:pack(new Uint8Array(data.buffer)),
          color:'#'+(m.color??new Color()).getHexString(),roughness:m.roughness??.7,metalness:m.metalness??0,
          opacity:m.opacity??1,image:m.map?images.get(m.map.image):undefined});
      }
    });
    const asset={parts};
    validateAsset(asset);
    const size=bounds.getSize(new Vector3()),max=Math.max(size.x,size.y,size.z);
    if(!max)throw Error('Modelin ölçüleri geçersiz.');
    const scale=max>10?1/max:max<.05?1/max:1;
    const dim=(n:number)=>Math.min(10,Math.max(.05,Math.round(n*scale*1000)/1000));
    return {asset,w:dim(size.x),d:dim(size.z),h:dim(size.y),name,color:'#ffffff'};
  }finally{
    geometries.forEach(g=>g.dispose());
    root.traverse(obj=>{
      if(!(obj instanceof Mesh))return;
      obj.geometry.dispose();
      for(const m of [obj.material].flat()){m.map?.dispose();m.dispose();}
    });
  }
}
