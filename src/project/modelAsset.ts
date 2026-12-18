// Packed triangle lists keep project JSON compact and preserve Float32 values.
export type ModelPart={name:string;data:string;color:string;roughness:number;metalness:number;opacity:number;image?:{w:number;h:number;rgba:string}};
export type ModelAsset={parts:ModelPart[]};
export function pack(bytes:Uint8Array){
  let binary='';
  for(let i=0;i<bytes.length;i+=16384)binary+=String.fromCharCode(...bytes.subarray(i,i+16384));
  return btoa(binary);
}
export function unpack(value:string){
  const raw=atob(value),bytes=new Uint8Array(raw.length);
  for(let i=0;i<raw.length;i++)bytes[i]=raw.charCodeAt(i);
  return bytes;
}
const decoded=new WeakMap<ModelPart,Float32Array>();
export function vertices(part:ModelPart){
  let v=decoded.get(part);
  if(!v){
    v=new Float32Array(unpack(part.data).buffer);
    if(!v.length||v.length%24||!v.every(n=>Number.isFinite(n)&&Math.abs(n)<1e7))throw Error('Geçersiz model geometrisi.');
    decoded.set(part,v);
  }
  return v;
}
const checked=new WeakSet<ModelPart>();
export function validateAsset(asset:ModelAsset){
  if(!asset||!Array.isArray(asset.parts)||!asset.parts.length||asset.parts.length>500)throw Error('Model 1 ile 500 arasında parça içermeli.');
  let bytes=0;
  for(const p of asset.parts){
    if(!p||typeof p.name!=='string'||typeof p.data!=='string'||!/^#[0-9a-f]{6}$/i.test(p.color)||
      ![p.roughness,p.metalness,p.opacity].every(n=>Number.isFinite(n)&&n>=0&&n<=1))throw Error('Geçersiz model malzemesi.');
    bytes+=p.data.length;
    if(p.image){
      if(typeof p.image.rgba!=='string')throw Error('Geçersiz model dokusu.');
      bytes+=p.image.rgba.length;
    }
    if(bytes>96*1024*1024)throw Error('Model verisi 96 MB sınırını aşıyor.');
    if(checked.has(p))continue;
    vertices(p);
    if(p.image){
      const {w,h,rgba}=p.image;
      if(![w,h].every(n=>Number.isInteger(n)&&n>0&&n<=8192)||typeof rgba!=='string'||unpack(rgba).length!==w*h*4)throw Error('Geçersiz model dokusu.');
    }
    checked.add(p);
  }
}
