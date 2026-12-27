import {modelSites} from './modelSites';

// Sites that the user adds. They stay on this device and are never part of a project file.
export interface UserSite{name:string;url:string}
const key='frexi-model-sites',maxSites=50;

export function siteAddress(text:string):string{
  const typed=text.trim(),wrong=()=>Error('Geçerli bir https:// adresi girin.');
  let url:URL;
  try{url=new URL(/^[a-z][a-z\d+.-]*:\/\//i.test(typed)?typed:'https://'+typed);}catch{throw wrong();}
  if(url.protocol!=='https:'||url.port||!url.hostname.includes('.')||url.href.length>1000)throw wrong();
  url.username=url.password='';
  return url.href;
}
export function userSites():UserSite[]{
  try{
    const saved=JSON.parse(localStorage.getItem(key)??'[]') as unknown;
    if(!Array.isArray(saved))return [];
    return saved.slice(0,maxSites).flatMap(site=>{
      const {name,url}=(site??{}) as Partial<UserSite>;
      try{return typeof name==='string'&&typeof url==='string'?[{name:name.slice(0,60),url:siteAddress(url)}]:[];}catch{return [];}
    });
  }catch{return [];}
}
// Adds a site, or replaces the one with the address "previous".
export function withSite(sites:UserSite[],name:string,address:string,previous?:string):UserSite[]{
  const url=siteAddress(address),site={name:name.trim().slice(0,60)||new URL(url).hostname.replace(/^www\./,''),url};
  if([...modelSites,...sites.filter(s=>s.url!==previous)].some(s=>s.url===url))throw Error('Bu site listede var.');
  if(previous!==undefined)return sites.map(s=>s.url===previous?site:s);
  if(sites.length>=maxSites)throw Error('En fazla '+maxSites+' site ekleyebilirsiniz.');
  return [...sites,site];
}
export function saveSites(sites:UserSite[]){
  try{localStorage.setItem(key,JSON.stringify(sites));}catch{throw Error('Site kaydedilemedi. Tarayıcının depolama alanı dolu veya kapalı.');}
}
