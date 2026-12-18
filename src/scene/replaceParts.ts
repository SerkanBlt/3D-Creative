import {BoxGeometry,CylinderGeometry,Mesh,Vector3,type Group} from 'three/webgpu';
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js';
import type {Furniture} from '../project/schema';
import {assetPart} from './assetGeometry';

// Keep the original mesh: hinge closures, selection IDs and animation use its identity.
export function replaceParts(plan:Group,start:number,item:Furniture){
  if(!item.components)return;
  for(const [index,choice] of Object.entries(item.components)){
    const mesh=plan.children[start+Number(index)];
    if(!(mesh instanceof Mesh)||choice.kind==='original')continue;
    const old=mesh.geometry;
    old.computeBoundingBox();
    const center=old.boundingBox.getCenter(new Vector3());
    const {x:w,y:h,z:d}=old.boundingBox.getSize(new Vector3()).max(new Vector3(.001,.001,.001));
    const g=choice.kind==='custom'?assetPart(choice.source!,w,h,d):
      choice.kind==='rounded'?new RoundedBoxGeometry(w,h,d,2,.18*Math.min(w,h,d)):
      choice.kind==='cylinder'?new CylinderGeometry(.5,.5,h,64).scale(w,1,d):
      new BoxGeometry(w,h,d);
    g.translate(center.x,center.y,center.z);
    mesh.geometry=g;
    old.dispose();
  }
}
