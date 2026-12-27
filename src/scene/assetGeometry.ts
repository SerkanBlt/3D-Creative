import {Box3,BufferAttribute,BufferGeometry,Color,DataTexture,DoubleSide,Float32BufferAttribute,LinearFilter,LinearMipmapLinearFilter,Mesh,MeshStandardNodeMaterial,RepeatWrapping,SRGBColorSpace,Vector3,type Group} from 'three/webgpu';
import {partGeometry,type ModelAsset,type ModelImage,type ModelPart} from '../project/modelAsset';
import {texturePixels} from '../project/modelTextures';
import type {Furniture} from '../project/schema';

const linear=Float32Array.from({length:256},(_,i)=>new Color().setRGB(i/255,0,0,SRGBColorSpace).r);
// Colours stored in the model, without the face paint from Material Studio.
export const modelColors=(mesh:Mesh):BufferAttribute|undefined=>
  'modelColors' in mesh.userData?mesh.userData.modelColors:mesh.geometry.getAttribute('color') as BufferAttribute|undefined;

const cached=new WeakMap<ModelAsset,{bounds:Box3;parts:BufferGeometry[]}>();
function templates(asset:ModelAsset){
  let entry=cached.get(asset);
  if(!entry){
    const bounds=new Box3();
    const parts=asset.parts.map(part=>{
      const g=new BufferGeometry(),{vertices:v,index,colors}=partGeometry(part);
      if(index)g.setIndex(new BufferAttribute(index.slice(),1));
      for(const [key,offset,n] of [['position',0,3],['normal',3,3],['uv',6,2]] as const){
        const a=new Float32BufferAttribute(v.length/8*n,n);
        for(let i=0;i<a.count;i++)for(let j=0;j<n;j++)a.array[i*n+j]=v[i*8+offset+j];
        g.setAttribute(key,a);
      }
      if(colors)g.setAttribute('color',new Float32BufferAttribute(Float32Array.from(colors,c=>linear[c]),3));
      g.computeBoundingBox();
      bounds.union(g.boundingBox!);
      return g;
    });
    entry={bounds,parts};
    cached.set(asset,entry);
  }
  return entry;
}
function material(p:ModelPart,item:Furniture,maps:Map<ModelImage,DataTexture>){
  const m=new MeshStandardNodeMaterial({color:new Color(p.color).multiply(new Color(item.color)),side:DoubleSide,
    roughness:p.roughness,metalness:p.metalness,opacity:p.opacity,transparent:p.opacity<1,alphaTest:p.cutout&&p.image?.5:0,vertexColors:p.colors!==undefined});
  const bytes=p.image&&texturePixels(p.image);
  if(p.image&&bytes){
    const shared=maps.get(p.image);
    if(shared){m.map=shared;return m;}
    const map=new DataTexture(bytes,p.image.w,p.image.h);
    maps.set(p.image,map);
    map.colorSpace=SRGBColorSpace;
    map.wrapS=map.wrapT=RepeatWrapping;
    map.generateMipmaps=true;
    map.minFilter=LinearMipmapLinearFilter;
    map.magFilter=LinearFilter;
    map.needsUpdate=true;
    m.map=map;
  }
  return m;
}
export function addAsset(plan:Group,item:Furniture,asset:ModelAsset){
  const {parts,bounds}=templates(asset);
  const center=bounds.getCenter(new Vector3()),size=bounds.getSize(new Vector3());
  const angle=-item.a*Math.PI/180;
  const maps=new Map<ModelImage,DataTexture>(),materials=new Map<string,MeshStandardNodeMaterial>();
  const images=[...new Set(asset.parts.map(p=>p.image))];
  parts.forEach((source,i)=>{
    const p=asset.parts[i],g=source.clone();
    g.translate(-center.x,-center.y,-center.z);
    g.scale(item.w/(size.x||1),item.h/(size.y||1),item.d/(size.z||1));
    const key=[p.color,p.roughness,p.metalness,p.opacity,!!p.cutout,!!p.colors,p.image?images.indexOf(p.image):''].join();
    // Parts with equal materials share one, which avoids compiling it for each part.
    let m=materials.get(key);
    if(!m)materials.set(key,m=material(p,item,maps));
    const mesh=new Mesh(g,m);
    mesh.position.set(item.x,item.z+item.h/2,item.y);
    mesh.rotation.y=angle;
    mesh.userData.selection=item.id;
    mesh.userData.assetColor=p.color;
    mesh.name=p.name;
    mesh.castShadow=mesh.receiveShadow=!m.transparent;
    plan.add(mesh);
  });
}

export function assetPart(part:ModelPart,w:number,h:number,d:number){
  const {parts,bounds}=templates({parts:[part]});
  const c=bounds.getCenter(new Vector3()),s=bounds.getSize(new Vector3());
  return parts[0].translate(-c.x,-c.y,-c.z).scale(w/(s.x||1),h/(s.y||1),d/(s.z||1));
}
