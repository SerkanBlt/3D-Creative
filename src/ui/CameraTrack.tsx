import { end, round, translateTime, type Key, type Motion } from '../project/motion';
import { IconButton } from './IconButton';
import { drag, field, letter } from './timeline';

interface RowProps {
  track:Motion;
  time:number;
  scale:number;
  active:boolean;
  choose:(at:number)=>void;
  preview:(m?:Motion)=>void;
  commit:(m:Motion)=>void;
}
export function CameraRow({track,time,scale,active,choose,preview,commit}:RowProps){
  function move(e:React.PointerEvent,i:number,whole=false){
    const k=track.keys[i], prev=track.keys[i-1], next=track.keys[i+1];
    choose(k.time);
    const min=whole?0:prev?round(prev.time+prev.wait+.001):0;
    const max=next && !whole?round(next.time-k.wait-.001):1e8;
    drag(e,(x,_,done)=>{
      const at=Math.min(max,Math.max(min,round(k.time+(x-e.clientX)/scale)));
      const edited=whole?translateTime(track,at-k.time):{...track,keys:track.keys.map((p,j)=>i===j?{...p,time:at}:p)};
      choose(at);
      if(!done) preview(edited);
      else if(at!==k.time) commit(edited);
      else preview(undefined);
    },()=>preview(undefined));
  }
  const first=track.keys[0];
  return <div className="motion-row" data-active={active}>
    <button className="motion-channel motion-camera" onClick={()=>choose(first.time)}>Kamera</button>
    <div className="motion-lane">
      <button className="motion-strip" title="Kamera hareketini kaydır" style={{left:first.time*scale,width:Math.max(22,(end(track)-first.time)*scale)}}
        onPointerDown={e=>move(e,0,true)}/>
      {track.keys.map((k,i)=><button key={i} className="motion-key" title={'Kamera '+letter(i)+' · '+k.time+' sn'}
        aria-pressed={active && k.time===time} style={{left:k.time*scale}}
        onPointerDown={e=>move(e,i)} onKeyDown={e=>{if(e.key==='Enter')choose(k.time);}}>
        {letter(i)}{k.wait>0 && <i style={{width:k.wait*scale}}/>}</button>)}
    </div>
  </div>;
}

interface BarProps {
  track:Motion;
  time:number;
  disabled:boolean;
  canCapture:boolean;
  seek:(at:number)=>void;
  capture:()=>void;
  commit:(m?:Motion)=>void;
}
export function CameraBar({track,time,disabled,canCapture,seek,capture,commit}:BarProps){
  const index=track.keys.findIndex(k=>k.time===time);
  const key=track.keys[index], previous=track.keys[index-1];
  const update=(k:Partial<Key>)=>commit({...track,keys:track.keys.map(p=>p===key?{...p,...k}:p)});
  function shift(delta:number){
    if(index===0 && delta < -key.time) return;
    commit(index===0?translateTime(track,delta)
      :{...track,keys:track.keys.map((k,i)=>i<index?k:{...k,time:round(k.time+delta)})});
    seek(round(key.time+delta));
  }
  return <fieldset className="motion-bar motion-camera-bar" aria-label="Kamera noktası" disabled={disabled}>
    <label><span>Kamera</span><select aria-label="Kamera hareket noktası" value={index} onChange={e=>seek(track.keys[+e.target.value].time)}>
      <option value="-1" disabled>Nokta seç</option>
      {track.keys.map((k,i)=><option key={i} value={i}>{letter(i)} · {k.time} sn</option>)}
    </select></label>
    {key && <>
      {field(previous?'Süre (sn)':'Başlangıç',previous?key.time-previous.time-previous.wait:key.time,
        v=>shift(v-key.time+(previous?previous.time+previous.wait:0)),previous ? .001 : 0)}
      {field('Bekle (sn)',key.wait,v=>commit({...track,keys:track.keys.map((p,j)=>
        j===index?{...p,wait:v}:j>index?{...p,time:round(p.time+v-key.wait)}:p)}),0)}
      {previous && <>
        <label><span>Rota</span><select aria-label="Kamera rotası" value={+key.curve} onChange={e=>update({curve:!!+e.target.value})}>
          <option value="0">Doğrusal</option><option value="1">Eğrisel</option>
        </select></label>
        <label><span>Hız geçişi</span><select aria-label="Kamera hız geçişi" value={key.ease} onChange={e=>update({ease:e.target.value as Key['ease']})}>
          <option value="linear">Sabit</option><option value="in">Hızlan</option><option value="out">Yavaşla</option><option value="smooth">Yumuşak</option>
        </select></label>
      </>}
    </>}
    <label><span>Tekrar</span><select aria-label="Kamera tekrarı" value={track.repeat} onChange={e=>commit({...track,repeat:e.target.value as Motion['repeat']})}>
      <option value="once">Tek sefer</option><option value="loop">Döngü</option><option value="bounce">Git-gel</option>
    </select></label>
    {key && <>
      <IconButton icon="apply" label="Görünümü bu noktaya yaz" disabled={!canCapture} onClick={capture}/>
      {track.keys.length>1 && <IconButton icon="removeKey" label="Kamera noktasını sil" onClick={()=>{
        const keys=track.keys.filter(k=>k!==key);
        commit({...track,keys});
        seek(keys[Math.max(0,index-1)].time);
      }}/>}
    </>}
    <IconButton icon="trash" label="Kamera animasyonunu sil" onClick={()=>commit(undefined)}/>
  </fieldset>;
}
