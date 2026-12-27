import { useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent } from 'react';
import { drag, field, letter } from './timeline';
import { CameraBar, CameraRow } from './CameraTrack';
import { VideoExport } from './VideoExport';
import { videoFormat } from '../scene/videoRecorder';
import { addView } from '../project/cameraTrack';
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
  flying:boolean;
  plan:boolean;
  scene: SceneManager;
  project:Project;
  selected:Selection;
  select:(id:Selection)=>void;
  save:(p:Project)=>void;
  close:()=>void;
}
const initial=(t:Target):Motion=>t.motion??{keys:[t.base],repeat:'once'};
export function MotionTimeline({sidebar,transform,flying,plan,scene,project,selected,select,save,close}:Props){
  const all=useMemo(()=>targets(project),[project]);
  const [time,setTime]=useState(0);
  const [playing,play]=useState(false);
  const [speed,setSpeed]=useState(1);
  const [showPoints,setShowPoints]=useState(()=>localStorage.getItem('motion-show-points')!=='false');
  const [draft,setDraft]=useState<{target:Target,pose:Pose}>();
  const [preview,setPreview]=useState<{target:Target,motion:Motion}>();
  const [,redraw]=useState(0);
  const current=all.find(t=>sameSelection(t.id,selected));
  const track=(t:Target)=>preview?.target===t?preview.motion:t.motion;
  const [expanded,setExpanded]=useState<Selection>(null);
  const [active,setActive]=useState<{id:Selection,c:Channel}>();
  const full=current && track(current);
  const channel=active && full && sameSelection(active.id,selected)
    && (active.c!=='open' || full.lanes?.open)?active.c:undefined;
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
  const [cameraPreview,setCameraPreview]=useState<Motion>();
  const [cameraActive,setCameraActive]=useState(false);
  const [follow,setFollow]=useState(true);
  const shot=cameraPreview ?? project.cameraTrack;
  const [exporting,setExporting]=useState(false);
  const [exportError,setExportError]=useState('');
  const format=useMemo(videoFormat,[]);
  const tracks=[...rows.map(t=>track(t)!),...(shot?[shot]:[])];
  const duration=tracks.reduce((d,a)=>{
    return Math.max(d,end(a)+(a.repeat==='bounce'?end(a)-startTime(a):0));
  },0);
  const repeating=tracks.some(a=>a.repeat!=='once' && end(a)>startTime(a));
  const limit=Math.max(12,Math.ceil(Math.max(time,duration))+2);
  const scale=Math.min(62,50000/limit);
  function seek(v:number){
    play(false);setDraft(undefined);setTime(round(Math.max(0,v)));
  }
  function commit(t:Target,a?:Motion){
    setPreview(undefined);setDraft(undefined);play(false);
    if(!t.item.locked) save(setMotion(project,t,a));
  }
  function commitCamera(cameraTrack?:Motion){
    setCameraPreview(undefined);setDraft(undefined);play(false);
    save({...project,cameraTrack});
  }
  function captureCamera(at:number){
    const view=scene.viewPose();
    if(!view) return;
    commitCamera(addView(shot,at,view));
    setCameraActive(true);setTime(at);
  }
  function chooseCamera(at:number){setCameraActive(true);seek(at);}
  // Only a change of time or track moves the view, so it stays free while paused.
  const viewed=useRef([time,shot,follow,exporting]);
  useLayoutEffect(()=>{
    const next=[time,shot,follow,exporting];
    if(viewed.current.every((v,i)=>v===next[i])) return;
    viewed.current=next;
    // The video always shows the camera animation.
    if((follow || exporting) && shot) scene.showCamera(sample(shot,time));
  },[time,shot,follow,exporting,scene]);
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
    if(!channel) record(current,pose,at,true);
    else editLane(insertPose(a,at,pose));
    seek(at);
  }
  function record(t:Target,pose:Pose,at:number,allFields=false){
    const root=initial(t);
    const old=sample(root,at);
    // Opening has its own lane, written only by editOpening.
    const {open:_,...placed}=pose;
    const changed=channelIds.filter(c=>c!=='open' && channels[c].some(axis=>pose[axis]!==old[axis]));
    let next=root;
    // Editing an expanded property must not split the other interpolation curves.
    const independent=(c:Channel)=>root.lanes?.[c] || (channel && channel!=='open' && t===current && !allFields);
    if(allFields || changed.some(c=>!independent(c))) next=insertPose(root,at,placed);
    for(const c of changed){
      if(independent(c)) next=withLane(next,c,insertPose(lane(root,c),at,placed));
    }
    commit(t,next);
  }
  function applyHandle(pose:Pose,done:boolean){
    if(!current)return;
    play(false);
    if(done) record(current,pose,time);
    else setDraft({target:current,pose});
  }
  function editPose(pose:Pose){
    if(current) record(current,pose,time);
  }
  function editOpening(open:number){
    if(!current || !displayed) return;
    const root=initial(current);
    // A first key later than zero animates from the designed state.
    const keys=root.lanes?.open ?? (time>0?[{...current.base,open:current.opening}]:[]);
    commit(current,withLane(root,'open',insertPose({keys,repeat:'once'},time,{...displayed,open})));
    setActive({id:current.id,c:'open'});setExpanded(current.id);
  }
  useEffect(()=>{
    if(!playing) return;
    let frame=0, last=performance.now(), cursor=time;
    function tick(now:number){
      cursor+=(now-last)*(exporting?1:speed)/1000;last=now;
      // A video holds one full run, also of repeating animations.
      if((!repeating || exporting) && cursor>=duration){setTime(round(duration));play(false);return;}
      setTime(round(cursor));frame=requestAnimationFrame(tick);
    }
    frame=requestAnimationFrame(tick);
    return ()=>cancelAnimationFrame(frame);
  },[playing,speed,duration,repeating,exporting]);
  // Flight only plays the animation: the editing overlays stay out of the camera's way.
  useLayoutEffect(()=>{
    if(!flying) return scene.watchProjection(()=>redraw(n=>n+1));
  },[scene,flying]);
  useLayoutEffect(()=>()=>{scene.motionDrag=undefined;scene.showMotion([]);},[scene]);
  const panel=useRef<HTMLElement>(null);
  // Lets the flight controls sit above this panel instead of underneath it.
  useLayoutEffect(()=>{
    const element=panel.current!, stage=element.parentElement!;
    const observer=new ResizeObserver(()=>stage.style.setProperty('--motion-height',element.offsetHeight+'px'));
    observer.observe(element);
    return ()=>{observer.disconnect();stage.style.removeProperty('--motion-height');};
  },[]);
  useLayoutEffect(()=>{
    scene.showMotion(all.flatMap<[Target,Pose]>(t=>{
      const a=track(t);
      if(draft?.target===t) return [[t,draft.pose]];
      return a?[[t,sample(a,time)]]:[];
    }));
  },[all,time,draft,preview,scene,selected]);
  useLayoutEffect(()=>{
    // Without a drag handler, double-click opens doors in flight as usual.
    scene.motionDrag=flying?undefined:(id,x,y,done,free=false)=>{
      const t=all.find(t=>sameSelection(t.id,id));
      if(!t || t.item.locked) return;
      if(!x && !y){setDraft(undefined);return;}
      play(false);
      // Pointer deltas are relative to the start of the drag, never the preview.
      const p=sample(initial(t),time);
      const delta=scene.alignMotion(t,p,all,other=>sample(initial(other),time),x,y,free,done);
      const pose={...p,x:round(p.x+delta.x),y:round(p.y+delta.y)};
      if(done) record(t,pose,time);
      else setDraft({target:t,pose});
    };
  });
  function timelineDrag(e:PointerEvent,t:Target,i:number,whole=false,c?:Channel){
    const root=track(t)!, a=lane(root,c);
    setActive(c?{id:t.id,c}:undefined);setCameraActive(false);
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
  // Keep the actual anchor free for dragging the item, even in top view.
  const occupied=new Map<string,number>();
  function marker(x:number,y:number){
    const cell=Math.round(x/24)+','+Math.round(y/24);
    const n=occupied.get(cell)??0;
    occupied.set(cell,n+1);
    const direction=x>scene.viewportWidth/2?-1:1;
    return {x:x+direction*(25+25*(n%5)),y:y+(y<100?1:-1)*(25+25*Math.floor(n/5))};
  }
  const interval=Math.max(1,Math.ceil(50/scale));
  return <>
    {!flying && sidebar && current && <>
      {createPortal(<>{time.toFixed(3)} sn</>,sidebar.clock)}
      {displayed && createPortal(
        <fieldset className="motion-fields" disabled={playing || locked}>
          {axes.map(axis=>{
            const baseAngle=axis==='rz' && 'a' in current.item ? current.item.a : 0;
            return field(propertyLabels[axis]??axis.toUpperCase()+' (°)',displayed[axis]+baseAngle,
              v=>editPose({...displayed,[axis]:v-baseAngle}));
          })}
        </fieldset>,sidebar.transform)}
      {displayed && createPortal(
        <fieldset className="motion-fields" disabled={playing || locked}>
          {sizes.map(axis=>field(propertyLabels[axis],displayed[axis]!,
            v=>editPose(resizePose(displayed,axis,v,!!full?.proportional)),.001,10000))}
        </fieldset>,sidebar.dimensions)}
      {createPortal(<fieldset className="motion-fields" disabled={playing || locked}>
        <div className="actions">
          {!m && <IconButton icon="addTrack" label="Animasyon ekle" onClick={()=>record(current,current.base,time,true)} />}
          {m && <IconButton icon="addKey" label="Nokta ekle" onClick={add} />}
          {full && m && <>
            <IconButton icon={full.proportional?'lock':'unlock'} label="Orantılı ölçekle" aria-pressed={!!full.proportional}
              onClick={()=>commit(current,{...full,proportional:!full.proportional})} />
            {key && (m.keys.length>1 || channel==='open') && <IconButton icon="removeKey" label="Noktayı sil" onClick={()=>{
              const keys=m.keys.filter(p=>p!==key);
              if(!keys.length){
                const {open:_,...lanes}=full.lanes!;
                commit(current,{...full,lanes});
                return;
              }
              editLane({...m,keys});
              seek(keys[Math.max(0,index-1)].time);
            }} />}
            <IconButton icon="trash" label="Animasyonu sil" onClick={()=>commit(current)} />
          </>}
        </div>
        {locked && <small>Öğe kilitli.</small>}
      {current.opening!==undefined && field('Açıklık (%)',(displayed?.open ?? current.opening)*100,v=>editOpening(v/100),0,100)}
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
    {!flying && current && route && full && showPoints && !current.item.hidden && <svg className="motion-route">
      {route.keys.slice(1).map((k,i)=>{
        const points=Array.from({length:25},(_,j)=>projectPoint(segment(route.keys,i+1,j/24)));
        return <path key={i} d={points.map((p,j)=>p?((points[j-1]?'L':'M')+p.x+' '+p.y):'').join(' ')}/>;
      })}
      {route.keys.map((k,i)=>{
        const p=projectPoint(k);
        if(!p)return null;
        const label=marker(p.x,p.y);
        return <g key={i} transform={`translate(${label.x} ${label.y})`} onPointerDown={e=>{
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
        }}>
          <title>{letter(i)} · {k.time} sn</title>
          <line x2={p.x-label.x} y2={p.y-label.y} stroke="#ffe4a2" pointerEvents="none"/>
          <circle r="10" fill={time===k.time?'#ffca70':'#a7e5ba'}/>
          <text y="4" textAnchor="middle">{letter(i)}</text>
        </g>;
      })}
    </svg>}
    {!flying && transform && current && displayed && !locked && !playing && !current.item.hidden &&
      <MotionHandles scene={scene} target={current} pose={displayed} change={applyHandle} cancel={()=>setDraft(undefined)} />}
    <section ref={panel} className="motion" aria-label="Animasyon zaman çizelgesi">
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
        <IconButton icon={showPoints?'eye':'eyeOff'} label={showPoints?'Noktaları gizle':'Noktaları göster'}
          aria-pressed={showPoints} onClick={()=>{
            setShowPoints(!showPoints);
            localStorage.setItem('motion-show-points',String(!showPoints));
          }} />
        <IconButton icon="addCamera" label="Kamera noktası ekle" disabled={plan || playing}
          onClick={()=>captureCamera(shot?.keys.some(k=>k.time===time)?round(end(shot)+2):time)} />
        {shot && <IconButton icon="followCamera" label="Kameradan izle" aria-pressed={follow} onClick={()=>setFollow(!follow)} />}
        {format && <IconButton icon="download" label="Video olarak indir" disabled={!duration || playing} onClick={()=>{
          setExportError('');setDraft(undefined);setTime(0);setExporting(true);
        }} />}
        <IconButton icon="close" style={{marginLeft:'auto'}} label="Animasyonu kapat" onClick={close} />
      </div>
      {exportError && <small role="alert">{exportError}</small>}
      {exporting && format && <VideoExport scene={scene} format={format} time={time} duration={round(duration)} playing={playing}
        play={()=>play(true)} done={error=>{setExporting(false);play(false);setExportError(error??'');}} />}
      {cameraActive && shot && <CameraBar track={shot} time={time} disabled={playing} canCapture={!plan}
        seek={seek} capture={()=>captureCamera(time)} commit={commitCamera} />}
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
          {shot && <CameraRow track={shot} time={time} scale={scale} active={cameraActive}
            choose={chooseCamera} preview={setCameraPreview} commit={commitCamera} />}
          {rows.flatMap(t=>{
            const open=sameSelection(t.id,expanded);
            const list:(Channel|undefined)[]=open?[undefined,...channelIds.filter(c=>c!=='open' || track(t)!.lanes?.open)]:[undefined];
            return list.map(c=>{
            const a=lane(track(t)!,c), first=a.keys[0];
            function choose(at:number){
              setActive(c?{id:t.id,c}:undefined);setCameraActive(false);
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
