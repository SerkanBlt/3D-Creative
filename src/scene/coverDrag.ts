import {Plane,Raycaster,Vector2,Vector3,type Camera,type Mesh} from 'three/webgpu';
import type {FaceCovering} from '../project/faceCoverings';
import type {Topology} from './polyEdit';
import {faceFrame} from './faceCoverings';

export type CoverMode='move'|'rotate'|'scale';
const round=(v:number)=>Math.round(v*100)/100;
const clamp=(v:number,min:number,max:number)=>Math.max(min,Math.min(max,v));

// Intersect the pointer ray with the original face plane, even beyond the face boundary.
export function coverDrag(mesh:Mesh,t:Topology,settings:Record<number,FaceCovering>,ids:string[],target:string,
  mode:CoverMode,camera:Camera,rect:DOMRect,start:PointerEvent){
  const {n,right,vertical,center}=faceFrame(t.faces[+target]);
  for(const v of [n,right,vertical,center])v.applyQuaternion(mesh.quaternion);
  center.add(mesh.position);
  const anchor=settings[+target];
  center.addScaledVector(right,anchor.x/100).addScaledVector(vertical,anchor.y/100);
  const plane=new Plane().setFromNormalAndCoplanarPoint(n,center),ray=new Raycaster();
  function local(e:PointerEvent){
    ray.setFromCamera(new Vector2(2*(e.clientX-rect.left)/rect.width-1,1-2*(e.clientY-rect.top)/rect.height),camera);
    const p=ray.ray.intersectPlane(plane,new Vector3());
    if(!p)return;
    p.sub(center);
    return new Vector2(p.dot(right)*100,p.dot(vertical)*100);
  }
  const origin=local(start);
  if(!origin)return;
  const projected=center.clone().project(camera);
  const near=Math.hypot(start.clientX-rect.left-(1+projected.x)*rect.width/2,
    start.clientY-rect.top-(1-projected.y)*rect.height/2)<12;
  const uv=mesh.geometry.getAttribute('faceUV');
  const original=uv.array.slice();
  const indices=new Map(ids.map(id=>[+id,[] as number[]]));
  t.lookup.forEach((id,i)=>indices.get(id)?.push(i*3,i*3+1,i*3+2));
  let result=settings;
  function update(e:PointerEvent){
    const point=local(e);
    if(!point)return;
    const dx=e.clientX-start.clientX,dy=e.clientY-start.clientY;
    const rotation=near?dx-dy:Math.atan2(origin!.cross(point),origin!.dot(point))*180/Math.PI;
    const factor=near?Math.exp((dx-dy)/120):point.length()/origin!.length();
    result={...settings};
    for(const [id,vertices] of indices){
      const a=settings[id],b=result[id]={...a};
      if(mode==='move'){
        b.x=round(clamp(a.x+point.x-origin!.x,-10000,10000));
        b.y=round(clamp(a.y+point.y-origin!.y,-10000,10000));
      }else if(mode==='rotate'){
        b.angle=round(a.angle+rotation);
        if(Math.abs(b.angle)>360)b.angle%=360;
      }else{
        const k=clamp(factor,.1/Math.min(a.width,a.height),10000/Math.max(a.width,a.height));
        b.width=round(a.width*k);b.height=round(a.height*k);
      }
      const rad=Math.PI/180,c=Math.cos((a.angle-b.angle)*rad),s=Math.sin((a.angle-b.angle)*rad);
      const x=a.x-b.x,y=a.y-b.y,cos=Math.cos(b.angle*rad),sin=Math.sin(b.angle*rad);
      for(const j of vertices){
        const u=(original[j*3]-.5)*a.width,v=(original[j*3+1]-.5)*a.height;
        uv.setXY(j,.5+(u*c-v*s+x*cos+y*sin)/b.width,.5+(u*s+v*c-x*sin+y*cos)/b.height);
      }
    }
    uv.needsUpdate=true;
    const v=result[+target];
    return mode==='rotate'?v.angle+'°':mode==='scale'?v.width+' × '+v.height+' cm':v.x+' / '+v.y+' cm';
  }
  return {id:start.pointerId,update,finish(save:boolean){
    if(!save){uv.array.set(original);uv.needsUpdate=true;}
    return result;
  }};
}
