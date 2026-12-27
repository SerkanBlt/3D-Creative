import {useEffect,useRef} from 'react';
import {creditText,reencoded,usedModels,usedOrigins} from '../library/credits';
import {knownSite,siteName} from '../library/modelSites';
import {cacheKey,sources} from '../library/sources';
import type {Project} from '../project/schema';
import {IconButton} from './IconButton';

export function AboutDialog({project,close}:{project:Project;close:()=>void}){
  const ref=useRef<HTMLDialogElement>(null),used=usedModels(project),origins=usedOrigins(project);
  useEffect(()=>{ref.current?.showModal();},[]);
  function save(){
    const link=document.createElement('a'),url=URL.createObjectURL(new Blob(['\uFEFF'+creditText(project)],{type:'text/plain'}));
    link.href=url;
    link.download='model-atiflari.txt';
    link.click();
    window.setTimeout(()=>URL.revokeObjectURL(url),10000);
  }
  const {license}=sources.abo,{polyhaven}=sources;
  const external={target:'_blank',rel:'noreferrer'};
  return <dialog ref={ref} className="save-dialog about-dialog" aria-label="Hakkında" onClose={close}
    onKeyDown={e=>e.stopPropagation()} onKeyUp={e=>e.stopPropagation()}>
    <div className="about-heading"><h2>Frexi hakkında</h2><IconButton icon="close" label="Hakkında penceresini kapat" onClick={()=>ref.current?.close()}/></div>
    <p>Frexi V7.3 ile mekânları planlayabilir, 3D modellerle döşeyebilir ve görselleştirebilirsiniz.</p>
    <h3>Model kütüphanesi</h3>
    <ul>{Object.values(sources).map(s=><li key={s.author}><b>{s.author}</b> · <a href={s.url} {...external}>{s.dataset}</a> · {s.license.name}</li>)}</ul>
    <p>Amazon, Google ve NVIDIA modelleri <a href={license.url} {...external}>{license.name}</a> lisansıyla kullanılır. Dosyalar {reencoded}; <a href="https://huggingface.co/codepawl" {...external}>Hugging Face</a> üzerinden indirilir. Poly Haven modelleri <a href={polyhaven.license.url} {...external}>{polyhaven.license.name}</a> ile yayımlanır, atıf gerektirmez ve doğrudan Poly Haven'dan indirilir. Frexi modelleri sahneye eklerken dokuları ve geometriyi küçültebilir.</p>
    <p>Amazon, Google, NVIDIA, CodePawl ve Poly Haven, Frexi ile bağlantılı değildir ve Frexi'yi onaylamaz. Marka ve ürün adları sahiplerine aittir.</p>
    <h3>Bu sahnede kullanılan modeller</h3>
    {used.length+origins.length?<>
      <ul className="about-models">{used.map(model=><li key={cacheKey(model)}>{model.title} · {sources[model.source].author}</li>)}
        {origins.map(({title,url})=><li key={url+title}>{title} · {knownSite(url)?<a href={url} {...external}>{siteName(url)}</a>:url}</li>)}</ul>
      {origins.length>0&&<p>Sitelerden indirilen modellerin lisansını ve sahibini kendi sayfalarında bulabilirsiniz.</p>}
      <p>Sahneyi veya görüntülerini paylaşırken bu listeyi de ekleyin. Liste proje dosyasında da bulunur.</p>
      <div className="actions"><button type="button" className="primary" onClick={save}>Atıf listesini indir</button></div>
    </>:<p>Kaynağı kayıtlı model yok.</p>}
  </dialog>;
}
