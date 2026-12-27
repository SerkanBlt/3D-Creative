import {useState,type ReactNode} from 'react';
import {modelSites,pageAddress} from '../library/modelSites';
import {desktopSites} from './desktopSites';
import {ModelImport} from './ModelImport';
import {errorText} from './messages';
import {UserSites} from './UserSites';
import type {ModelImports} from './useModelImport';

const desktop=desktopSites();

export function ModelSites({imports,full,page,setPage}:{imports:ModelImports;full:boolean;page:string;setPage:(page:string)=>void}){
  const [error,setError]=useState('');
  let address:string|undefined,problem='';
  try{address=page.trim()?pageAddress(page):undefined;}catch(cause){problem=errorText(cause,'');}
  const link=(url:string,content:ReactNode)=>desktop
    ?<button type="button" onClick={()=>{setError('');desktop.open(url).catch(cause=>setError(errorText(cause,'Site açılamadı.')));}}>{content}</button>
    :<a href={url} target="_blank" rel="noreferrer">{content}</a>;
  return <div className="model-sites">
    <p>{desktop?'Site sağdaki panelde açılır. İndirdiğiniz model sahneye kendiliğinden eklenir.'
      :'Site yeni sekmede açılır. İndirdiğiniz dosyayı sahneye sürükleyin veya aşağıdan seçin.'}</p>
    <ul>{modelSites.map(site=>{
      const content=<><b>{site.name}</b><span>{site.about}</span>
        <small>Lisans: {site.license}</small><small>{site.account?'Ücretsiz hesap ister':'Hesap istemez'} · {site.format}</small></>;
      return <li key={site.name}>{link(site.url,content)}</li>;
    })}</ul>
    <UserSites link={link}/>
    {error&&<p role="alert">{error}</p>}
    <p>Kullanmadan önce lisansı modelin kendi sayfasından kontrol edin. Bu siteler Frexi ile bağlantılı değildir.</p>
    {!desktop&&<label className="site-page">Modelin sayfa adresi (isteğe bağlı)
      <input type="url" value={page} placeholder="https://…" aria-invalid={!!problem} onChange={e=>setPage(e.target.value)}/>
      {problem?<small role="alert">{problem}</small>:<small>Hakkında penceresindeki kaynak listesine eklenir.</small>}
    </label>}
    <div className="actions quick-add"><ModelImport imports={imports} full={full||!!problem} options={()=>({page:address})}/></div>
  </div>;
}
