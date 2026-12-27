import {createPortal} from 'react-dom';
import {useDeferredValue,useEffect,useMemo,useRef,useState,type ButtonHTMLAttributes,type DragEvent} from 'react';
import {isBranded,loadCatalog,searchCatalog,type LibraryItem} from '../library/catalog';
import {reencoded} from '../library/credits';
import {cacheKey,sources,type LibraryRef,type Source} from '../library/sources';
import {cacheLimit,cacheLimits,cacheUsage,clearCache,fetchThumb,setCacheLimit} from '../library/store';
import {Icon} from './IconButton';
import {libraryDragType} from './libraryDrag';
import {askConfirm,errorText} from './messages';

const rowHeight=60;
type Place={left:number;top:number;width:number};
// Next to the panel when there is room, otherwise above or below the row.
function previewPlace(thumb:HTMLElement):Place{
  const row=thumb.getBoundingClientRect(),panel=thumb.closest('.scene-popup')!.getBoundingClientRect();
  const width=Math.min(340,innerWidth-16,innerHeight-80),height=width+64;
  const clamp=(value:number,size:number,room:number)=>Math.max(8,Math.min(value,room-size-8));
  if(panel.right+8+width+8<=innerWidth)return {left:panel.right+8,top:clamp(row.top+row.height/2-height/2,height,innerHeight),width};
  return {left:clamp((innerWidth-width)/2,width,innerWidth),width,
    top:clamp(row.bottom+8+height<=innerHeight?row.bottom+8:row.top-height-8,height,innerHeight)};
}

function Thumb({item,drag}:{item:LibraryItem;drag:Pick<ButtonHTMLAttributes<HTMLButtonElement>,'draggable'|'onDragStart'>}){
  const [url,setUrl]=useState<string>(),[place,setPlace]=useState<Place>();
  const button=useRef<HTMLButtonElement>(null),open=!!place;
  const show=()=>setPlace(previewPlace(button.current!)),hide=()=>setPlace(undefined);
  useEffect(()=>{
    if(!open)return;
    const outside=(e:PointerEvent)=>{if(!button.current?.contains(e.target as Node))hide();};
    document.addEventListener('pointerdown',outside);
    window.addEventListener('scroll',hide,true);
    window.addEventListener('resize',hide);
    return ()=>{
      document.removeEventListener('pointerdown',outside);
      window.removeEventListener('scroll',hide,true);
      window.removeEventListener('resize',hide);
    };
  },[open]);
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
  return <button type="button" className="library-thumb" ref={button} aria-label={item.title+' · Büyük resim'} aria-expanded={open}
    onPointerEnter={e=>{if(e.pointerType==='mouse'&&!e.buttons)show();}} onPointerLeave={e=>{if(e.pointerType==='mouse')hide();}}
    // The mouse already opened the picture by hovering. Touch and keyboard open and close it.
    onClick={e=>{if(open&&(e.nativeEvent as PointerEvent).pointerType!=='mouse')hide();else show();}}
    onKeyDown={e=>{if(e.key==='Escape'&&open){e.preventDefault();hide();}}} onBlur={hide}
    draggable={drag.draggable} onDragStart={e=>{hide();drag.onDragStart?.(e);}}>
    {url?<img src={url} alt="" draggable={false}/>:<Icon name="cube"/>}
    {place&&url&&createPortal(<span className="library-preview" style={place}>
      <img src={url} alt={item.title}/><span>{item.title}</span>
    </span>,document.fullscreenElement??document.body)}
  </button>;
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
          const drag={draggable:!full&&!loading,onDragStart:(e:DragEvent)=>{
            e.dataTransfer.setData(libraryDragType,JSON.stringify(item));
            e.dataTransfer.effectAllowed='copy';
          }};
          return <div key={key} className="library-row" style={{top:(first+i)*rowHeight,height:rowHeight}}>
            <Thumb item={item} drag={drag}/>
            <button type="button" className="library-item" disabled={full||loading} aria-label={item.title+' ekle'} aria-busy={loading||undefined}
              title={item.title+' · '+item.triangles.toLocaleString('tr-TR')+' üçgen · Tıklayın veya sahneye sürükleyin'}
              onClick={()=>add(item)} {...drag}>
              <span className="library-text"><span className="library-title">{item.title}</span>
                <small>{[item.category,item.brand??sources[item.source].author].join(' · ')}</small></span>
              {loading&&<span className="icon-spinner" aria-hidden="true"/>}
            </button>
          </div>;
        })}
      </div>
    </div>
    <label className="import-option" title="Kapalıyken proje dosyası küçük kalır ve modeller açılırken internetten veya önbellekten gelir. Açıkken dosya büyür ama her yerde internetsiz açılır.">
      <input type="checkbox" checked={embed} onChange={e=>setEmbed(e.target.checked)}/>Modelleri projeye göm
    </label>
    <CacheSettings active={active}/>
    <p className="library-credit">Modeller: {[sources.abo,sources.scanned,sources.simready].map(s=>s.author).join(', ')} · <a href={sources.abo.license.url} target="_blank" rel="noreferrer">{sources.abo.license.name}</a> · {reencoded}. <a href={sources.polyhaven.url} target="_blank" rel="noreferrer">Powered by Poly Haven</a> · <a href={sources.polyhaven.license.url} target="_blank" rel="noreferrer">{sources.polyhaven.license.name}</a>. <button type="button" className="message-action" onClick={showAbout}>Kaynaklar</button></p>
  </div>;
}
