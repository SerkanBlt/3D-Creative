import { architectureKinds, architectureTitle, type Selection } from './architecture';
import { openingIsOpen } from './openingState';
import type { Project } from './schema';
import { transformTarget } from './transforms';

export const sizes = ['w','d','h'] as const;
export type Size = typeof sizes[number];
export const channels = {
  position: ['x','y','z'], rotation: ['rx','ry','rz'], w:['w'], d:['d'], h:['h'], open:['open'],
} as const;
export type Channel = keyof typeof channels;
export const channelNames: Record<Channel,string> = {
  position:'Konum', rotation:'Dönüş', w:'Genişlik', d:'Derinlik', h:'Yükseklik', open:'Açıklık',
};
export const channelIds = Object.keys(channels) as Channel[];
export type Pose = Record<'x'|'y'|'z'|'rx'|'ry'|'rz', number> & Partial<Record<Size|'open', number>>;
export interface Key extends Pose {
  time: number;
  wait: number;
  curve: boolean;
  ease: 'linear'|'in'|'out'|'smooth';
}
export interface Motion {
  keys: Key[];
  repeat: 'once'|'loop'|'bounce';
  pivot?: 'origin'|'bottom'|'center'|'top';
  proportional?: boolean;
  lanes?: Partial<Record<Channel,Key[]>>;
}
export const round = (n: number) => Math.round(n * 1000) / 1000;
export const axes = ['x','y','z','rx','ry','rz'] as const;
export function validateMotion(m: Motion) {
  if (!m || !['once','loop','bounce'].includes(m.repeat)
    || (m.pivot !== undefined && !['origin','bottom','center','top'].includes(m.pivot))
    || (m.proportional !== undefined && typeof m.proportional !== 'boolean')
    || (m.lanes !== undefined && (!m.lanes || typeof m.lanes !== 'object' || Array.isArray(m.lanes)
      || Object.keys(m.lanes).some(id=>!channelIds.includes(id as Channel)))))
    throw new Error('Geçersiz hareket ayarları.');
  for (const keys of [m.keys,...Object.values(m.lanes ?? {})]) {
    if (!Array.isArray(keys) || !keys.length ||
    !keys.every((k,i) => k && [...axes,'time','wait'].every(a => Number.isFinite(k[a as keyof Key]) && Math.abs(Number(k[a as keyof Key])) <= 1e8)
      && sizes.every(s=>k[s]===undefined || (Number.isFinite(k[s]) && k[s]>0 && k[s]<=1e8))
      && (k.open===undefined || (Number.isFinite(k.open) && k.open>=0 && k.open<=1))
      && typeof k.curve === 'boolean' && ['linear','in','out','smooth'].includes(k.ease)
      && k.wait >= 0 && k.time >= (i ? round(keys[i-1].time + keys[i-1].wait + .001) : 0)))
    throw new Error('Geçersiz hareket noktaları.');
  }
}

export function targets(p: Project) {
  return [...p.objects.map(item => ({item, id:item.id as NonNullable<Selection>, name:item.name})),
    ...architectureKinds.flatMap(kind => p[kind].map((item,index) => ({
      item, id:{kind,index}, name:architectureTitle(p,{kind,index})
    })))].map(t => {
      const {item} = t;
      const frame = transformTarget(p,t.id)!;
      if (typeof t.id !== 'number' && t.id.kind==='floors') {
        frame.h=.04;
        frame.z-=frame.h;
      }
      frame.h=Math.max(.001,frame.h);
      const base: Key = {x:item.x,y:item.y,z:'sill' in item ? item.sill : item.z ?? 0,
        w:frame.w,d:frame.d,h:frame.h,
        rx:0,ry:0,rz:0,time:0,wait:0,ease:'linear',curve:false};
      const motion=item.motionTrack;
      const fill=(keys:Key[])=>keys.map(k=>({...base,...k}));
      // Kept out of base: only the opening lane may override the designed door state.
      const open=openingIsOpen(p,t.id);
      return {...t,base,frame,opening:open===undefined?undefined:Number(open),motion:motion && {...motion,keys:fill(motion.keys),
        lanes:Object.fromEntries(Object.entries(motion.lanes??{}).map(([id,keys])=>[id,fill(keys)]))} as Motion|undefined};
    });
}
export type Target = ReturnType<typeof targets>[number];
export function setMotion(p:Project, t:Target, motion?:Motion):Project {
  if (motion) validateMotion(motion);
  const kind = typeof t.id === 'number' ? 'objects' : t.id.kind;
  return {...p,[kind]:p[kind].map(item => item === t.item ? {...item,motionTrack:motion} : item)};
}
export function end(m:Motion) {
  return Math.max(...[m.keys,...Object.values(m.lanes??{})].map(keys=>{
    const last=keys.at(-1)!;
    return round(last.time+last.wait);
  }));
}
export function startTime(m:Motion) {
  return Math.min(m.keys[0].time,...Object.values(m.lanes??{}).map(keys=>keys[0].time));
}
export function lane(m:Motion,c?:Channel):Motion {
  return c ? {keys:m.lanes?.[c]??m.keys,repeat:'once'} : m;
}
export function withLane(m:Motion,c:Channel|undefined,edited:Motion):Motion {
  return c ? {...m,lanes:{...m.lanes,[c]:edited.keys}} : edited;
}
export function translateTime(m:Motion,delta:number):Motion {
  const shift=(keys:Key[])=>keys.map(k=>({...k,time:round(k.time+delta)}));
  return {...m,keys:shift(m.keys),lanes:Object.fromEntries(Object.entries(m.lanes??{}).map(([id,keys])=>[id,shift(keys)]))};
}
export function segment(keys:Key[], i:number, u:number):Pose {
  const a=keys[i-1], b=keys[i], prev=keys[i-2] ?? a, next=keys[i+1] ?? b;
  const pose:Pose = {...a};
  for(const s of [...sizes,'open'] as const) if(a[s]!==undefined && b[s]!==undefined) pose[s]=a[s]+(b[s]-a[s])*u;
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
  const start=startTime(m), span=end(m)-start;
  if(span>0 && time>end(m) && repeat!=='once'){
    const local=(time-start)%(span*(repeat==='bounce'?2:1));
    time=start+(local>span?2*span-local:local);
  }
  const pose={...sampleKeys(keys,time)};
  for(const c of channelIds){
    const override=m.lanes?.[c];
    if(!override)continue;
    const value=sampleKeys(override,time);
    for(const axis of channels[c]) if(value[axis]!==undefined) pose[axis]=value[axis];
  }
  return pose;
}
function sampleKeys(keys:Key[],time:number):Pose {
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
