import { handleLayout } from './handleLayout';
import { Vector3 } from 'three';
import type { PointerEvent } from 'react';
import { round, type Pose, type Size, type Target } from '../project/motion';
import { motionMatrix } from '../scene/motionMatrix';
import type { SceneManager } from '../scene/SceneManager';
import { IconButton, type IconName } from './IconButton';

export function resizePose(p:Pose,axis:Size,value:number,linked:boolean):Pose {
  if(!linked) return {...p,[axis]:value};
  const factor=value/p[axis]!;
  const scale=(v:number)=>Math.max(.001,round(v*factor));
  return {...p,w:scale(p.w!),d:scale(p.d!),h:scale(p.h!)};
}

type Axis = Size|'z'|'rz';
const controls: [Axis,string,IconName,number,number][] = [
  ['w','Genişliği boyutlandır','dimensions',20,0],
  ['d','Derinliği boyutlandır','dimensions',0,20],
  ['h','Yüksekliği boyutlandır','dimensions',35,-30],
  ['z','Yukarı veya aşağı taşı','vertical',-36,22],
  ['rz','Döndür','rotate',0,-50],
];
interface Props {
  target:Target;
  pose:Pose;
  scene:SceneManager;
  change:(pose:Pose,done:boolean)=>void;
  cancel:()=>void;
}
export function MotionHandles({target,pose,scene,change,cancel}:Props) {
  const f=target.frame;
  const matrix=motionMatrix(target,pose);
  const angle=f.a*Math.PI/180;
  function project(u:number,v:number,height:number,allowOutside=false) {
    const point=new Vector3(f.x+u*Math.cos(angle)-v*Math.sin(angle),f.z+height,
      f.y+u*Math.sin(angle)+v*Math.cos(angle)).applyMatrix4(matrix);
    return scene.projectPlanPoint(point.x,point.z,point.y,allowOutside);
  }
  const center=project(0,0,f.h/2);
  const place=handleLayout(scene.viewportWidth,scene.viewportHeight,center);
  const meters=scene.planMetersPerPixel(pose.x,pose.y,pose.z+pose.h!/2);
  function adjust(axis:Axis,amount:number) {
    const value=round(pose[axis]!+amount);
    return axis==='rz'||axis==='z' ? {...pose,[axis]:value}
      : resizePose(pose,axis,Math.max(.001,value),!!target.motion?.proportional);
  }
  function begin(e:PointerEvent<HTMLButtonElement>,axis:Axis,dx:number,dy:number) {
    if(e.button!==0)return;
    const button=e.currentTarget;
    button.setPointerCapture(e.pointerId);
    const result=(ev:globalThis.PointerEvent)=>{
      const x=ev.clientX-e.clientX,y=ev.clientY-e.clientY;
      return adjust(axis,axis==='rz'?x*1.35:axis==='w'||axis==='d'?
        (dx*x+dy*y)*2*meters:-y*meters);
    };
    function move(ev:globalThis.PointerEvent){change(result(ev),false);}
    function escape(ev:KeyboardEvent){if(ev.key==='Escape')finish();}
    function finish(ev?:globalThis.PointerEvent){
      button.removeEventListener('pointermove',move);
      button.removeEventListener('pointerup',finish);
      button.removeEventListener('lostpointercapture',finish);
      window.removeEventListener('keydown',escape);
      if(!ev||ev.type!=='pointerup')return cancel();
      if(Math.hypot(ev.clientX-e.clientX,ev.clientY-e.clientY)<3){
        if(axis==='rz')change(adjust(axis,90),true);
        else cancel();
      } else change(result(ev),true);
    }
    window.addEventListener('keydown',escape);
    button.addEventListener('pointermove',move);
    button.addEventListener('pointerup',finish);
    button.addEventListener('lostpointercapture',finish);
  }
  return <div className="transform-handles" role="group" aria-label="Animasyon dönüşüm tutamaçları">
    {controls.map(([axis,label,icon,ox,oy])=>{
      const point=project(axis==='w'?f.w/2:0,axis==='d'?f.d/2:0,axis==='h'||axis==='rz'?f.h:f.h/2,!!center)??center;
      if(!point)return null;
      const dx=point.x-(center?.x??point.x),dy=point.y-(center?.y??point.y);
      const length=Math.hypot(dx,dy);
      const ux=length>2?dx/length:axis==='w'?1:0,uy=length>2?dy/length:axis==='d'?1:0;
      const edge=axis==='w'||axis==='d';
      const position=place(point.x+(edge?ux*22:ox),point.y+(edge?uy*22:oy));
      return <IconButton key={axis} icon={icon} label={label} className="transform-handle"
        style={{left:position.x,top:position.y}}
        onPointerDown={e=>begin(e,axis,ux,uy)}
        onClick={e=>{if(!e.detail&&axis==='rz')change(adjust(axis,90),true);}}
        onKeyDown={e=>{
          const sign=['ArrowRight','ArrowUp'].includes(e.key)?1:['ArrowLeft','ArrowDown'].includes(e.key)?-1:0;
          if(sign){e.preventDefault();change(adjust(axis,sign*(axis==='rz'?15:.05)),true);}
        }}>
        <span className="handle-size">{pose[axis]!.toFixed(2)}{axis==='rz'?'°':' m'}</span>
      </IconButton>;
    })}
  </div>;
}
