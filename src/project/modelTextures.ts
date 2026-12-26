import {pack,unpack,type ModelAsset,type ModelImage,type ModelPart} from './modelAsset';

export const maxTextureSide=2048;
// 64 million pixels take 256 MB as RGBA. Models above this get proportionally smaller textures.
const pixelBudget=64*1024*1024;
export type Source=HTMLImageElement|ImageBitmap|HTMLCanvasElement;

export function textureSide(sizes:{width:number;height:number}[]){
  let side=maxTextureSide;
  const total=()=>sizes.reduce((sum,{width:w,height:h})=>{
    const k=Math.min(1,side/Math.max(w,h));
    return sum+w*k*h*k;
  },0);
  while(side>256&&total()>pixelBudget)side/=2;
  return side;
}

export async function encodeImage(source:Source,side:number):Promise<ModelImage>{
  const k=Math.min(1,side/Math.max(source.width,source.height));
  const canvas=document.createElement('canvas');
  const w=canvas.width=Math.max(1,Math.round(source.width*k));
  const h=canvas.height=Math.max(1,Math.round(source.height*k));
  try{
    const ctx=canvas.getContext('2d')!;
    ctx.imageSmoothingQuality='high';
    ctx.drawImage(source,0,0,w,h);
    // Small images are often colour palettes, which lossy compression would bleed together.
    const type=w*h<=256*256?'image/png':'image/webp';
    const blob=await new Promise<Blob|null>(done=>canvas.toBlob(done,type,.92));
    if(!blob)throw Error('Model dokusu sıkıştırılamadı.');
    return {w,h,src:'data:'+blob.type+';base64,'+pack(new Uint8Array(await blob.arrayBuffer()))};
  }finally{canvas.width=canvas.height=0;}
}

const decoded=new WeakMap<ModelImage,Uint8Array>();
// Geometry is built synchronously, so every asset must pass through here before it reaches a scene.
export async function decodeTextures(assets:(ModelAsset|undefined)[]){
  const images=new Set(assets.flatMap(asset=>asset?.parts.flatMap(part=>part.image??[])??[]));
  for(const image of images){
    if(!('src' in image)||decoded.has(image))continue;
    const [head,data]=image.src.split(',');
    let bitmap:ImageBitmap;
    try{
      bitmap=await createImageBitmap(new Blob([unpack(data)],{type:head.slice(5,-7)}),
        {premultiplyAlpha:'none',colorSpaceConversion:'none'});
    }catch{throw Error('Model dokusu okunamadı.');}
    const canvas=document.createElement('canvas');
    try{
      if(bitmap.width!==image.w||bitmap.height!==image.h)throw Error('Geçersiz model dokusu.');
      canvas.width=image.w;canvas.height=image.h;
      const ctx=canvas.getContext('2d',{willReadFrequently:true})!;
      ctx.drawImage(bitmap,0,0);
      decoded.set(image,new Uint8Array(ctx.getImageData(0,0,image.w,image.h).data.buffer));
    }finally{bitmap.close();canvas.width=canvas.height=0;}
  }
}
export function texturePixels(image:ModelImage){
  let bytes=decoded.get(image);
  if(!bytes&&'rgba' in image){
    bytes=unpack(image.rgba);
    decoded.set(image,bytes);
  }
  return bytes;
}

// Project files list each texture once. Parts refer to it by index.
export function textureTable(){
  const textures:ModelImage[]=[],known=new Map<string,number>();
  return {textures,index(image:ModelImage){
    const data='src' in image?image.src:image.rgba;
    let i=known.get(data);
    if(i===undefined||textures[i].w!==image.w){
      i=textures.push(image)-1;
      known.set(data,i);
    }
    return i;
  }};
}
export const isTexture=(value:unknown):value is ModelImage=>
  typeof value==='object'&&value!==null&&('rgba' in value||'src' in value);

export function linkTextures(row:Record<string,unknown>,textures:unknown):Record<string,unknown>{
  const link=(part:ModelPart|undefined)=>{
    if(typeof part?.image!=='number')return part;
    const image:unknown=Array.isArray(textures)?textures[part.image]:undefined;
    if(!isTexture(image))throw Error('Geçersiz model dokusu.');
    return {...part,image};
  };
  const asset=row.asset as ModelAsset|undefined;
  const components=row.components as Record<string,{source?:ModelPart}>|undefined;
  return {...row,
    ...(Array.isArray(asset?.parts)?{asset:{...asset,parts:asset.parts.map(link)}}:{}),
    ...(components&&typeof components==='object'&&!Array.isArray(components)?{components:Object.fromEntries(
      Object.entries(components).map(([id,c])=>[id,c?.source?{...c,source:link(c.source)}:c]))}:{})};
}
