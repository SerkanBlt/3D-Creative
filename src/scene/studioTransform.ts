import {Euler,Matrix4,Quaternion,Vector3,type Group,type Mesh} from 'three/webgpu';
import type {Furniture} from '../project/schema';

// Convert a preview drag into the same local fields used by the numeric controls.
export function transformed(item:Furniture,plan:Group,ids:number[],delta:Matrix4){
  const components={...item.components};
  for(const i of ids){
    const mesh=plan.children[i] as Mesh;
    mesh.updateMatrix();
    const part=components[i]??{kind:'original'};
    const local=mesh.matrix.clone().invert().multiply(delta).multiply(mesh.matrix);
    mesh.geometry.computeBoundingBox();
    const center=mesh.geometry.boundingBox!.getCenter(new Vector3());
    const move=center.clone().applyMatrix4(local).sub(center).multiply(mesh.scale);
    const offset=move.add(new Vector3().fromArray(part.offset??[0,0,0])).toArray();
    const [x,y,z]=(part.rotation??[0,0,0]).map(n=>n*Math.PI/180);
    const q=new Quaternion().setFromEuler(new Euler(x,y,z,'ZYX'));
    const m=local.multiply(new Matrix4().makeRotationFromQuaternion(q));
    const scale=new Vector3();
    m.decompose(new Vector3(),q,scale);
    scale.multiply(new Vector3().fromArray(part.scale??[1,1,1]));
    const e=new Euler().setFromQuaternion(q.normalize(),'ZYX');
    const rotation=[e.x,e.y,e.z].map(v=>v*180/Math.PI);
    components[i]={...part,offset,scale:scale.toArray(),rotation};
  }
  return {...item,components};
}
