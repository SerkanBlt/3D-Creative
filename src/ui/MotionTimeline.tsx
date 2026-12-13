import { useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent } from 'react';
import { sameSelection, type Selection } from '../project/architecture';
import type { Project } from '../project/schema';
import { MotionHandles, resizePose } from './MotionHandles';
import { channels, channelNames, channelIds, lane, withLane, startTime, translateTime, sizes, type Channel, axes, end, insertPose, round, sample, segment, setMotion, targets, type Key, type Motion, type Pose, type Target } from '../project/motion';
import type { SceneManager } from '../scene/SceneManager';
import './motion.css';
import { IconButton } from './IconButton';
import { createPortal } from 'react-dom';
import { propertyLabels, type MotionSlots } from './PropertyPanel';

interface Props {
  sidebar:MotionSlots|null;
  transform:boolean;
  scene: SceneManager;
  project:Project;
  selected:Selection;
  select:(id:Selection)=>void;
  save:(p:Project)=>void;
  close:()=>void;
}
function field(label:string,value:number,change:(v:number)=>void,min=-1e8,max=1e8) {
  return <label className="property-row" key={label}><span>{label}</span><input type="number" key={value} defaultValue={round(value)} step=".001" min={min} max={max}
    aria-label={label}
    onKeyDown={e=>{if(e.key==='Enter') e.currentTarget.blur();}}
    onBlur={e=>{
      const n=round(e.target.valueAsNumber);
      e.target.value=String(round(value));
      if(Number.isFinite(n) && n>=min && n<=max && n!==round(value)) change(n);
    }}/></label>;
}
function drag(e:PointerEvent, move:(x:number,y:number,done:boolean)=>void, cancel:()=>void) {
  e.stopPropagation();
  const el=e.currentTarget as HTMLElement | SVGElement;
  el.setPointerCapture(e.pointerId);
  const update=(ev:Event)=>{if(ev instanceof window.PointerEvent) move(ev.clientX,ev.clientY,false);};
  function finish(ev:Event){
    el.removeEventListener('pointermove',update);
    el.removeEventListener('lostpointercapture',finish);
    el.removeEventListener('pointerup',finish);
    if(ev instanceof window.PointerEvent && ev.type==='pointerup') move(ev.clientX,ev.clientY,true);
    else cancel();
  }
  el.addEventListener('pointermove',update);
  el.addEventListener('pointerup',finish);
  el.addEventListener('lostpointercapture',finish);
}
const letter=(i:number)=>i<26?String.fromCharCode(65+i):String(i+1);
const initial=(t:Target):Motion=>t.motion??{keys:[t.base],repeat:'once'};
export function MotionTimeline({sidebar,transform,scene,project,selected,select,save,close}:Props){
  const all=useMemo(()=>targets(project),[project]);
  const [time,setTime]=useState(0);
  const [playing,play]=useState(false);
  const [speed,setSpeed]=useState(1);
  const [auto,setAuto]=useState(false);
  const [draft,setDraft]=useState<{target:Target,pose:Pose}>();
  const dragOrigin=useRef<{target:Target,pose:Pose}|null>(null);
  const [preview,setPreview]=useState<{target:Target,motion:Motion}>();
  const [,redraw]=useState(0);
  const current=all.find(t=>sameSelection(t.id,selected));
  const track=(t:Target)=>preview?.target===t?preview.motion:t.motion;
  const [expanded,setExpanded]=useState<Selection>(null);
  const [active,setActive]=useState<{id:Selection,c:Channel}>();
  const full=current && track(current);
  const channel=active && full && sameSelection(active.id,selected)?active.c:undefined;
  const m=full && lane(full,channel);
  const route=full && lane(full,'position');
  const displayed=current && (draft?.target===current?draft.pose:sample(initial(current),time));
  function editLane(edited:Motion) {
    if(current && full) commit(current,withLane(full,channel,edited));
  }
  const rows=all.filter(t=>track(t));
  const index=m?.keys.findIndex(k=>k.time===time)??-1;
  const key=m?.keys[index];
  const previous=m?.keys[index-1];
  const locked=current?.item.locked;
  const duration=rows.reduce((d,t)=>{
    const a=track(t)!;
    return Math.max(d,end(a)+(a.repeat==='bounce'?end(a)-startTime(a):0));
  },0);
  const repeating=rows.some(t=>track(t)!.repeat!=='once' && end(track(t)!)>startTime(track(t)!));
  const limit=Math.max(12,Math.ceil(Math.max(time,duration))+2);
  const scale=Math.min(62,50000/limit);
  function seek(v:number){
    play(false);setDraft(undefined);setTime(round(Math.max(0,v)));
  }
  function commit(t:Target,a?:Motion){
    setPreview(undefined);setDraft(undefined);play(false);
    if(!t.item.locked) save(setMotion(project,t,a));
  }
  function update(k:Partial<Key>){
    if(current && m && key) editLane({...m,keys:m.keys.map(p=>p===key?{...p,...k}:p)});
  }
  function shift(a:Motion,i:number,delta:number){
    const keys=a.keys.map((k,j)=>j<i?k:{...k,time:round(k.time+delta)});
    if(i===0 && !channel && delta < -startTime(a))return;
    editLane(i===0?translateTime(a,delta):{...a,keys});seek(keys[i].time);
  }
  function add(){
    if(!current) return;
    const root=initial(current), a=lane(root,channel);
    const at=index<0 && time>0?time:round(end(a)+2);
    const pose=displayed!;
    if(draft?.target===current || !channel) record(current,pose,at,true);
    else editLane(insertPose(a,at,pose));
    seek(at);
  }
  function record(t:Target,pose:Pose,at:number,allFields=false){
    const root=initial(t);
    const old=sample(root,at);
    const changed=channelIds.filter(c=>channels[c].some(axis=>pose[axis]!==old[axis]));
    let next=root;
    // Editing an expanded property must not split the other interpolation curves.
    const independent=(c:Channel)=>root.lanes?.[c] || (channel && t===current && !allFields);
    if(allFields || changed.some(c=>!independent(c))) next=insertPose(root,at,pose);
    for(const c of changed){
      if(independent(c)) next=withLane(next,c,insertPose(lane(root,c),at,pose));
    }
    commit(t,next);
  }
  function applyHandle(pose:Pose,done:boolean){
    if(!current)return;
    play(false);
    const original=sample(initial(current),time);
    const moving=pose.x!==original.x || pose.y!==original.y;
    const existing=full && (full.keys.some(k=>k.time===time) ||
      Object.values(full.lanes??{}).some(keys=>keys.some(k=>k.time===time)));
    if(done && (auto || (existing && !moving)))record(current,pose,time);
    else setDraft({target:current,pose});
  }
  function editPose(pose:Pose){
    if(!current)return;
    if(draft?.target===current && !auto) setDraft({target:current,pose});
    else record(current,pose,time);
  }
  useEffect(()=>{
    if(!playing) return;
    let frame=0, last=performance.now(), cursor=time;
    function tick(now:number){
      cursor+=(now-last)*speed/1000;last=now;
      if(!repeating && cursor>=duration){setTime(round(duration));play(false);return;}
      setTime(round(cursor));frame=requestAnimationFrame(tick);
    }
    frame=requestAnimationFrame(tick);
    return ()=>cancelAnimationFrame(frame);
  },[playing,speed,duration,repeating]);
  useLayoutEffect(()=>{
    const stop=scene.watchProjection(()=>redraw(n=>n+1));
    return ()=>{stop();scene.motionDrag=undefined;scene.showMotion([]);};
  },[scene]);
  useLayoutEffect(()=>{
    scene.showMotion(all.flatMap<[Target,Pose]>(t=>{
      const a=track(t);
      if(draft?.target===t) return [[t,draft.pose]];
      return a?[[t,sample(a,time)]]:[];
    }));
  },[all,time,draft,preview,scene,selected]);
  // A selection change ends a manual edit, but a project change (undo, open,
  // delete) invalidates the previous target and must never replay its draft.
  useLayoutEffect(()=>{
    dragOrigin.current=null;
    if(!draft || draft.target===current)return;
    const {target,pose}=draft;
    if(!all.includes(target)){setDraft(undefined);return;}
    const root=initial(target);
    const at=root.keys.some(k=>k.time===time)?round(end(root)+2):time;
    record(target,pose,at,true);
    seek(at);
  },[current,all]);
  useLayoutEffect(()=>{
    scene.motionDrag=(id,x,y,done)=>{
      const t=all.find(t=>sameSelection(t.id,id));
      if(!t || t.item.locked) return;
      play(false);
      if(!dragOrigin.current || dragOrigin.current.target!==t) {
        dragOrigin.current={target:t,pose:draft?.target===t?draft.pose:sample(initial(t),time)};
      }
      const p=dragOrigin.current.pose;
      const pose={...p,x:round(p.x+x),y:round(p.y+y)};
      if(done || (!x && !y))dragOrigin.current=null;
      if(done && auto) record(t,pose,time);
      else if(x||y)setDraft({target:t,pose});
      else if(draft?.target===t)setDraft({target:t,pose:p});
    };
  });
  function timelineDrag(e:PointerEvent,t:Target,i:number,whole=false,c?:Channel){
    const root=track(t)!, a=lane(root,c);
    setActive(c?{id:t.id,c}:undefined);
    select(t.id);seek(a.keys[i].time);
    if(t.item.locked) return;
    const prev=a.keys[i-1],next=a.keys[i+1], k=a.keys[i];
    const min=whole?k.time-startTime(a):prev?round(prev.time+prev.wait+.001):0;
    const max=next && !whole?round(next.time-k.wait-.001):1e8;
    drag(e,(x,_,done)=>{
      const at=Math.min(max,Math.max(min,round(k.time+(x-e.clientX)/scale)));
      const edited=whole?translateTime(a,at-k.time):{...a,keys:a.keys.map((p,j)=>i===j?{...p,time:at}:p)};
      const motion=withLane(root,c,edited);
      seek(at);
      if(!done)setPreview({target:t,motion});
      else if(at!==k.time)commit(t,motion);
      else setPreview(undefined);
    },()=>setPreview(undefined));
  }
  function projectPoint(p:Pose){return scene.projectPlanPoint(p.x,p.y,p.z);}
  const interval=Math.max(1,Math.ceil(50/scale));
  return <>
    {sidebar && current && <>
      {createPortal(<>{time.toFixed(3)} sn</>,sidebar.clock)}
      {full && displayed && createPortal(
        <fieldset className="motion-fields" disabled={playing || locked}>
          {axes.map(axis=>{
            const baseAngle=axis==='rz' && 'a' in current.item ? current.item.a : 0;
            return field(propertyLabels[axis]??axis.toUpperCase()+' (°)',displayed[axis]+baseAngle,
              v=>editPose({...displayed,[axis]:v-baseAngle}));
          })}
        </fieldset>,sidebar.transform)}
      {full && displayed && createPortal(
        <fieldset className="motion-fields" disabled={playing || locked}>
          {sizes.map(axis=>field(propertyLabels[axis],displayed[axis]!,
            v=>editPose(resizePose(displayed,axis,v,!!full.proportional)),.001,10000))}
        </fieldset>,sidebar.dimensions)}
      {createPortal(<fieldset className="motion-fields" disabled={playing || locked}>
        <div className="actions">
          {!m && !draft && <IconButton icon="addTrack" label="Animasyon ekle" onClick={()=>{commit(current,initial(current));seek(0);}} />}
          {(m||draft) && <IconButton icon="addKey" label="Nokta ekle" onClick={add} />}
          {full && m && <>
            <IconButton icon={full.proportional?'lock':'unlock'} label="Orantılı ölçekle" aria-pressed={!!full.proportional}
              onClick={()=>commit(current,{...full,proportional:!full.proportional})} />
            {key && m.keys.length>1 && <IconButton icon="removeKey" label="Noktayı sil" onClick={()=>{
              const keys=m.keys.filter(p=>p!==key);
              editLane({...m,keys});
              seek(keys[Math.max(0,index-1)].time);
            }} />}
            <IconButton icon="trash" label="Animasyonu sil" onClick={()=>commit(current)} />
          </>}
        </div>
        {locked ? <small>Öğe kilitli.</small> : draft && <small>Nokta ekleyin veya sahnede seçimi değiştirerek kaydedin.</small>}
      {full && m && <>
        {channel && <strong>{channelNames[channel]}</strong>}
        <label className="property-row"><span>Sabit nokta</span><select value={full.pivot??'origin'} onChange={e=>commit(current,{...full,pivot:e.target.value as Motion['pivot']})}>
          <option value="origin">Öğe başlangıcı</option><option value="bottom">Alt merkez</option>
          <option value="center">Merkez</option><option value="top">Üst merkez</option>
        </select></label>
        <label className="property-row"><span>Hareket noktası</span><select aria-label="Hareket noktası" value={index} onChange={e=>seek(m.keys[+e.target.value].time)}>
          <option value="-1" disabled>Nokta seç</option>
          {m.keys.map((k,i)=><option key={i} value={i}>{letter(i)} · {k.time} sn</option>)}
        </select></label>
        {key && <>
          {field(previous?'Süre (sn)':'Başlangıç',previous?key.time-previous.time-previous.wait:key.time,
            v=>shift(m,index,v-key.time+(previous?previous.time+previous.wait:0)),previous ? .001 : 0)}
          {field('Bekle (sn)',key.wait,v=>{
            const keys=m.keys.map((p,j)=>j===index?{...p,wait:v}:j>index?{...p,time:round(p.time+v-key.wait)}:p);
            editLane({...m,keys});
          },0)}
        </>}
        {key && <>
          {previous && <>
            {(!channel||channel==='position') && <label className="property-row"><span>Rota</span><select aria-label="Rota" value={+key.curve} onChange={e=>update({curve:!!+e.target.value})}>
              <option value="0">Doğrusal</option><option value="1">Eğrisel</option>
            </select></label>}
            <label className="property-row"><span>Hız geçişi</span><select aria-label="Hız geçişi" value={key.ease} onChange={e=>update({ease:e.target.value as Key['ease']})}>
              <option value="linear">Sabit</option><option value="in">Hızlan</option><option value="out">Yavaşla</option><option value="smooth">Yumuşak</option>
            </select></label>
          </>}
        </>}
        <label className="property-row"><span>Tekrar</span><select aria-label="Tekrar" value={full.repeat} onChange={e=>commit(current,{...full,repeat:e.target.value as Motion['repeat']})}>
          <option value="once">Tek sefer</option><option value="loop">Döngü</option><option value="bounce">Git-gel</option>
        </select></label>
      </>}
      </fieldset>,sidebar.animation)}
    </>}
    {current && route && full && !playing && !transform && <svg className="motion-route">
      {route.keys.slice(1).map((k,i)=>{
        const points=Array.from({length:25},(_,j)=>projectPoint(segment(route.keys,i+1,j/24)));
        return <path key={i} d={points.map((p,j)=>p?((points[j-1]?'L':'M')+p.x+' '+p.y):'').join(' ')}/>;
      })}
      {route.keys.map((k,i)=>{
        const p=projectPoint(k);
        return p && <g key={i} transform={`translate(${p.x} ${p.y})`} onPointerDown={e=>{
          setActive(full.lanes?.position?{id:current.id,c:"position"}:undefined);
          seek(k.time);
          if(locked)return;
          const start=scene.planPointAt(e.clientX,e.clientY,k.z);
          if(!start)return;
          drag(e,(x,y,done)=>{
            const hit=scene.planPointAt(x,y,k.z);
            if(!hit){setPreview(undefined);return;}
            const point={...k,x:round(k.x+hit.x-start.x),y:round(k.y+hit.y-start.y)};
            const edited={...route,keys:route.keys.map(v=>v===k?point:v)};
            const motion=full.lanes?.position?withLane(full,'position',edited):{...full,keys:edited.keys};
            if(!done)setPreview({target:current,motion});
            else if(point.x!==k.x||point.y!==k.y)commit(current,motion);
            else setPreview(undefined);
          },()=>setPreview(undefined));
        }}><circle r="10" fill={time===k.time?'#ffca70':'#a7e5ba'}/><text y="4" textAnchor="middle">{letter(i)}</text></g>;
      })}
    </svg>}
    {transform && current && displayed && !locked && !playing && !current.item.hidden &&
      <MotionHandles scene={scene} target={current} pose={displayed} change={applyHandle} cancel={()=>setDraft(undefined)} />}
    <section className="motion" aria-label="Animasyon zaman çizelgesi">
      <div className="motion-bar">
        <IconButton icon="rewind" label="Başa sar" onClick={()=>seek(0)} />
        <IconButton icon={playing?'pause':'play'} label={playing?'Duraklat':'Oynat'} disabled={!duration} onClick={()=>{
          if(!playing && time>=duration && !repeating)setTime(0);
          setDraft(undefined);play(!playing);
        }} />
        <IconButton icon="stop" label="Durdur" onClick={()=>seek(0)} />
        {field('Zaman (sn)',time,seek,0)}
        <select aria-label="Oynatma hızı" value={speed} onChange={e=>setSpeed(+e.target.value)}>
          {[.25,.5,1,1.5,2,4].map(s=><option key={s} value={s}>{s}×</option>)}
        </select>
        <IconButton icon="record" label="Otomatik kayıt" aria-pressed={auto} onClick={()=>setAuto(!auto)} />
        <IconButton icon="close" style={{marginLeft:'auto'}} label="Animasyonu kapat" onClick={close} />
      </div>
      <div className="motion-scroll">
        <div style={{width:140+scale*limit,minWidth:'100%',position:'relative'}}>
          <div className="motion-row"><b>Hareketler</b>
            <div className="motion-ruler" onPointerDown={e=>{
              const left=e.currentTarget.getBoundingClientRect().left;
              const scrub=(x:number)=>seek(Math.min(limit,(x-left)/scale));
              scrub(e.clientX);drag(e,scrub,()=>{});
            }}>
              {Array.from({length:Math.floor(limit/interval)+1},(_,i)=><span key={i} style={{left:i*interval*scale}}>{i*interval}s</span>)}
            </div>
          </div>
          {rows.flatMap(t=>{
            const open=sameSelection(t.id,expanded);
            const list:(Channel|undefined)[]=open?[undefined,...channelIds]:[undefined];
            return list.map(c=>{
            const a=lane(track(t)!,c), first=a.keys[0];
            function choose(at:number){
              setActive(c?{id:t.id,c}:undefined);
              select(t.id);seek(at);
            }
            return <div className="motion-row" key={all.indexOf(t)+'-'+c} data-active={current===t && channel===c}>
              {c?<button className="motion-channel" onClick={()=>choose(first.time)}>{channelNames[c]}</button>:
                <div className="motion-track-name">
                  <IconButton icon="chevron" label={t.name+' özellikleri'} aria-expanded={open}
                    onClick={()=>{setExpanded(open?null:t.id);choose(first.time);}} />
                  <button onClick={()=>choose(first.time)} title={t.name}>{t.name}</button>
                </div>}
              <div className="motion-lane">
                <button className="motion-strip" title="Tüm hareketi kaydır" style={{left:startTime(a)*scale,width:Math.max(22,(end(a)-startTime(a))*scale)}}
                  onPointerDown={e=>timelineDrag(e,t,0,true,c)}/>
                {a.keys.map((k,i)=><button key={i} className="motion-key" title={(c?channelNames[c]+' ':'')+letter(i)+' · '+k.time+' sn'}
                  aria-pressed={current===t && channel===c && index===i} style={{left:k.time*scale}}
                  onPointerDown={e=>timelineDrag(e,t,i,false,c)} onKeyDown={e=>{if(e.key==='Enter')choose(k.time);}}>
                  {letter(i)}{k.wait>0 && <i style={{width:k.wait*scale}}/>}</button>)}
              </div>
            </div>;
            });
          })}
          <div className="motion-cursor" style={{left:128+time*scale}}/>
        </div>
      </div>
    </section>
  </>;
}
