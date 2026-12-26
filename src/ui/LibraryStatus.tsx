import {useEffect,useReducer} from 'react';
import {IconButton} from './IconButton';
import type {Download,useLibraryModels} from './useLibraryModels';

const size=(bytes:number)=>(bytes/1048576).toLocaleString('tr-TR',{maximumFractionDigits:1});
export function progressText({progress,error}:Download){
  if(error)return error;
  if(progress?.phase==='wait')return 'Sunucu yoğun. '+Math.max(1,Math.ceil((progress.until-Date.now())/1000))+' sn sonra yeniden denenecek.';
  if(progress?.phase==='import')return 'Model hazırlanıyor…';
  if(progress?.phase==='download'&&progress.loaded)return 'İndiriliyor · '+size(progress.loaded)+(progress.total?' / '+size(progress.total):'')+' MB';
  return 'İndiriliyor…';
}

export function LibraryStatus({downloads,cancel,retry,missing,failed,problem,retryMissing}:ReturnType<typeof useLibraryModels>){
  const [,tick]=useReducer((n:number)=>n+1,0),waiting=downloads.some(d=>d.progress?.phase==='wait');
  useEffect(()=>{
    if(!waiting)return;
    const timer=window.setInterval(tick,1000);
    return ()=>window.clearInterval(timer);
  },[waiting]);
  return <>
    {downloads.map(d=><div key={d.id} className={'stage-message library-status'+(d.error?' stage-message-error':'')} role={d.error?'alert':'status'}>
      <span className="library-status-text"><b className="item-title" title={d.model.title}>{d.model.title}</b><span>{progressText(d)}</span></span>
      {d.error&&<button type="button" onClick={()=>retry(d)}>Yeniden dene</button>}
      <IconButton icon="close" label={d.model.title+(d.error?' · Kapat':' · İndirmeyi iptal et')} onClick={()=>cancel(d.id)}/>
    </div>)}
    {missing>failed&&<p className="stage-message" role="status">{missing-failed} kütüphane modeli yükleniyor…</p>}
    {failed>0&&<div className="stage-message stage-message-error library-status" role="alert">
      <span className="library-status-text"><b>{failed} kütüphane modeli yüklenemedi</b>
        <span>{problem} Yerlerinde aynı boyutta kutular gösteriliyor.</span></span>
      <button type="button" onClick={retryMissing}>Yeniden dene</button>
    </div>}
  </>;
}
