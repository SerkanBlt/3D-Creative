import {isFurnitureModel} from './furnitureCatalog';
import {describeFurniture} from '../scene/furnitureModels';
import type {Furniture} from './schema';
import {validateAsset,type ModelPart} from './modelAsset';

export const choices={original:'Özgün',box:'Düz kenarlı',rounded:'Yuvarlatılmış',cylinder:'Silindirik',custom:'Model parçası'};
export type Kind=keyof typeof choices;
export type Component={kind:Kind;source?:ModelPart};
export const dimensions={w:'Genişlik',d:'Derinlik',h:'Yükseklik'};
export type Rule={type:'range';axis:keyof typeof dimensions;min:number;max:number}|
  {type:'exclude';a:number;first:Kind;b:number;second:Kind};

const names=new WeakMap<Furniture,string[]>();
export function slots(item:Furniture){
  let labels=names.get(item);
  if(!labels){
    labels=item.asset?item.asset.parts.map((p,i)=>(i+1)+' · '+p.name):
      isFurnitureModel(item.model)?describeFurniture(item,item.model):['Gövde'];
    names.set(item,labels);
  }
  return labels;
}
export function configurationError(item:Furniture):string|undefined{
  if(item.components===undefined && item.rules===undefined)return;
  const parts=item.components??{},rules=item.rules??[];
  if(!Array.isArray(rules)||rules.length>100||typeof parts!=='object'||Array.isArray(parts)||item.components===null||item.rules===null)
    return 'Geçersiz yapılandırma. En fazla 100 kural eklenebilir.';
  const labels=slots(item);
  const valid=(i:number)=>Number.isInteger(i)&&i>=0&&i<labels.length;
  for(const [id,part] of Object.entries(parts)){
    if(String(Number(id))!==id||!valid(+id))return 'Ürün türüyle eşleşmeyen parça var. Önce parçayı sıfırlayın.';
    if(!part||!Object.hasOwn(choices,part.kind)||typeof part.kind!=='string')return 'Geçersiz parça türü.';
    if(part.kind==='custom'){
      if(!part.source)return 'Kaynak parça eksik.';
      try{validateAsset({parts:[part.source]});}catch{return 'Kaynak parça verisi geçersiz.';}
    }else if(part.source!==undefined)return 'Parça türü ve kaynak eşleşmiyor.';
  }
  for(const r of rules){
    if(r?.type==='range'){
      if(!Object.hasOwn(dimensions,r.axis)||typeof r.axis!=='string'||!Number.isFinite(r.min)||!Number.isFinite(r.max)||
        r.min<.05||r.max>10||r.min>r.max)return 'Ölçü sınırları 0,05–10 m aralığında ve sıralı olmalı.';
      if(item[r.axis]<r.min||item[r.axis]>r.max)return dimensions[r.axis]+' '+r.min+'–'+r.max+' m aralığında olmalı.';
    }else if(r?.type==='exclude'){
      if(!valid(r.a)||!valid(r.b)||r.a===r.b||typeof r.first!=='string'||typeof r.second!=='string'||
        !Object.hasOwn(choices,r.first)||!Object.hasOwn(choices,r.second))return 'Kural için iki farklı ve geçerli parça seçin.';
      if((parts[r.a]?.kind??'original')===r.first&&(parts[r.b]?.kind??'original')===r.second)
        return labels[r.a]+' ('+choices[r.first]+') ve '+labels[r.b]+' ('+choices[r.second]+') birlikte kullanılamaz.';
    }else return 'Geçersiz yapılandırma kuralı.';
  }
}
