// Sites where users download models themselves. Frexi only links to them.
export const modelSites=[
  {name:'Sketchfab',url:'https://sketchfab.com/search?features=downloadable&type=models',about:'Her türden çok sayıda model',
    license:'Modele göre değişir (çoğu CC BY)',account:true,format:'GLB seçin'},
  {name:'Poly Pizza',url:'https://poly.pizza/',about:'Sade, az üçgenli modeller',license:'CC0 veya CC BY 3.0',account:false,format:'GLB seçin'},
  {name:'Kenney',url:'https://kenney.nl/assets/furniture-kit',about:'140 parçalık mobilya paketi',license:'CC0',account:false,format:'ZIP olarak iner, modeli Frexi içinde seçersiniz'},
  {name:'Poly Haven',url:'https://polyhaven.com/models',about:'Gerçekçi mobilya ve dekor. Çoğu Model Kütüphanesi\'nde de var',license:'CC0',account:false,format:'Blend yerine glTF seçin'},
] as const;

// The page a model was downloaded from. Its licence is stated there.
export interface ModelOrigin{url:string;title:string}

const host=(url:string)=>new URL(url).hostname.replace(/^www\./,'');
export const knownSite=(url:string)=>modelSites.find(site=>host(site.url)===host(url));
export const siteName=(url:string)=>knownSite(url)?.name??host(url);

// Query and hash can hold search terms or access keys, so only the page itself is kept.
export function pageAddress(text:string):string{
  let url:URL;
  try{url=new URL(text.trim());}catch{throw Error('Sayfa adresi https:// ile başlamalı.');}
  if(url.protocol!=='https:'||url.href.length>1000)throw Error('Sayfa adresi https:// ile başlamalı.');
  return url.origin+url.pathname;
}
export function readOrigin(value:unknown):ModelOrigin{
  const v=value as Partial<ModelOrigin>|null;
  if(!v||typeof v!=='object'||typeof v.url!=='string')throw Error('Geçersiz model kaynağı.');
  return {url:pageAddress(v.url),title:typeof v.title==='string'?v.title.slice(0,200):siteName(v.url)};
}
export const mergeOrigins=(...lists:(ModelOrigin[]|undefined)[])=>
  [...new Map(lists.flatMap(list=>list??[]).map(origin=>[origin.url+'\n'+origin.title,origin])).values()];
