import {slots,type Component} from './configuration';
import type {Furniture} from './schema';

type Parts=NonNullable<Furniture['studioParts']>;
export function layout(item:Furniture):Parts{
  return item.studioParts??slots(item).map((_,base)=>({base}));
}
export function members(item:Furniture,index:number){
  const parts=layout(item),group=parts[index].group;
  return group?parts.flatMap((p,i)=>p.group===group?[i]:[]):[index];
}
export type Operation='box'|'cylinder'|'copy'|'delete'|'group'|'ungroup';
export function operate(item:Furniture,ids:number[],action:Operation){
  let parts=layout(item).slice(),rules=item.rules;
  const components:Record<number,Component>={...item.components};
  const group=1+Math.max(0,...parts.map(p=>p.group??0));
  let selection=ids;
  if(action==='box'||action==='cylinder'){
    selection=[parts.length];
    // Start on top of the product and find the nearest free grid position.
    const occupied=parts.flatMap((p,i)=>typeof p.base==='number'?[]:[components[i]?.offset??[0,0,0]]);
    const y=item.h/2+.1;
    let x=0,z=0;
    for(let n=0;n<=500;n++){
      const column=n%5,row=Math.floor(n/5);
      x=Math.ceil(column/2)*(column%2?1:-1)*.22;
      z=Math.ceil(row/2)*(row%2?1:-1)*.22;
      if(!occupied.some(([a,b,c])=>Math.abs(a-x)<.2&&Math.abs(b-y)<.2&&Math.abs(c-z)<.2))break;
    }
    components[parts.length]={kind:'original',offset:[x,y,z]};
    parts.push({base:action});
  }else if(action==='copy'){
    const groups=new Map<number,number>();
    selection=ids.map(i=>{
      const orig=parts[i],id=parts.length;
      if(orig.group&&!groups.has(orig.group))groups.set(orig.group,group+groups.size);
      parts.push({base:orig.base,group:orig.group?groups.get(orig.group):undefined});
      const p=item.components?.[i]??{kind:'original'};
      const [x,y,z]=p.offset??[0,0,0];
      components[id]={...p,offset:[x+.1,y,z+.1]};
      return id;
    });
  }else if(action==='delete'){
    if(ids.length>=parts.length)throw Error('En az bir parça kalmalı.');
    const keep=parts.map((_,i)=>i).filter(i=>!ids.includes(i));
    parts=keep.map(i=>parts[i]);
    for(const k of Object.keys(components))delete components[+k];
    keep.forEach((i,j)=>{if(item.components?.[i])components[j]=item.components[i];});
    rules=rules?.map(r=>{
      if(r.type==='range')return r;
      if(ids.includes(r.a)||ids.includes(r.b))throw Error('Önce bu parçaya bağlı uyumsuzluk kuralını silin.');
      return {...r,a:keep.indexOf(r.a),b:keep.indexOf(r.b)};
    });
    selection=members({...item,studioParts:parts},Math.min(ids[0],parts.length-1));
  }else{
    parts=parts.map((p,i)=>ids.includes(i)?{...p,group:action==='group'?group:undefined}:p);
    if(action==='ungroup')selection=[ids[0]];
  }
  return {next:{...item,studioParts:parts,components,rules},selection};
}
