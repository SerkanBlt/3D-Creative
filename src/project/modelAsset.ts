// Packed vertices keep project JSON compact and preserve Float32 values. With an index, triangles share
// vertices. It holds 16-bit values up to 65536 vertices and 32-bit values beyond. Earlier projects have none.
// Optional vertex colours are sRGB bytes that multiply the part colour.
// A cutout part shows only the texture pixels that are more than half opaque, such as leaves.
// New textures are PNG or WebP data URLs. Raw RGBA remains readable for earlier projects.
export type ModelImage={w:number;h:number}&({src:string}|{rgba:string});
export type ModelPart={name:string;data:string;index?:string;colors?:string;color:string;roughness:number;metalness:number;opacity:number;image?:ModelImage;cutout?:boolean};
export type ModelAsset={parts:ModelPart[]};
export const maxParts=500;
const maxMegabytes=192;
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
type Geometry={vertices:Float32Array;index?:Uint16Array|Uint32Array;colors?:Uint8Array};
const decoded=new WeakMap<ModelPart,Geometry>();
export function partGeometry(part:ModelPart):Geometry{
  let entry=decoded.get(part);
  if(!entry){
    const v=new Float32Array(unpack(part.data).buffer);
    if(!v.length||v.length%(part.index===undefined?24:8)||!v.every(n=>Number.isFinite(n)&&Math.abs(n)<1e7))throw Error('Geçersiz model geometrisi.');
    entry={vertices:v};
    if(part.index!==undefined){
      const {buffer}=unpack(part.index),count=v.length/8;
      const index=count<=65536?new Uint16Array(buffer):new Uint32Array(buffer);
      if(!index.length||index.length%3||!index.every(i=>i<count))throw Error('Geçersiz model geometrisi.');
      entry.index=index;
    }
    if(part.colors!==undefined){
      entry.colors=unpack(part.colors);
      if(entry.colors.length!==v.length/8*3)throw Error('Geçersiz model rengi.');
    }
    decoded.set(part,entry);
  }
  return entry;
}
const checked=new WeakSet<ModelPart>();
export function validateAsset(asset:ModelAsset){
  if(!asset||!Array.isArray(asset.parts)||!asset.parts.length||asset.parts.length>maxParts)throw Error('Model 1 ile 500 arasında parça içermeli.');
  let bytes=0;
  const images=new Set<ModelImage>();
  for(const p of asset.parts){
    if(!p||typeof p.name!=='string'||typeof p.data!=='string'||[p.index,p.colors].some(v=>v!==undefined&&typeof v!=='string')||!/^#[0-9a-f]{6}$/i.test(p.color)||
      ![p.roughness,p.metalness,p.opacity].every(n=>Number.isFinite(n)&&n>=0&&n<=1)||p.cutout!==undefined&&typeof p.cutout!=='boolean')throw Error('Geçersiz model malzemesi.');
    bytes+=p.data.length+(p.index?.length??0)+(p.colors?.length??0);
    if(p.image!==undefined&&!images.has(p.image)){
      const data=p.image&&('src' in Object(p.image)?(p.image as {src:string}).src:(p.image as {rgba:string}).rgba);
      if(typeof data!=='string')throw Error('Geçersiz model dokusu.');
      bytes+=data.length;
      images.add(p.image);
    }
    if(bytes>maxMegabytes*1024*1024)throw Error('Model verisi '+maxMegabytes+' MB sınırını aşıyor.');
    if(checked.has(p))continue;
    partGeometry(p);
    if(p.image){
      const {w,h}=p.image,limit='src' in p.image?2048:8192;
      if(![w,h].every(n=>Number.isInteger(n)&&n>0&&n<=limit)||
        ('src' in p.image?!/^data:image\/(png|webp);base64,/.test(p.image.src):unpack(p.image.rgba).length!==w*h*4))throw Error('Geçersiz model dokusu.');
    }
    checked.add(p);
  }
}
