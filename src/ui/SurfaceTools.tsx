import {useState,useImperativeHandle,type MutableRefObject} from 'react';
import type {Action,Options} from '../scene/polyEdit';
import {IconButton} from './IconButton';

export const tools={extrude:'Extrude Region',inset:'Inset Faces',bevel:'Bevel',loop:'Loop Cut',sharp:'Kenar keskinleştir'};
export interface ToolSettings {options:Options;all:boolean;show:(value:Options,dragCount:number)=>void}
export function SurfaceTools({action,count,apply,close,restore,settings}:{settings:MutableRefObject<ToolSettings|null>;action:Action;count:number;apply:(o:Options,all:boolean)=>void;close:()=>void;restore?:()=>void}){
  const [amount,setAmount]=useState(action==='extrude'?5:1);
  const [segments,setSegments]=useState(action==='loop'?1:4);
  const [individual,separate]=useState(false);
  const [axis,direction]=useState<Options['axis']>('normal');
  const [slide,shift]=useState(0);
  const [dragCount,display]=useState(0);
  const [all,every]=useState(false);
  const options={action,amount:amount/100,segments,slide:slide/100,individual,axis};
  useImperativeHandle(settings,()=>({options,all,show(value,n){
    display(n);
    setAmount(Number((value.amount*100).toFixed(3)));
    shift(Math.round(value.slide*100));
    setSegments(value.segments);
  }}));
  const face=action==='extrude'||action==='inset';
  return <form className="surface-tools" onSubmit={e=>{
    e.preventDefault();apply(options,all);
  }}>
    <div className="actions"><strong>{tools[action]}</strong>
      <IconButton icon="apply" type="submit" label="İşlemi uygula" disabled={!all&&!count}/>
      <IconButton icon="close" label="Modelleme aracını kapat" onClick={close}/></div>
    <small>{dragCount?dragCount+(face?' yüz':' kenar')+' düzenleniyor':all?'Tüm ortak kenarlar':count?count+(face?' yüz':' kenar')+' seçili':face?'Bir yüz seçin.':'Bir kenar seçin.'}
      {!dragCount&&!all&&action!=='loop'?' Shift + tık ile çoklu seçim.':''}</small>
    {action!=='sharp'&&<small>{face?'Yüzü':'Kenarı'} sürükle · Esc ile iptal{action==='bevel'||action==='loop'?' · Tekerlekle sayı değiştir':''}</small>}
    {action==='extrude'&&<label className="property-row">Yön<select value={axis} onChange={e=>direction(e.target.value as Options['axis'])}>
      <option value="normal">Yüz normali</option><option value="x">X</option><option value="z">Y</option><option value="y">Z</option></select></label>}
    {action!=='sharp'&&action!=='loop'&&<label className="property-row">{action==='bevel'?'Genişlik (cm)':'Mesafe (cm)'}
      <input type="number" required step="any" min={action==='extrude'?-1000:.001} max="1000" value={amount} onChange={e=>setAmount(+e.target.value)}/></label>}
    {face&&<label><input type="checkbox" checked={individual} onChange={e=>separate(e.target.checked)}/> Yüzleri ayrı işle</label>}
    {(action==='bevel'||action==='sharp')&&<label><input type="checkbox" checked={all} onChange={e=>every(e.target.checked)}/> Tüm ortak kenarlar</label>}
    {(action==='loop'||action==='bevel')&&<label className="property-row">{action==='loop'?'Kesit sayısı':'Segment sayısı'}
      <input type="number" min="1" max="32" required value={segments} onChange={e=>setSegments(+e.target.value)}/></label>}
    {action==='loop'&&<label className="property-row">Kaydırma %{slide}<input type="range" min="-95" max="95" value={slide} onChange={e=>shift(+e.target.value)}/></label>}
    {action==='sharp'&&restore&&<div className="actions"><IconButton icon="undo" label="Son pahı kaldır" onClick={restore}/><small>Son pah öncesindeki geometriyi ve dönüşümü geri yükle</small></div>}
    {action==='sharp'&&<small>Seçili kenarda yüzlerin gölgelendirmesini ayırır.</small>}
  </form>;
}
