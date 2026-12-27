import {useState,type FormEvent,type ReactNode} from 'react';
import {saveSites,userSites,withSite,type UserSite} from '../library/userSites';
import {IconButton} from './IconButton';
import {askConfirm,errorText} from './messages';

export function UserSites({link}:{link:(url:string,content:ReactNode)=>ReactNode}){
  const [sites,setSites]=useState(userSites),[error,setError]=useState('');
  // The site in the form. A new one has no previous address.
  const [form,setForm]=useState<UserSite&{previous?:string}>();
  function store(change:()=>UserSite[]){
    try{
      const next=change();
      saveSites(next);
      setSites(next);setForm(undefined);setError('');
    }catch(cause){setError(errorText(cause,'Site kaydedilemedi.'));}
  }
  function submit(e:FormEvent){
    e.preventDefault();
    if(form)store(()=>withSite(sites,form.name,form.url,form.previous));
  }
  return <section className="user-sites" aria-label="Sitelerim">
    <h3>Sitelerim</h3>
    {sites.length>0&&<>
      <ul>{sites.map(site=><li key={site.url}>
        {link(site.url,<><b>{site.name}</b><small>{new URL(site.url).hostname}</small></>)}
        <IconButton icon="edit" label={site.name+' sitesini düzenle'} onClick={()=>{setForm({...site,previous:site.url});setError('');}}/>
        <IconButton icon="trash" label={site.name+' sitesini sil'} onClick={async()=>{
          if(await askConfirm(site.name+' listeden silinsin mi?','Sil'))store(()=>sites.filter(s=>s.url!==site.url));
        }}/>
      </li>)}</ul>
      <p>Bu siteleri Frexi denemedi. Lisansı ve GLB, glTF, OBJ, STL veya ZIP verip vermediğini siteden kontrol edin.</p>
    </>}
    {form?<form noValidate onSubmit={submit}>
      <label>Site adresi<input type="url" autoFocus value={form.url} placeholder="https://…" onChange={e=>setForm({...form,url:e.target.value})}/></label>
      <label>Site adı (isteğe bağlı)<input value={form.name} maxLength={60} onChange={e=>setForm({...form,name:e.target.value})}/></label>
      {error&&<p role="alert">{error}</p>}
      <div className="actions">
        <button type="button" onClick={()=>{setForm(undefined);setError('');}}>Vazgeç</button>
        <button type="submit" className="primary">{form.previous===undefined?'Ekle':'Kaydet'}</button>
      </div>
    </form>:<>
      {error&&<p role="alert">{error}</p>}
      <button type="button" className="add-site" onClick={()=>{setForm({name:'',url:''});setError('');}}>Site ekle</button>
    </>}
  </section>;
}
