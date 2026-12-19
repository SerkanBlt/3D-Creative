import {useState} from 'react';
import type {Action,Options} from '../scene/polyEdit';
import {IconButton} from './IconButton';

export const tools={extrude:'Extrude Region',inset:'Inset Faces',bevel:'Bevel',loop:'Loop Cut',sharp:'Kenar keskinleştir'};
export function SurfaceTools({action,count,apply,close,restore}:{action:Action;count:number;apply:(o:Options,all:boolean)=>void;close:()=>void;restore?:()=>void}){
  const [amount,setAmount]=useState(action==='extrude'?5:1);
  const [segments,setSegments]=useState(action==='loop'?1:4);
  const [individual,separate]=useState(false);
  const [axis,direction]=useState<Options['axis']>('normal');
  const [slide,shift]=useState(0);
  const [all,every]=useState(false);
  const face=action==='extrude'||action==='inset';
  return <form className="surface-tools" onSubmit={e=>{
    e.preventDefault();apply({action,amount:amount/100,segments,slide:slide/100,individual,axis},all);
  }}>
    <div className="actions"><strong>{tools[action]}</strong>
      <IconButton icon="apply" type="submit" label="İşlemi uygula" disabled={!all&&!count}/>
      <IconButton icon="close" label="Modelleme aracını kapat" onClick={close}/></div>
    <small>{all?'Tüm ortak kenarlar':count?count+(face?' yüz':' kenar')+' seçili':face?'Bir yüz seçin.':'Bir kenar seçin.'}
      {!all&&action!=='loop'?' Shift + tık ile çoklu seçim.':''}</small>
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
