import {useDeferredValue,useEffect,useMemo,useRef,useState} from 'react';
import {isBranded,loadCatalog,searchCatalog,type LibraryItem} from '../library/catalog';
import {license,reencoded} from '../library/credits';
import {cacheKey,sources,type LibraryRef,type Source} from '../library/sources';
import {cacheLimit,cacheLimits,cacheUsage,clearCache,fetchThumb,setCacheLimit} from '../library/store';
import {Icon} from './IconButton';
import {libraryDragType} from './libraryDrag';
import {askConfirm,errorText} from './messages';

const rowHeight=60;
function Thumb({item}:{item:LibraryItem}){
  const [url,setUrl]=useState<string>();
  const key=cacheKey(item);
  useEffect(()=>{
    const controller=new AbortController();
    let address:string|undefined;
    // Rows that only pass by while scrolling must not use up the request limit of the server.
    const timer=setTimeout(()=>fetchThumb(item,controller.signal).then(blob=>{
      if(!controller.signal.aborted)setUrl(address=URL.createObjectURL(blob));
    }).catch(()=>{/* The icon stays in place of a missing picture. */}),120);
    return ()=>{
      clearTimeout(timer);controller.abort();
      if(address)URL.revokeObjectURL(address);
    };
  },[key]);
  return <span className="library-thumb">{url?<img src={url} alt="" draggable={false}/>:<Icon name="cube"/>}</span>;
}

function CacheSettings({active}:{active:boolean}){
  const [used,setUsed]=useState<number>(),[limit,setLimit]=useState(cacheLimit),[open,setOpen]=useState(false);
  const refresh=()=>void cacheUsage().then(setUsed,()=>setUsed(undefined));
  useEffect(()=>{if(active&&open)refresh();},[active,open]);
  return <details className="library-details" onToggle={e=>setOpen(e.currentTarget.open)}>
    <summary><Icon name="chevron"/>Önbellek</summary>
    <p>İndirilen modeller bu cihazda saklanır ve internet olmadan da açılır.{used!==undefined&&<> Kullanılan: <b>{Math.round(used/1048576)} MB</b></>}</p>
    <div className="actions">
      <label>Sınır <select aria-label="Önbellek sınırı" value={limit} onChange={e=>{
        const value=Number(e.target.value);
        setLimit(value);
        void setCacheLimit(value).then(refresh);
      }}>{cacheLimits.map(n=><option key={n} value={n}>{n<1000?n+' MB':n/1000+' GB'}</option>)}</select></label>
      <button type="button" onClick={async()=>{
        if(!await askConfirm('İndirilen kütüphane modelleri bu cihazdan silinsin mi? Sahneniz değişmez, modeller gerektiğinde yeniden indirilir.','Temizle'))return;
        await clearCache();
        refresh();
      }}>Önbelleği temizle</button>
    </div>
  </details>;
}

export function LibraryPanel({active,full,busy,embed,setEmbed,add,showAbout}:{
  active:boolean;full:boolean;busy:ReadonlySet<string>;embed:boolean;setEmbed:(embed:boolean)=>void;
  add:(model:LibraryRef)=>void;showAbout:()=>void;
}){
  const [items,setItems]=useState<LibraryItem[]>(),[error,setError]=useState(''),[attempt,setAttempt]=useState(0);
  const [filter,setFilter]=useState({query:'',source:'',category:'',branded:false});
  useEffect(()=>{
    let live=true;
    setError('');
    loadCatalog().then(list=>{if(live)setItems(list);},cause=>{if(live)setError(errorText(cause,'Model listesi yüklenemedi.'));});
    return ()=>{live=false;};
  },[attempt]);
  const applied=useDeferredValue(filter);
  const matches=useMemo(()=>searchCatalog(items??[],applied),[items,applied]);
  const categories=useMemo(()=>[...new Set((items??[]).filter(item=>(!filter.source||item.source===filter.source)&&(filter.branded||!isBranded(item)))
    .map(item=>item.category))].sort((a,b)=>a.localeCompare(b,'tr')),[items,filter.source,filter.branded]);
  const list=useRef<HTMLDivElement>(null),[view,setView]=useState({top:0,height:360});
  useEffect(()=>{
    const box=list.current;
    if(!box)return;
    const observer=new ResizeObserver(()=>setView(v=>({...v,height:box.clientHeight})));
    observer.observe(box);
    return ()=>observer.disconnect();
  },[]);
  useEffect(()=>{list.current?.scrollTo(0,0);setView(v=>({...v,top:0}));},[applied]);
  const first=Math.max(0,Math.floor(view.top/rowHeight)-3),last=Math.min(matches.length,Math.ceil((view.top+view.height)/rowHeight)+3);
  const change=(fields:Partial<typeof filter>)=>setFilter(current=>({...current,...fields}));
  return <div className="library">
    <div className="library-filters">
      <input type="search" aria-label="Kütüphanede ara" placeholder="Ara…" value={filter.query} onChange={e=>change({query:e.target.value})}/>
      <select aria-label="Kütüphane kaynağı" value={filter.source} onChange={e=>change({source:e.target.value,category:''})}>
        <option value="">Tüm kaynaklar</option>
        {(Object.keys(sources) as Source[]).map(key=><option key={key} value={key}>{sources[key].label+' · '+sources[key].author}</option>)}
      </select>
      <select aria-label="Kütüphane kategorisi" value={categories.includes(filter.category)?filter.category:''} onChange={e=>change({category:e.target.value})}>
        <option value="">Tüm kategoriler</option>
        {categories.map(name=><option key={name}>{name}</option>)}
      </select>
      <label className="import-option" title="Taranmış ürünlerin ambalajında gerçek markalar görünür. Marka hakları sahiplerine aittir.">
        <input type="checkbox" checked={filter.branded} onChange={e=>change({branded:e.target.checked})}/>Markalı ürünleri göster
      </label>
    </div>
    <p className="library-count" role="status">{items?matches.length.toLocaleString('tr-TR')+' model':error?'':'Model listesi yükleniyor…'}</p>
    {error&&<p className="message" role="alert">{error} <button type="button" className="message-action" onClick={()=>setAttempt(n=>n+1)}>Yeniden dene</button></p>}
    <div className="library-list" ref={list} role="group" aria-label="Kütüphane modelleri"
      onScroll={e=>setView({top:e.currentTarget.scrollTop,height:e.currentTarget.clientHeight})}>
      {items&&!matches.length&&<p>{filter.source==='scanned'&&!filter.branded?'Eşleşme yok. Taranmış ürünlerin çoğu markalıdır ve gizlidir.':'Eşleşme yok.'}</p>}
      <div style={{height:matches.length*rowHeight,position:'relative'}}>
        {matches.slice(first,last).map((item,i)=>{
          const key=cacheKey(item),loading=busy.has(key);
          return <button key={key} type="button" className="library-item" disabled={full||loading} aria-label={item.title+' ekle'} aria-busy={loading||undefined}
            title={item.title+' · '+item.triangles.toLocaleString('tr-TR')+' üçgen · Tıklayın veya sahneye sürükleyin'}
            style={{top:(first+i)*rowHeight,height:rowHeight}} draggable={!full&&!loading} onClick={()=>add(item)}
            onDragStart={e=>{
              e.dataTransfer.setData(libraryDragType,JSON.stringify(item));
              e.dataTransfer.effectAllowed='copy';
            }}>
            <Thumb item={item}/>
            <span className="library-text"><span className="library-title">{item.title}</span>
              <small>{[item.category,item.brand??sources[item.source].author].join(' · ')}</small></span>
            {loading&&<span className="icon-spinner" aria-hidden="true"/>}
          </button>;
        })}
      </div>
    </div>
    <label className="import-option" title="Kapalıyken proje dosyası küçük kalır ve modeller açılırken internetten veya önbellekten gelir. Açıkken dosya büyür ama her yerde internetsiz açılır.">
      <input type="checkbox" checked={embed} onChange={e=>setEmbed(e.target.checked)}/>Modelleri projeye göm
    </label>
    <CacheSettings active={active}/>
    <p className="library-credit">Modeller: {Object.values(sources).map(s=>s.author+' ('+s.dataset+')').join(', ')} · <a href={license.url} target="_blank" rel="noreferrer">{license.name}</a> · {reencoded}. <button type="button" className="message-action" onClick={showAbout}>Kaynaklar</button></p>
  </div>;
}
