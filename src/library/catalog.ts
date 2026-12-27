import {searchText} from '../ui/PanelSearch';
import catalogUrl from './catalog.json?url';
import type {LibraryRef,Source} from './sources';

export interface LibraryItem extends LibraryRef{category:string;brand?:string;triangles:number}
// Each row holds id, name, category index, brand index or -1, triangles, an optional lod
// and an optional revision. Without its own revision a model uses that of the source.
export interface CatalogFile{
  categories:string[];brands:string[];
  sources:Record<Source,{revision?:string;items:[string,string,number,number,number,number?,string?][]}>;
}

export function readCatalog({categories,brands,sources}:CatalogFile):LibraryItem[]{
  return (Object.keys(sources) as Source[]).flatMap(source=>sources[source].items.map(([id,title,category,brand,triangles,lod,revision=sources[source].revision??''])=>
    ({source,id,revision,title,category:categories[category],...(brand>=0&&{brand:brands[brand]}),triangles,...(lod&&{lod})})));
}

let loading:Promise<LibraryItem[]>|undefined;
export function loadCatalog(){
  loading??=fetch(catalogUrl).then(r=>{
    if(!r.ok)throw Error('Model listesi yüklenemedi.');
    return r.json();
  }).then(readCatalog);
  loading.catch(()=>{loading=undefined;});
  return loading;
}

export interface LibraryFilter{query:string;source:string;category:string;branded:boolean}
// Scans show the packaging of real brands. They stay out of the list until the user asks for them.
export const isBranded=(item:LibraryItem)=>item.source==='scanned'&&!!item.brand;

const texts=new WeakMap<LibraryItem,string>();
export function searchCatalog(items:LibraryItem[],{query,source,category,branded}:LibraryFilter){
  const words=searchText(query).split(/\s+/).filter(Boolean);
  return items.filter(item=>{
    if(!branded&&isBranded(item)||source&&item.source!==source||category&&item.category!==category)return false;
    if(!words.length)return true;
    let text=texts.get(item);
    if(text===undefined)texts.set(item,text=searchText([item.title,item.category,item.brand,item.id].join(' ')));
    return words.every(word=>text.includes(word));
  });
}
