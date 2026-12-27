import {gltfUrl} from './polyhaven';

// The public model sets. Addresses are built when needed, so the catalog only stores identifiers.
const ccBy={name:'CC BY 4.0',url:'https://creativecommons.org/licenses/by/4.0/'};
const cc0={name:'CC0 1.0',url:'https://creativecommons.org/publicdomain/zero/1.0/'};
export const sources={
  abo:{repo:'abo-glb',label:'Ev ve mobilya',author:'Amazon',dataset:'Amazon Berkeley Objects',url:'https://amazon-berkeley-objects.s3.amazonaws.com/index.html',license:ccBy},
  scanned:{repo:'scanned-objects-glb',label:'Taranmış ürünler',author:'Google Research',dataset:'Scanned Objects',
    url:'https://research.google/blog/scanned-objects-by-google-research-a-dataset-of-3d-scanned-common-household-items/',license:ccBy},
  simready:{repo:'simready-glb',label:'İş yeri ve endüstri',author:'NVIDIA',dataset:'SimReady',url:'https://huggingface.co/datasets/nvidia/simready-assets',license:ccBy},
  polyhaven:{label:'Mobilya, bitki ve dekor',author:'Poly Haven',dataset:'Models',url:'https://polyhaven.com/models',license:cc0},
} as const;
export type Source=keyof typeof sources;

// The revision is a commit, so a saved project always loads the same file.
// Poly Haven only offers the current files. There the revision is their hash when the catalog was made.
// A lod is one of the lighter copies that the Amazon set provides.
export interface LibraryRef{source:Source;id:string;revision:string;lod?:number;title:string}

export function readRef(value:unknown):LibraryRef{
  const v=value as Partial<LibraryRef>|null;
  if(!v||typeof v!=='object'||typeof v.source!=='string'||!Object.hasOwn(sources,v.source)||
    typeof v.id!=='string'||!/^[^\s/\\?#%]{1,200}$/.test(v.id)||/^\.+$/.test(v.id)||
    typeof v.revision!=='string'||!/^[0-9a-f]{40}$/.test(v.revision)||
    v.lod!==undefined&&(v.source!=='abo'||![1,2,3].includes(v.lod)))throw Error('Geçersiz kütüphane modeli.');
  return {source:v.source,id:v.id,revision:v.revision,...(v.lod&&{lod:v.lod}),title:typeof v.title==='string'?v.title.slice(0,200):v.id};
}

type HubSource=Exclude<Source,'polyhaven'>;
const base=({source,revision}:LibraryRef)=>'https://huggingface.co/datasets/codepawl/'+sources[source as HubSource].repo+'/resolve/'+revision+'/';
export function modelUrl(ref:LibraryRef){
  if(ref.source==='polyhaven')return gltfUrl(ref);
  const id=encodeURIComponent(ref.id);
  return base(ref)+(ref.lod?`lods/${id}/${id}_lod${ref.lod}.glb`:ref.source==='simready'?`glb/${id}.glb`:`objects/${id}/${id}.glb`);
}
// The picture also fills the large preview.
export const thumbUrl=(ref:LibraryRef)=>ref.source==='polyhaven'?
  `https://cdn.polyhaven.com/asset_img/thumbs/${encodeURIComponent(ref.id)}.png?width=384&height=384&format=webp`:base(ref)+`thumbs/${encodeURIComponent(ref.id)}.webp`;
// Requests end at temporary addresses, so files are stored under this name instead. The host does not exist.
export const cacheKey=({source,id,revision,lod}:LibraryRef)=>
  `https://library.frexi.invalid/${source}/${encodeURIComponent(id)}/${revision}${lod?'/lod'+lod:''}`;
