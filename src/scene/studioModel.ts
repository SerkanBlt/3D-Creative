import {edgeProfile} from './replaceParts';
import {Mesh,Vector3,type MeshStandardNodeMaterial} from 'three/webgpu';
import {createPlan,disposePlan} from './geometry';
import {pack,validateAsset} from '../project/modelAsset';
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
    const data=new Float32Array(count*8);
    for(let i=0;i<count;i++){
      const j=g.index?.getX(i)??i;
      data.set([p.getX(j),p.getY(j),p.getZ(j),n.getX(j),n.getY(j),n.getZ(j),uv?.getX(j)??0,uv?.getY(j)??0],i*8);
    }
    const source=item.studioParts?.[index].base??index;
    const asset={parts:[{name,data:pack(new Uint8Array(data.buffer)),color:'#'+mat.color.getHexString(),
      roughness:mat.roughness,metalness:mat.metalness,opacity:mat.opacity,image:typeof source==='number'?item.asset?.parts[source]?.image:undefined}]};
    validateAsset(asset);
    const dims=size.toArray().map(v=>Math.min(10,Math.max(.05,v)));
    const scale=size.toArray().map((v,i)=>v?v/dims[i]:1);
    return {name,id:1,x:0,y:0,z:0,a:0,w:dims[0],h:dims[1],d:dims[2],asset,color:'#ffffff',covering:item.covering,
      components:{0:{kind:'original',scale}}};
  }finally{disposePlan(plan);}
}
