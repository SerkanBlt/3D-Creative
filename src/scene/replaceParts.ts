import {BoxGeometry,CylinderGeometry,Mesh,MeshStandardMaterial,Vector3,type Group} from 'three/webgpu';
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js';
import type {Furniture} from '../project/schema';
import {assetPart} from './assetGeometry';

// Keep the original mesh: hinge closures, selection IDs and animation use its identity.
export function replaceParts(plan:Group,start:number,item:Furniture){
  if(!item.components)return;
  for(const [index,choice] of Object.entries(item.components)){
    const mesh=plan.children[start+Number(index)];
    if(!(mesh instanceof Mesh))continue;
    const old=mesh.geometry;
    old.computeBoundingBox();
    const center=old.boundingBox.getCenter(new Vector3());
    const {x:w,y:h,z:d}=old.boundingBox.getSize(new Vector3()).max(new Vector3(.001,.001,.001));
    const g=choice.kind==='original'?old.translate(-center.x,-center.y,-center.z):choice.kind==='custom'?assetPart(choice.source!,w,h,d):
      choice.kind==='rounded'?new RoundedBoxGeometry(w,h,d,2,.18*Math.min(w,h,d)):
      choice.kind==='cylinder'?new CylinderGeometry(.5,.5,h,64).scale(w,1,d):
      new BoxGeometry(w,h,d);
    const [sx,sy,sz]=choice.scale??[1,1,1];
    const [x,y,z]=choice.offset??[0,0,0];
    const [rx,ry,rz]=choice.rotation??[0,0,0],rad=Math.PI/180;
    g.scale(sx,sy,sz).rotateX(rx*rad).rotateY(ry*rad).rotateZ(rz*rad);
    g.translate(center.x+x/mesh.scale.x,center.y+y/mesh.scale.y,center.z+z/mesh.scale.z);
    if(choice.color||choice.roughness!==undefined||choice.metalness!==undefined||choice.opacity!==undefined){
      const original=mesh.material,m=original.clone();
      MeshStandardMaterial.prototype.copy.call(m,original);
      if(choice.color){m.color.set(choice.color);mesh.userData.partColor=choice.color;}
      m.roughness=choice.roughness??m.roughness;
      m.metalness=choice.metalness??m.metalness;
      if(choice.opacity!==undefined){m.opacity=choice.opacity;m.transparent=m.opacity<1;}
      mesh.material=m;
      if(!plan.children.some(o=>o instanceof Mesh&&o.material===original))original.dispose();
    }
    mesh.geometry=g;
    if(old!==g)old.dispose();
  }
}
