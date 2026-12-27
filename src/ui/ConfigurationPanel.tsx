import {useState} from 'react';
import type {Furniture,Project} from '../project/schema';
import {choices,configurationError,dimensions,slots,type Component,type Kind,type Rule} from '../project/configuration';
import {IconButton} from './IconButton';
import {mergeOrigins} from '../library/modelSites';
import {cacheKey} from '../library/sources';

interface Props {project:Project;item:Furniture;children:React.ReactNode;apply:(next:Furniture)=>void;locked:boolean;slot:number;select:(index:number)=>void}
export function ConfigurationPanel({item,project,apply,locked,slot,select,children}:Props){
  const [mode,setMode]=useState('range');
  const [editing,edit]=useState<number>();
  const [error,warn]=useState('');
  const labels=slots(item),rules=item.rules??[];
  const index=slot<labels.length?slot:0;
  const current=item.components?.[index];
  const sources=project.objects.flatMap(o=>o.asset?.parts.map((part,i)=>({part,credits:[...o.library&&o.id!==item.id?[o.library]:[],...o.credits??[]],origins:o.origins,title:o.name+' · '+(i+1)+' '+part.name}))??[]);
  const save=(next:Furniture)=>{
    const error=configurationError(next);
    warn(error??'');
    if(error)return;
    apply(next);
    edit(undefined);
  };
  function replace(value:string){
    const components={...item.components};
    let {credits,origins}=item;
    if(value==='original')components[index]={...current,kind:'original',source:undefined};
    else if(value.startsWith('asset-')){
      const {part:source,credits:used,origins:pages}=sources[Number(value.slice(6))];
      if(used.length)credits=[...new Map([...credits??[],...used].map(ref=>[cacheKey(ref),ref])).values()];
      if(pages)origins=mergeOrigins(origins,pages);
      components[index]={...current,kind:'custom',source:{...source,image:undefined}};
    }else components[index]={...current,source:undefined,kind:value as Component['kind']};
    delete components[index].edge;
    delete components[index].mesh;
    delete components[index].faceColors;
    delete components[index].faceCoverings;
    delete components[index].faceImages;
    delete components[index].beforeBevel;
    save({...item,...(credits&&{credits}),...(origins&&{origins}),components:Object.keys(components).length?components:undefined});
  }
  const options=labels.map((label,i)=><option key={i} value={i}>{label}</option>);
  const shapes=Object.entries(choices).map(([key,name])=><option key={key} value={key}>{name}</option>);
  const rule=editing===undefined?undefined:rules[editing];
  function submit(data:FormData){
    const n=(key:string)=>Number(data.get(key));
    const value:Rule=mode==='range'?{type:'range',axis:data.get('axis') as keyof typeof dimensions,min:n('min'),max:n('max')}:
      {type:'exclude',a:n('a'),b:n('b'),first:data.get('first') as Kind,second:data.get('second') as Kind};
    const next=rules.slice();next[editing??rules.length]=value;
    save({...item,rules:next});
  }
  return <fieldset className="property-fields" disabled={locked}>
    <div className="property-rows">
      <label className="property-row">Ürün parçası<select value={index} onChange={e=>{select(+e.target.value);warn('');}}>{options}</select></label>
      <label className="property-row">Parça biçimi<select value={current?.kind??'original'} onChange={e=>replace(e.target.value)}>
        {shapes.slice(0,-1)}
        {current?.source&&<option value="custom" disabled>{current.source.name}</option>}
        {sources.length>0&&<optgroup label="Sahnedeki modeller">{sources.map((s,i)=><option key={i} value={'asset-'+i}>{s.title}</option>)}</optgroup>}
      </select></label>
      <small>Yeni biçim parçanın ölçülerini, kaplamasını ve hareketini korur.</small>
      {children}<h3>Kurallar</h3>
      {rules.map((r,i)=><div key={i} className="actions">
        <span style={{flex:1}}>{r.type==='range'?dimensions[r.axis]+' · '+r.min+'–'+r.max+' m':
          labels[r.a]+' ('+choices[r.first]+') ile '+labels[r.b]+' ('+choices[r.second]+') birlikte kullanılamaz.'}</span>
        <IconButton icon="dimensions" label={'Kuralı düzenle '+(i+1)} onClick={()=>{edit(i);setMode(r.type);warn('');}}/>
        <IconButton icon="trash" label={'Kuralı sil '+(i+1)} onClick={()=>save({...item,rules:rules.filter((_,j)=>j!==i)})}/>
      </div>)}
      <form key={(editing??'new')+mode} onSubmit={e=>{e.preventDefault();submit(new FormData(e.currentTarget));}}>
        <label className="property-row">Kural türü<select value={mode} onChange={e=>setMode(e.target.value)}>
          <option value="range">Ölçü sınırı</option>
          {labels.length>1&&<option value="exclude">Uyumsuz parçalar</option>}
        </select></label>
        {mode==='range'?<>
          <label className="property-row">Sınırlanan ölçü<select name="axis" defaultValue={rule?.type==='range'?rule.axis:'w'}>
            {Object.entries(dimensions).map(([k,label])=><option key={k} value={k}>{label}</option>)}</select></label>
          {(['min','max'] as const).map(k=><label className="property-row" key={k}>{k==='min'?'En az (m)':'En çok (m)'}
            <input name={k} type="number" step="any" min=".001" max="10" required defaultValue={rule?.type==='range'?rule[k]:k==='min' ? .05 : 10}/></label>)}
        </>:(['a','b'] as const).map((key,i)=>{
          const field=i?'second':'first';
          return <div key={key}>
            <label className="property-row">Parça {i+1}<select name={key} defaultValue={rule?.type==='exclude'?rule[key]:i}>{options}</select></label>
            <label className="property-row">Biçim {i+1}<select name={field} defaultValue={rule?.type==='exclude'?rule[field]:'original'}>{shapes}</select></label>
          </div>;
        })}
        <div className="actions">
          <IconButton type="submit" icon={editing===undefined?'ruleAdd':'save'} label={editing===undefined?'Kural ekle':'Kuralı kaydet'}/>
          {editing!==undefined&&<IconButton icon="undo" label="Kural düzenlemeyi iptal et" onClick={()=>{edit(undefined);warn('');}}/>}
        </div>
      </form>
      {error&&<p role="alert" className="message">{error}</p>}
    </div>
  </fieldset>;
}
