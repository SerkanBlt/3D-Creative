import {pixels,type FaceImage,validFaceCovering,type FaceCovering} from './faceCoverings';
import {isFurnitureModel} from './furnitureCatalog';
import {describeFurniture} from '../scene/furnitureModels';
import type {Furniture} from './schema';
import {validateAsset,type ModelPart} from './modelAsset';
import {minSize} from './precision';

export const choices={original:'Özgün',box:'Düz kenarlı',rounded:'Yuvarlatılmış',cylinder:'Silindirik',custom:'Model parçası'};
export type Kind=keyof typeof choices;
export type Component={kind:Kind;faceImages?:FaceImage[];faceCoverings?:Record<number,FaceCovering>;faceColors?:Record<number,string>;beforeBevel?:Pick<Component,'faceImages'|'faceCoverings'|'faceColors'|'mesh'|'scale'|'offset'|'rotation'|'edge'>;mesh?:ModelPart & {counts:number[];dims:number[]};edge?:number;source?:ModelPart;scale?:number[];offset?:number[];rotation?:number[];color?:string;roughness?:number;metalness?:number;opacity?:number};
export const dimensions={w:'Genişlik',d:'Derinlik',h:'Yükseklik'};
export type Rule={type:'range';axis:keyof typeof dimensions;min:number;max:number}|
  {type:'exclude';a:number;first:Kind;b:number;second:Kind};

const names=new WeakMap<Furniture,string[]>();
export function slots(item:Furniture){
  let labels=names.get(item);
  if(!labels){
    labels=item.asset?item.asset.parts.map((p,i)=>(i+1)+' · '+p.name):
      isFurnitureModel(item.model)?describeFurniture(item,item.model):['Gövde'];
    if(item.studioParts){
      const original=labels;
      labels=item.studioParts.map(({base,group},i)=>
        (group?'G'+group+' · ':'')+(i+1)+' · '+(typeof base==='number'?original[base]:base==='box'?'Kutu':'Silindir'));
    }
    names.set(item,labels);
  }
  return labels;
}
export function configurationError(item:Furniture):string|undefined{
  if(item.studioParts!==undefined){
    const list=item.studioParts;
    const count=slots({...item,studioParts:undefined}).length;
    if(!Array.isArray(list)||!list.length||list.length>500||list.some(p=>!p||
      (p.base!=='box'&&p.base!=='cylinder'&&(!Number.isInteger(p.base)||p.base<0||p.base>=count))||
      (p.group!==undefined&&(!Number.isSafeInteger(p.group)||p.group<1))))return 'Parça listesi geçersiz. 1–500 parça kullanılabilir.';
  }
  if(item.components===undefined && item.rules===undefined)return;
  const parts=item.components??{},rules=item.rules??[];
  if(!Array.isArray(rules)||rules.length>100||typeof parts!=='object'||Array.isArray(parts)||item.components===null||item.rules===null)
    return 'Geçersiz yapılandırma. En fazla 100 kural eklenebilir.';
  const labels=slots(item);
  const valid=(i:number)=>Number.isInteger(i)&&i>=0&&i<labels.length;
  for(const [id,part] of Object.entries(parts)){
    if(String(Number(id))!==id||!valid(+id))return 'Ürün türüyle eşleşmeyen parça var. Önce parçayı sıfırlayın.';
    if(!part||!Object.hasOwn(choices,part.kind)||typeof part.kind!=='string')return 'Geçersiz parça türü.';
    for(const key of ['scale','offset','rotation'] as const){
      const v=part[key];
      const max=key==='rotation'?360:key==='scale'?10000:20;
      if(v!==undefined&&(!Array.isArray(v)||v.length!==3||!v.every(n=>Number.isFinite(n)&&n>=(key==='scale'?.00001:-max)&&n<=max)))
        return 'Parça dönüşümü geçersiz.';
    }
    if(part.faceImages!==undefined){
      if(!Array.isArray(part.faceImages)||part.faceImages.length>16)return 'Bir parçada en fazla 16 kaplama görseli kullanılabilir.';
      try{for(const image of part.faceImages)pixels(image);}catch{return 'Geçersiz kaplama görseli.';}
    }
    if(part.faceCoverings!==undefined&&(!part.faceCoverings||typeof part.faceCoverings!=='object'||Array.isArray(part.faceCoverings)||
      Object.entries(part.faceCoverings).some(([i,c])=>!Number.isSafeInteger(+i)||+i<0||String(+i)!==i||!validFaceCovering(c,part.faceImages))))
      return 'Geçersiz yüz kaplaması.';
    if(part.faceColors!==undefined&&(!part.faceColors||typeof part.faceColors!=='object'||Array.isArray(part.faceColors)||
      Object.entries(part.faceColors).some(([i,c])=>!Number.isSafeInteger(+i)||+i<0||String(+i)!==i||typeof c!=='string'||!/^#[0-9a-f]{6}$/i.test(c))))
      return 'Geçersiz yüz rengi.';
    if(part.beforeBevel!==undefined){
      if(!part.mesh||!part.beforeBevel||typeof part.beforeBevel!=='object')return 'Geçersiz pah kaydı.';
      const {faceImages,faceCoverings,faceColors,mesh,scale,rotation,offset,edge}=part.beforeBevel;
      const issue=configurationError({...item,rules:undefined,components:{[+id]:{kind:'original' as const,faceImages,faceCoverings,faceColors,mesh,scale,rotation,offset,edge}}});
      if(issue)return issue;
    }
    if(part.mesh!==undefined){
      try{
        validateAsset({parts:[part.mesh]});
        const {counts,dims,data}=part.mesh;
        if(!Array.isArray(dims)||dims.length!==3||!dims.every(n=>Number.isFinite(n)&&n>=0&&n<1e6)||
          !Array.isArray(counts)||!counts.every(n=>Number.isSafeInteger(n)&&n>0)||counts.reduce((sum,n)=>sum+n,0)*128!==data.length)
          return 'Geçersiz yüz verisi.';
      }catch{return 'Geçersiz parça geometrisi.';}
    }
    if(part.edge!==undefined&&(!Number.isFinite(part.edge)||part.edge<0||part.edge>.5))return 'Geçersiz kenar yarıçapı.';
    if(part.color!==undefined&&(typeof part.color!=='string'||!/^#[0-9a-f]{6}$/i.test(part.color)))return 'Geçersiz parça rengi.';
    for(const v of [part.roughness,part.metalness,part.opacity])
      if(v!==undefined&&(!Number.isFinite(v)||v<0||v>1))return 'Geçersiz yüzey değeri.';
    if(part.kind==='custom'){
      if(!part.source)return 'Kaynak parça eksik.';
      try{validateAsset({parts:[part.source]});}catch{return 'Kaynak parça verisi geçersiz.';}
    }else if(part.source!==undefined)return 'Parça türü ve kaynak eşleşmiyor.';
  }
  for(const r of rules){
    if(r?.type==='range'){
      if(!Object.hasOwn(dimensions,r.axis)||typeof r.axis!=='string'||!Number.isFinite(r.min)||!Number.isFinite(r.max)||
        r.min<minSize||r.max>10||r.min>r.max)return 'Ölçü sınırları 0,001–10 m aralığında ve sıralı olmalı.';
      if(item[r.axis]<r.min||item[r.axis]>r.max)return dimensions[r.axis]+' '+r.min+'–'+r.max+' m aralığında olmalı.';
    }else if(r?.type==='exclude'){
      if(!valid(r.a)||!valid(r.b)||r.a===r.b||typeof r.first!=='string'||typeof r.second!=='string'||
        !Object.hasOwn(choices,r.first)||!Object.hasOwn(choices,r.second))return 'Kural için iki farklı ve geçerli parça seçin.';
      if((parts[r.a]?.kind??'original')===r.first&&(parts[r.b]?.kind??'original')===r.second)
        return labels[r.a]+' ('+choices[r.first]+') ve '+labels[r.b]+' ('+choices[r.second]+') birlikte kullanılamaz.';
    }else return 'Geçersiz yapılandırma kuralı.';
  }
}
