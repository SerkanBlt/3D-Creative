import {Box3,BufferGeometry,Color,LoadingManager,Mesh,MeshStandardMaterial,Vector3,type Object3D,type Texture} from 'three';
import {pack,validateAsset,type ModelPart} from '../project/modelAsset';

function pixels(map:Texture){
  const source=map.image as HTMLImageElement|ImageBitmap;
  const canvas=document.createElement('canvas');
  if(!source||!source.width||source.width>8192||source.height>8192)throw Error('Model dokusu okunamadı veya çok büyük.');
  canvas.width=source.width;canvas.height=source.height;
  const ctx=canvas.getContext('2d')!;
  ctx.drawImage(source,0,0);
  return {w:canvas.width,h:canvas.height,rgba:pack(new Uint8Array(ctx.getImageData(0,0,canvas.width,canvas.height).data.buffer))};
}

export async function importModel(file:File){
  if(file.size>64*1024*1024)throw Error('Model dosyası en fazla 64 MB olabilir.');
  const ext=file.name.split('.').pop()?.toLowerCase();
  const manager=new LoadingManager();
  manager.setURLModifier(url=>{
    if(!/^(blob:|data:)/i.test(url))throw Error('Harici kaynakları model dosyasına gömün.');
    return url;
  });
  let root:Object3D;
  if(ext==='glb'||ext==='gltf'){
    const {GLTFLoader}=await import('three/addons/loaders/GLTFLoader.js');
    root=(await new GLTFLoader(manager).parseAsync(await file.arrayBuffer(),'')).scene;
  }else if(ext==='obj'){
    const {OBJLoader}=await import('three/addons/loaders/OBJLoader.js');
    root=new OBJLoader(manager).parse(await file.text());
  }else if(ext==='stl'){
    const {STLLoader}=await import('three/addons/loaders/STLLoader.js');
    root=new Mesh(new STLLoader(manager).parse(await file.arrayBuffer()),new MeshStandardMaterial());
    root.rotation.x=-Math.PI/2;
  }else throw Error('GLB, gömülü glTF, OBJ veya STL seçin.');
  return extractModel(root,file.name.replace(/\.[^.]+$/,''));
}

export function extractModel(root:Object3D,name:string){
  root.updateMatrixWorld(true);
  const bounds=new Box3(),point=new Vector3();
  const parts:ModelPart[]=[];
  const geometries=new Set<BufferGeometry>();
  try{
    root.traverseVisible(obj=>{
      if(!(obj instanceof Mesh))return;
      if('isSkinnedMesh' in obj||'isInstancedMesh' in obj)throw Error('Modeli statik geometriye dönüştürün.');
      const g:BufferGeometry=obj.geometry.clone();
      geometries.add(g);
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
          opacity:m.opacity??1,image:m.map?pixels(m.map):undefined});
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
