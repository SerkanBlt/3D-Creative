import { architectureKinds, architectureTitle, type Selection } from './architecture';
import type { Project } from './schema';

export type Pose = Record<'x'|'y'|'z'|'rx'|'ry'|'rz', number>;
export interface Key extends Pose {
  time: number;
  wait: number;
  curve: boolean;
  ease: 'linear'|'in'|'out'|'smooth';
}
export interface Motion {
  keys: Key[];
  repeat: 'once'|'loop'|'bounce';
}
export const round = (n: number) => Math.round(n * 1000) / 1000;
export const axes = ['x','y','z','rx','ry','rz'] as const;
export function validateMotion(m: Motion) {
  if (!m || !['once','loop','bounce'].includes(m.repeat) || !Array.isArray(m.keys) || !m.keys.length ||
    !m.keys.every((k,i) => k && [...axes,'time','wait'].every(a => Number.isFinite(k[a as keyof Key]) && Math.abs(Number(k[a as keyof Key])) <= 1e8)
      && typeof k.curve === 'boolean' && ['linear','in','out','smooth'].includes(k.ease)
      && k.wait >= 0 && k.time >= (i ? round(m.keys[i-1].time + m.keys[i-1].wait + .001) : 0)))
    throw new Error('Geçersiz hareket noktaları.');
}

export function targets(p: Project) {
  return [...p.objects.map(item => ({item, id:item.id as NonNullable<Selection>, name:item.name})),
    ...architectureKinds.flatMap(kind => p[kind].map((item,index) => ({
      item, id:{kind,index}, name:architectureTitle(p,{kind,index})
    })))].map(t => {
      const {item} = t;
      const base: Key = {x:item.x,y:item.y,z:'sill' in item ? item.sill : item.z ?? 0,
        rx:0,ry:0,rz:0,time:0,wait:0,ease:'linear',curve:false};
      return {...t,base,motion:item.motionTrack};
    });
}
export type Target = ReturnType<typeof targets>[number];
export function setMotion(p:Project, t:Target, motion?:Motion):Project {
  if (motion) validateMotion(motion);
  const kind = typeof t.id === 'number' ? 'objects' : t.id.kind;
  return {...p,[kind]:p[kind].map(item => item === t.item ? {...item,motionTrack:motion} : item)};
}
export function end(m:Motion) {
  const last = m.keys.at(-1)!;
  return round(last.time + last.wait);
}
export function segment(keys:Key[], i:number, u:number):Pose {
  const a=keys[i-1], b=keys[i], prev=keys[i-2] ?? a, next=keys[i+1] ?? b;
  const pose:Pose = {...a};
  for (const axis of axes) {
    const x=a[axis], y=b[axis];
    pose[axis]=b.curve && axis.length===1
      ? x + .5*u*((y-prev[axis])+u*((2*prev[axis]-5*x+4*y-next[axis])+u*(3*(x-y)+next[axis]-prev[axis])))
      : x+(y-x)*u;
  }
  return pose;
}
export function sample(m:Motion,time:number):Pose {
  const {keys,repeat}=m;
  const start=keys[0].time, span=end(m)-start;
  if(time<=start) return keys[0];
  if(span>0 && time>end(m) && repeat!=='once'){
    const local=(time-start)%(span*(repeat==='bounce'?2:1));
    time=start+(local>span?2*span-local:local);
  }
  for(let i=1;i<keys.length;i++){
    const a=keys[i-1], b=keys[i], from=round(a.time+a.wait);
    if(time<=from) return a;
    if(time<b.time){
      const u=(time-from)/(b.time-from);
      return segment(keys,i,b.ease==='in'?u*u:b.ease==='out'?u*(2-u):b.ease==='smooth'?u*u*(3-2*u):u);
    }
  }
  return keys.at(-1)!;
}
export function insertPose(m:Motion,time:number,pose:Pose):Motion {
  const keys=m.keys.map(k=>({...k}));
  const index=keys.findIndex(k=>k.time>=time);
  const at=index<0?keys.length:index;
  const before=keys[at-1];
  if(before) before.wait=Math.min(before.wait,round(time-before.time-.001));
  const prior=keys[at]?.time===time?keys[at]:undefined;
  const key:Key={...pose,time,wait:prior?.wait??0,ease:prior?.ease??'linear',curve:prior?.curve??false};
  keys.splice(at,prior?1:0,key);
  return {...m,keys};
}
