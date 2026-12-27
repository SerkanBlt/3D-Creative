import type { PointerEvent } from 'react';
import { round } from '../project/motion';

export function field(label:string,value:number,change:(v:number)=>void,min=-1e8,max=1e8) {
  return <label className="property-row" key={label}><span>{label}</span><input type="number" key={value} defaultValue={round(value)} step=".001" min={min} max={max}
    aria-label={label}
    onKeyDown={e=>{if(e.key==='Enter') e.currentTarget.blur();}}
    onBlur={e=>{
      const n=round(e.target.valueAsNumber);
      e.target.value=String(round(value));
      if(Number.isFinite(n) && n>=min && n<=max && n!==round(value)) change(n);
    }}/></label>;
}
export function drag(e:PointerEvent, move:(x:number,y:number,done:boolean)=>void, cancel:()=>void) {
  e.stopPropagation();
  const el=e.currentTarget as HTMLElement | SVGElement;
  el.setPointerCapture(e.pointerId);
  const update=(ev:Event)=>{if(ev instanceof window.PointerEvent) move(ev.clientX,ev.clientY,false);};
  function finish(ev:Event){
    el.removeEventListener('pointermove',update);
    el.removeEventListener('lostpointercapture',finish);
    el.removeEventListener('pointerup',finish);
    if(ev instanceof window.PointerEvent && ev.type==='pointerup') move(ev.clientX,ev.clientY,true);
    else cancel();
  }
  el.addEventListener('pointermove',update);
  el.addEventListener('pointerup',finish);
  el.addEventListener('lostpointercapture',finish);
}
export const letter=(i:number)=>i<26?String.fromCharCode(65+i):String(i+1);
