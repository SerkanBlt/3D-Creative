import {useEffect,useRef,useState} from 'react';
import {IconButton} from './IconButton';
import type {ModelImports} from './useModelImport';

const label=(path:string)=>path.replace(/^.*\//,'').replace(/\.[^.]+$/,'');

// Chooses models from a ZIP that holds several. It stays open so that more than one can be added.
export function ModelPack({imports:{pack,busy,error,pick,closePack},full}:{imports:ModelImports;full:boolean}){
  const ref=useRef<HTMLDialogElement>(null);
  const [query,setQuery]=useState(''),[added,setAdded]=useState<string>();
  useEffect(()=>{
    if(!pack)return;
    setQuery('');setAdded(undefined);
    if(!ref.current?.open)ref.current?.showModal();
  },[pack]);
  if(!pack)return null;
  const words=query.toLocaleLowerCase('tr').split(/\s+/).filter(Boolean);
  const found=pack.models.filter(path=>words.every(word=>label(path).toLocaleLowerCase('tr').includes(word)));
  return <dialog ref={ref} className="save-dialog about-dialog" aria-label="Paketten model seç" onClose={closePack}
    onKeyDown={e=>e.stopPropagation()} onKeyUp={e=>e.stopPropagation()}>
    <div className="about-heading"><h2>{pack.name}</h2><IconButton icon="close" label="Paketi kapat" onClick={()=>ref.current?.close()}/></div>
    <p>Pakette {pack.models.length} model var. Eklemek istediklerinize tıklayın.</p>
    <input type="search" className="pack-search" aria-label="Pakette ara" placeholder="Pakette ara" value={query} onChange={e=>setQuery(e.target.value)}/>
    <ul className="pack-list">{found.map(path=><li key={path}>
      <button type="button" title={path} disabled={busy||full} onClick={async()=>{if(await pick(path))setAdded(label(path));}}>{label(path)}</button>
    </li>)}</ul>
    {!found.length&&<p>Aramayla eşleşen model yok.</p>}
    {error?<p role="alert">{error}</p>:<p role="status">{busy?'Model hazırlanıyor…':added?added+' sahneye eklendi.':''}</p>}
  </dialog>;
}
