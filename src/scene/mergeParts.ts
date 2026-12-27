import {maxParts,type ModelPart} from '../project/modelAsset';
import type {ModelMesh} from '../project/modelMesh';

export type MeshPart=Omit<ModelPart,'data'|'index'>&{mesh:ModelMesh};

function join(parts:MeshPart[]):MeshPart{
  if(parts.length===1)return parts[0];
  // The largest member gives the merged part its name and material.
  const main=parts.reduce((a,b)=>b.mesh.index.length>a.mesh.index.length?b:a);
  const sum=(size:(m:ModelMesh)=>number)=>parts.reduce((n,p)=>n+size(p.mesh),0);
  const data=new Float32Array(sum(m=>m.data.length)),index=new Uint32Array(sum(m=>m.index.length));
  const colors=parts.some(p=>p.mesh.colors)?new Uint32Array(data.length/8).fill(0xffffff):undefined;
  let k=0,n=0;
  for(const {mesh} of parts){
    const offset=k/8;
    data.set(mesh.data,k);
    if(mesh.colors)colors!.set(mesh.colors,offset);
    k+=mesh.data.length;
    for(const i of mesh.index)index[n++]=offset+i;
  }
  return {...main,name:main.name+' +'+(parts.length-1),mesh:{data,index,colors}};
}

// Merge the smallest parts by material until the model fits. Large parts stay separately editable.
// Similar materials join only when the exact ones are too many.
export function mergeParts(parts:MeshPart[],limit=maxParts):MeshPart[]{
  if(parts.length<=limit)return parts;
  const images=new Map<unknown,number>();
  for(const {image} of parts)if(!images.has(image))images.set(image,images.size);
  const order=parts.map((_,i)=>i).sort((a,b)=>parts[a].mesh.index.length-parts[b].mesh.index.length);
  for(const step of [1,16,32,64,128,256]){
    const groups=new Map<string,number[]>();
    let left=parts.length;
    for(const i of order){
      const p=parts[i],color=parseInt(p.color.slice(1),16);
      const values=[color>>16,color>>8&255,color&255,p.roughness*255,p.metalness*255,p.opacity*255];
      const key=[images.get(p.image),!!p.cutout,p.opacity<1,...values.map(v=>Math.round(v/step))].join();
      const group=groups.get(key);
      if(!group){groups.set(key,[i]);continue;}
      group.push(i);
      if(--left>limit)continue;
      const members=new Map([...groups.values()].map(g=>[Math.min(...g),g.sort((a,b)=>a-b)]));
      const merged=new Set([...members.values()].flat());
      return parts.flatMap((part,j)=>members.has(j)?join(members.get(j)!.map(m=>parts[m])):merged.has(j)?[]:part);
    }
  }
  throw Error('Modelde çok fazla farklı doku var. En fazla '+limit+' farklı doku kullanılabilir.');
}
