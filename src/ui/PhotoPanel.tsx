import { useEffect, useRef, useState, type RefObject } from 'react';
import type { SceneManager } from '../scene/SceneManager';
import type { PhotoProgress, PhotoSettings } from '../scene/PhotoRenderer';
import { Icon, IconButton } from './IconButton';
import './photo.css';

const initial:PhotoSettings={samples:64,bounces:4,scale:.75,exposure:1,denoise:true,sky:'day'};

export function PhotoPanel({scene,open,onClose}:{scene:RefObject<SceneManager|null>;open:boolean;onClose:()=>void}){
  const [settings,set]=useState(initial);
  const [edge,resolution]=useState(2048);
  const [progress,report]=useState<PhotoProgress>({label:'Yükleniyor',samples:0,exporting:false});
  const file=useRef<HTMLInputElement>(null);
  const change=(values:Partial<PhotoSettings>)=>set(s=>({...s,...values}));
  useEffect(()=>{
    // The parent creates SceneManager in its mount effect, after child effects.
    const frame=requestAnimationFrame(()=>void scene.current?.configurePhoto(settings,report));
    return ()=>cancelAnimationFrame(frame);
  },[scene,settings]);
  const {label,samples,exporting,error}=progress;
  const busy=exporting || label==='Yükleniyor';
  return <details className="photo-panel" hidden={!open} open={open}
    onToggle={event=>{if(!event.currentTarget.open)onClose();}}>
    <summary title="Photorealistic ayarları">
      <Icon name="photorealistic" />
      <span role="status" className={error?'photo-error':''}>{label} {samples>0 && samples+'/'+settings.samples}</span>
      <Icon name="chevron"/>
    </summary>
    <div className="photo-body">
      {exporting && <progress max={settings.samples} value={samples} aria-label="Render ilerlemesi"/>}
      <fieldset disabled={busy}>
        <label>Yansıma kalitesi<select value={settings.scale} onChange={e=>change({scale:+e.target.value})}>
          <option value="0.5">Hızlı</option><option value="0.75">Dengeli</option><option value="1">Yüksek</option>
        </select></label>
        <label>Ortam<select value={settings.sky} onChange={e=>change({sky:e.target.value as PhotoSettings['sky']})}>
          <option value="day">Gün ışığı</option><option value="studio">Stüdyo</option><option value="warm">Sıcak</option>
          {settings.hdr && <option value="file">{settings.hdr.name}</option>}
        </select></label>
        <div className="photo-file"><span>HDRI · .hdr</span>
          <input hidden ref={file} type="file" aria-label="HDRI dosyası" accept=".hdr" onChange={e=>{
            const hdr=e.target.files?.[0];
            if(hdr)change({sky:'file',hdr});
            e.target.value='';
          }}/>
          <IconButton icon="folder" label="HDRI aç" onClick={()=>file.current?.click()}/>
        </div>
        <label>Pozlama · {settings.exposure.toFixed(2)}<input type="range" min=".1" max="3" step=".05" value={settings.exposure} onChange={e=>change({exposure:+e.target.value})}/></label>
        <strong>PNG · Işın izleme</strong>
        <label>Örnek sayısı<select value={settings.samples} onChange={e=>change({samples:+e.target.value})}>
          {[1,4,8,16,32,64,128,256,512,1024].map(n=><option key={n}>{n}</option>)}
        </select></label>
        <label>Işık sekmesi<select value={settings.bounces} onChange={e=>change({bounces:+e.target.value})}>
          {[1,2,3,4,6,8,12].map(n=><option key={n}>{n}</option>)}
        </select></label>
        <label>Gürültü azaltma<input type="checkbox" checked={settings.denoise} onChange={e=>change({denoise:e.target.checked})}/></label>
        <label>PNG · uzun kenar<select value={edge} onChange={e=>resolution(+e.target.value)}>
          <option value="2048">2K · 2048 px</option><option value="3840">4K · 3840 px</option>
        </select></label>
      </fieldset>
      <div className="photo-file">
        <small>{exporting?'Çıktı ilk kadrajı korur. Gezinmeye devam edebilirsiniz.':'Işın izleme yalnızca PNG oluştururken çalışır.'}</small>
        {exporting?<IconButton icon="stop" label="Çıktıyı iptal et" onClick={()=>scene.current?.renderPhoto()}/>:
          <IconButton icon="download" label="PNG oluştur" disabled={busy||error||!(label==='Gezinmeye hazır'||label==='PNG hazır')} onClick={()=>scene.current?.renderPhoto(edge)}/>}
      </div>
    </div>
  </details>;
}
