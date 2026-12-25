import {pack,unpack} from './modelAsset';
export type FaceImage={name:string;w:number;h:number;rgba:string};
const decoded=new WeakMap<FaceImage,Uint8Array>();
export function pixels(image:FaceImage){
  let bytes=decoded.get(image);
  if(!bytes){
    if(!image||typeof image.name!=='string'||typeof image.rgba!=='string'||
      ![image.w,image.h].every(n=>Number.isInteger(n)&&n>=1&&n<=1024)||
      image.rgba.length!==4*Math.ceil(image.w*image.h*4/3))throw Error('Geçersiz kaplama görseli.');
    bytes=unpack(image.rgba);
    if(bytes.length!==image.w*image.h*4)throw Error('Geçersiz kaplama verisi.');
    decoded.set(image,bytes);
  }
  return bytes;
}

export async function readFaceImage(file:File):Promise<FaceImage>{
  if(!/^image\/(png|jpeg|webp)$/i.test(file.type))throw Error('PNG, JPEG veya WebP seçin.');
  const bitmap=await createImageBitmap(file);
  try{
    const ratio=Math.min(1,1024/Math.max(bitmap.width,bitmap.height));
    const canvas=document.createElement('canvas');
    const w=canvas.width=Math.max(1,Math.round(bitmap.width*ratio));
    const h=canvas.height=Math.max(1,Math.round(bitmap.height*ratio));
    const ctx=canvas.getContext('2d')!;
    ctx.imageSmoothingQuality='high';
    ctx.translate(0,h);ctx.scale(1,-1);
    ctx.drawImage(bitmap,0,0,w,h);
    return {name:file.name,w,h,rgba:pack(new Uint8Array(ctx.getImageData(0,0,w,h).data.buffer))};
  }finally{bitmap.close();}
}
export const facePatterns={
  smooth:'Düz',wood:'Ahşap',widePlank:'Geniş tahta',herringbone:'Balıksırtı',fabric:'Kumaş',
  leather:'Deri',metal:'Fırçalanmış metal',marble:'Mermer',stone:'Taş',tile:'Karo',
  brick:'Tuğla',concrete:'Beton',plaster:'Sıva'
};
export type FacePattern=keyof typeof facePatterns|'image';
export type FaceCovering={pattern:FacePattern;repeat?:boolean;image?:number;width:number;height:number;angle:number;x:number;y:number};
export const defaultPlacement={width:100,height:100,angle:0,x:0,y:0};
export function validFaceCovering(c:FaceCovering,images?:FaceImage[]){
  return !!c&&(c.repeat===undefined||typeof c.repeat==='boolean')&&typeof c.pattern==='string'&&(c.pattern==='image'?
    Number.isInteger(c.image)&&!!images?.[c.image!]:Object.hasOwn(facePatterns,c.pattern))&&
    [c.width,c.height].every(n=>Number.isFinite(n)&&n>=.1&&n<=10000)&&
    [c.x,c.y].every(n=>Number.isFinite(n)&&Math.abs(n)<=10000)&&Number.isFinite(c.angle)&&Math.abs(c.angle)<=360;
}

// Topology edits can reorder polygons. Preserve the original face's settings on its descendants.
export function remapFaces<T>(values:Record<number,T>|undefined,ids:(number|undefined)[]){
  if(!values)return;
  const result:Record<number,T>={};
  ids.forEach((id,i)=>{if(id!==undefined&&values[id]!==undefined)result[i]=values[id];});
  return Object.keys(result).length?result:undefined;
}
