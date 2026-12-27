import {remapFaces} from '../project/faceCoverings';
import {layout} from '../project/studioParts';
import {packSurface,topology} from './polyEdit';
import {edgeProfile} from './replaceParts';
import {Color,Mesh,Vector3,type MeshStandardNodeMaterial} from 'three/webgpu';
import {createPlan,disposePlan} from './geometry';
import {validateAsset} from '../project/modelAsset';
import {packMesh,weld} from '../project/modelMesh';
import {modelColors} from './assetGeometry';
import {newProject} from '../project/project';
import {template} from '../project/studioCatalog';
import type {Furniture} from '../project/schema';

export const studioPlan=(item:Furniture)=>createPlan({...newProject(),objects:[template(item)]});
export function measureParts(item:Furniture){
  const plan=studioPlan({...item,components:undefined});
  try{
    return plan.children.map(child=>{
      const mesh=child as Mesh,mat=mesh.material as MeshStandardNodeMaterial;
      mesh.geometry.computeBoundingBox();
      const size=mesh.geometry.boundingBox!.getSize(new Vector3()).multiply(mesh.scale);
      const profile=edgeProfile(mesh.geometry);
      const dims=mesh.geometry.boundingBox!.getSize(new Vector3());
      return {profile:profile?.shape,edge:(profile?.radius??0)/(Math.min(dims.x,dims.y,dims.z)||1),size:size.toArray(),color:'#'+mat.color.getHexString(),roughness:mat.roughness,metalness:mat.metalness,opacity:mat.opacity};
    });
  }finally{disposePlan(plan);}
}

// Store a standalone snapshot in the same vertex layout as imported models.
export function extractPart(item:Furniture,index:number,name:string):Furniture{
  const plan=studioPlan(item);
  try{
    const mesh=plan.children[index] as Mesh,mat=mesh.material as MeshStandardNodeMaterial;
    mesh.updateMatrix();
    const g=mesh.geometry.applyMatrix4(mesh.matrix);
    g.computeBoundingBox();
    const size=g.boundingBox!.getSize(new Vector3());
    const {position:p,normal:n,uv}=g.attributes;
    const count=g.index?.count??p.count;
    const data=new Float32Array(count*8),own=modelColors(mesh),colors=own&&new Uint32Array(count);
    for(let i=0;i<count;i++){
      const j=g.index?.getX(i)??i;
      data.set([p.getX(j),p.getY(j),p.getZ(j),n.getX(j),n.getY(j),n.getZ(j),uv?.getX(j)??0,uv?.getY(j)??0],i*8);
      if(colors)colors[i]=new Color().fromBufferAttribute(own!,j).getHex();
    }
    const source=item.studioParts?.[index].base??index;
    const asset={parts:[{name,...packMesh(weld({data,index:new Uint32Array(count).map((_,i)=>i),colors})),color:mesh.userData.partColor??'#'+mat.color.getHexString(),
      roughness:mat.roughness,metalness:mat.metalness,opacity:mat.opacity,image:typeof source==='number'?item.asset?.parts[source]?.image:undefined,...(mat.alphaTest>0&&{cutout:true})}]};
    validateAsset(asset);
    const credits=[...item.library?[item.library]:[],...item.credits??[]];
    const dims=size.toArray().map(v=>Math.min(10,Math.max(.05,v)));
    const scale=size.toArray().map((v,i)=>v?v/dims[i]:1);
    return {name,id:1,x:0,y:0,z:0,a:0,w:dims[0],h:dims[1],d:dims[2],asset,...(credits.length&&{credits}),...(item.origins&&{origins:item.origins}),color:'#ffffff',covering:item.covering,
      components:{0:{kind:'original',scale,faceImages:item.components?.[index]?.faceImages,faceCoverings:item.components?.[index]?.faceCoverings,faceColors:item.components?.[index]?.faceColors}}};
  }finally{disposePlan(plan);}
}

// Keep the original slot and append the other islands so existing rules retain their indices.
export function separatePart(item:Furniture,index:number,selection:string[]=[]):Furniture{
  const parts=layout(item).slice(),source=parts[index];
  const components={...item.components},part=components[index]??{kind:'original'};
  const plan=studioPlan(item);
  try{
    const t=topology(plan.children[index] as Mesh,part.mesh?.counts);
    const groups:number[][]=[];
    if(selection.length){
      const picked=new Set(selection.map(Number));
      const ids=t.faces.map((_,i)=>i);
      groups.push(ids.filter(i=>!picked.has(i)),ids.filter(i=>picked.has(i)));
    }else{
      const neighbors=t.faces.map(()=>[] as number[]);
      for(const ids of t.links.values())for(const id of ids.slice(1)){
        neighbors[ids[0]].push(id);neighbors[id].push(ids[0]);
      }
      const seen=new Set<number>();
      for(let i=0;i<t.faces.length;i++){
        if(seen.has(i))continue;
        const group=[i];seen.add(i);
        for(const id of group)for(const j of neighbors[id]){
          if(!seen.has(j)){seen.add(j);group.push(j);}
        }
        groups.push(group);
      }
    }
    if(groups.length<2||groups.some(g=>!g.length))throw Error('Bağımsız parça bulunamadı. Face modunda ayırmak istediğiniz yüzleri seçin.');
    if(parts.length+groups.length-1>500)throw Error('En fazla 500 parça kullanılabilir. Daha az yüz seçin.');
    groups.forEach((ids,k)=>{
      const target=k?parts.length:index;
      parts[target]={base:source.base};
      const piece=packSurface(part,t,ids.map(i=>t.faces[i]));
      piece.faceColors=remapFaces(part.faceColors,ids);
      piece.faceCoverings=remapFaces(part.faceCoverings,ids);
      components[target]=piece;
    });
    return {...item,studioParts:parts,components};
  }finally{disposePlan(plan);}
}
