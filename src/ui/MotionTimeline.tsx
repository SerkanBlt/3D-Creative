import { useEffect, useLayoutEffect, useMemo, useState, type PointerEvent } from 'react';
import { sameSelection, type Selection } from '../project/architecture';
import type { Project } from '../project/schema';
import { axes, end, insertPose, round, sample, segment, setMotion, targets, type Key, type Motion, type Pose, type Target } from '../project/motion';
import type { SceneManager } from '../scene/SceneManager';
import './motion.css';
import { IconButton } from './IconButton';

interface Props {
  scene: SceneManager;
  project:Project;
  selected:Selection;
  select:(id:Selection)=>void;
  save:(p:Project)=>void;
  close:()=>void;
}
function field(label:string,value:number,change:(v:number)=>void,min=-1e8,max=1e8) {
  return <label key={label}>{label} <input type="number" key={value} defaultValue={round(value)} step=".001" min={min} max={max}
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
export function MotionTimeline({scene,project,selected,select,save,close}:Props){
  const all=useMemo(()=>targets(project),[project]);
  const [time,setTime]=useState(0);
  const [playing,play]=useState(false);
  const [speed,setSpeed]=useState(1);
  const [auto,setAuto]=useState(false);
  const [draft,setDraft]=useState<{target:Target,pose:Pose}>();
  const [preview,setPreview]=useState<{target:Target,motion:Motion}>();
  const [,redraw]=useState(0);
  const current=all.find(t=>sameSelection(t.id,selected));
  const track=(t:Target)=>preview?.target===t?preview.motion:t.motion;
  const m=current && track(current);
  const rows=all.filter(t=>track(t));
  const index=m?.keys.findIndex(k=>k.time===time)??-1;
  const key=m?.keys[index];
  const previous=m?.keys[index-1];
  const locked=current?.item.locked;
  const duration=rows.reduce((d,t)=>{
    const a=track(t)!;
    return Math.max(d,end(a)+(a.repeat==='bounce'?end(a)-a.keys[0].time:0));
  },0);
  const repeating=rows.some(t=>track(t)!.repeat!=='once' && end(track(t)!)>track(t)!.keys[0].time);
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
    if(current && m && key) commit(current,{...m,keys:m.keys.map(p=>p===key?{...p,...k}:p)});
  }
  function shift(t:Target,a:Motion,i:number,delta:number){
    const keys=a.keys.map((k,j)=>j<i?k:{...k,time:round(k.time+delta)});
    commit(t,{...a,keys});seek(keys[i].time);
  }
  function add(){
    if(!current) return;
    const a=initial(current);
    const at=time>end(a) || (index<0 && time>a.keys[0].time)?time:round(end(a)+2);
    const pose=draft?.target===current?draft.pose:sample(a,time);
    commit(current,insertPose(a,at,pose));seek(at);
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
  useEffect(()=>{setDraft(undefined);},[current]);
  useLayoutEffect(()=>{
    scene.motionDrag=(id,x,y,done)=>{
      const t=all.find(t=>sameSelection(t.id,id));
      if(!t || t.item.locked) return;
      play(false);
      const a=initial(t), p=sample(a,time);
      const pose={...p,x:round(p.x+x),y:round(p.y+y)};
      if(done && auto) commit(t,insertPose(a,time,pose));
      else setDraft(x||y?{target:t,pose}:undefined);
    };
  });
  function timelineDrag(e:PointerEvent,t:Target,i:number,whole=false){
    const a=track(t)!;
    select(t.id);seek(a.keys[i].time);
    if(t.item.locked) return;
    const prev=a.keys[i-1],next=a.keys[i+1], k=a.keys[i];
    const min=prev?round(prev.time+prev.wait+.001):0;
    const max=next && !whole?round(next.time-k.wait-.001):1e8;
    drag(e,(x,_,done)=>{
      const at=Math.min(max,Math.max(min,round(k.time+(x-e.clientX)/scale)));
      const motion={...a,keys:a.keys.map((p,j)=>whole||i===j?{...p,time:round(p.time+at-k.time)}:p)};
      seek(at);
      if(!done)setPreview({target:t,motion});
      else if(at!==k.time)commit(t,motion);
      else setPreview(undefined);
    },()=>setPreview(undefined));
  }
  function projectPoint(p:Pose){return scene.projectPlanPoint(p.x,p.y,p.z);}
  const interval=Math.max(1,Math.ceil(50/scale));
  return <>
    {current && m && !playing && <svg className="motion-route">
      {m.keys.slice(1).map((k,i)=>{
        const points=Array.from({length:25},(_,j)=>projectPoint(segment(m.keys,i+1,j/24)));
        return <path key={i} d={points.map((p,j)=>p?((points[j-1]?'L':'M')+p.x+' '+p.y):'').join(' ')}/>;
      })}
      {m.keys.map((k,i)=>{
        const p=projectPoint(k);
        return p && <g key={i} transform={`translate(${p.x} ${p.y})`} onPointerDown={e=>{
          seek(k.time);
          if(locked)return;
          const start=scene.planPointAt(e.clientX,e.clientY,k.z);
          if(!start)return;
          drag(e,(x,y,done)=>{
            const hit=scene.planPointAt(x,y,k.z);
            if(!hit){setPreview(undefined);return;}
            const point={...k,x:round(k.x+hit.x-start.x),y:round(k.y+hit.y-start.y)};
            const motion={...m,keys:m.keys.map(v=>v===k?point:v)};
            if(!done)setPreview({target:current,motion});
            else if(point.x!==k.x||point.y!==k.y)commit(current,motion);
            else setPreview(undefined);
          },()=>setPreview(undefined));
        }}><circle r="10" fill={index===i?'#ffca70':'#a7e5ba'}/><text y="4" textAnchor="middle">{letter(i)}</text></g>;
      })}
    </svg>}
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
        {current && !m && !draft && <IconButton icon="addTrack" label="Animasyon ekle" onClick={()=>{commit(current,initial(current));seek(0);}} disabled={locked} />}
        {current && (m||draft) && <IconButton icon="addKey" label="Nokta ekle" disabled={locked} onClick={add} />}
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
          {rows.map(t=>{
            const a=track(t)!, first=a.keys[0];
            return <div className="motion-row" key={all.indexOf(t)} data-active={current===t}>
              <button onClick={()=>{select(t.id);seek(first.time);}} title={t.name}>{t.name}</button>
              <div className="motion-lane">
                <button className="motion-strip" title="Tüm hareketi kaydır" style={{left:first.time*scale,width:Math.max(22,(end(a)-first.time)*scale)}}
                  onPointerDown={e=>timelineDrag(e,t,0,true)}/>
                {a.keys.map((k,i)=><button key={i} className="motion-key" title={letter(i)+' · '+k.time+' sn'}
                  aria-pressed={current===t && index===i} style={{left:k.time*scale}}
                  onPointerDown={e=>timelineDrag(e,t,i)} onKeyDown={e=>{if(e.key==='Enter'){select(t.id);seek(k.time);}}}>
                  {letter(i)}{k.wait>0 && <i style={{width:k.wait*scale}}/>}</button>)}
              </div>
            </div>;
          })}
          <div className="motion-cursor" style={{left:128+time*scale}}/>
        </div>
      </div>
      {current && m && <fieldset disabled={locked} className="motion-bar">
        <select aria-label="Hareket noktası" value={index} onChange={e=>seek(m.keys[+e.target.value].time)}>
          <option value="-1" disabled>Nokta seç</option>
          {m.keys.map((k,i)=><option key={i} value={i}>{letter(i)} · {k.time} sn</option>)}
        </select>
        {key && <>
          {field(previous?'Süre (sn)':'Başlangıç',previous?key.time-previous.time-previous.wait:key.time,
            v=>shift(current,m,index,v-key.time+(previous?previous.time+previous.wait:0)),previous ? .001 : 0)}
          {field('Bekle (sn)',key.wait,v=>{
            const keys=m.keys.map((p,j)=>j===index?{...p,wait:v}:j>index?{...p,time:round(p.time+v-key.wait)}:p);
            commit(current,{...m,keys});
          },0)}
          {axes.map(axis=>field(axis.length===1?axis.toUpperCase()+' m':axis.toUpperCase()+'°',key[axis],v=>update({[axis]:v})))}
          {previous && <>
            <select aria-label="Rota" value={+key.curve} onChange={e=>update({curve:!!+e.target.value})}>
              <option value="0">Doğrusal</option><option value="1">Eğrisel</option>
            </select>
            <select aria-label="Hız geçişi" value={key.ease} onChange={e=>update({ease:e.target.value as Key['ease']})}>
              <option value="linear">Sabit</option><option value="in">Hızlan</option><option value="out">Yavaşla</option><option value="smooth">Yumuşak</option>
            </select>
          </>}
          {m.keys.length>1 && <IconButton icon="removeKey" label="Noktayı sil" onClick={()=>{const keys=m.keys.filter(p=>p!==key);commit(current,{...m,keys});seek(keys[Math.max(0,index-1)].time);}} />}
        </>}
        <select aria-label="Tekrar" value={m.repeat} onChange={e=>commit(current,{...m,repeat:e.target.value as Motion['repeat']})}>
          <option value="once">Tek sefer</option><option value="loop">Döngü</option><option value="bounce">Git-gel</option>
        </select>
        <IconButton icon="trash" label="Animasyonu sil" onClick={()=>commit(current)} />
      </fieldset>}
      <small>{locked?'Öğe kilitli.':draft?'Konumu kaydetmek için Nokta ekle’yi seçin.':auto?'Cetvelden zamanı seçip öğeyi sürükleyin. Aynı saniyedeki nokta güncellenir.':'Öğeyi sürükleyip nokta ekleyin. Cetveli, harfleri veya hareket çubuğunu sürükleyerek zamanı değiştirin.'}</small>
    </section>
  </>;
}
