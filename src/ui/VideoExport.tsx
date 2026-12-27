import { useEffect, useRef } from 'react';
import { recordVideo } from '../scene/videoRecorder';
import type { SceneManager } from '../scene/SceneManager';

interface Props {
  scene:SceneManager;
  format:{type:string;extension:string};
  time:number;
  duration:number;
  playing:boolean;
  play:()=>void;
  done:(error?:string)=>void;
}
// Records one run of the timeline. The modal dialog keeps the scene untouched meanwhile.
export function VideoExport({scene,format,time,duration,playing,play,done}:Props){
  const dialog=useRef<HTMLDialogElement>(null);
  const recorder=useRef<ReturnType<typeof recordVideo>>(undefined);
  useEffect(()=>{
    dialog.current!.showModal();
    try{ recorder.current=recordVideo(format.type,frame=>scene.captureFrames(frame)); }
    catch{ done('Video kaydı başlatılamadı.'); return; }
    play();
    // A hidden window stops drawing, which would leave a hole in the video.
    const hidden=()=>{if(document.hidden) done('Pencere gizlendiği için video kaydı iptal edildi.');};
    document.addEventListener('visibilitychange',hidden);
    return ()=>{document.removeEventListener('visibilitychange',hidden);recorder.current?.cancel();};
  },[]);
  const finished=!playing && time>=duration;
  useEffect(()=>{
    if(!finished) return;
    // Leave time for the last frame to reach the stream.
    const timer=window.setTimeout(async()=>{
      const blob=await recorder.current!.stop();
      const url=URL.createObjectURL(blob);
      const link=document.createElement('a');
      link.href=url;
      link.download='daire-animasyon.'+format.extension;
      link.click();
      window.setTimeout(()=>URL.revokeObjectURL(url),10_000);
      done();
    },250);
    return ()=>window.clearTimeout(timer);
  },[finished]);
  return <dialog ref={dialog} className="video-export" aria-label="Video dışa aktarma" onCancel={e=>{e.preventDefault();done();}}>
    <p role="status">Video hazırlanıyor… {time.toFixed(1)} / {duration.toFixed(1)} sn</p>
    <button type="button" onClick={()=>done()}>İptal</button>
  </dialog>;
}
