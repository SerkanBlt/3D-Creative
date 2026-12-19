import {useEffect,useMemo,useRef,useState} from 'react';
import {members,operate,type Operation} from '../project/studioParts';
import type {TransformControlsMode} from 'three/addons/controls/TransformControls.js';
import {furnitureCatalog,isFurnitureModel} from '../project/furnitureCatalog';
import type {Furniture,Project} from '../project/schema';
import {configurationError,slots,type Component} from '../project/configuration';
import {catalogNames,storeModel} from '../project/studioCatalog';
import {extractPart,measureParts} from '../scene/studioModel';
import {ConfigurationPanel} from './ConfigurationPanel';
import {StudioPreview} from './StudioPreview';
import {Icon,IconButton} from './IconButton';
import './studio.css';

function Numeric({value,onValue,...props}:React.InputHTMLAttributes<HTMLInputElement>&{value:number;onValue:(n:number)=>void}){
  const [text,write]=useState<string>();
  return <input {...props} type="number" value={text??value}
    onChange={e=>{
      const el=e.currentTarget;
      write(el.value);
      if(el.value&&!el.validity.rangeUnderflow&&!el.validity.rangeOverflow)onValue(+el.value);
    }} onBlur={()=>write(undefined)} onKeyDown={e=>{if(e.key==='Enter')e.currentTarget.blur();}}/>;
}
interface Props {blank?:boolean;item:Furniture;project:Project;apply?:(item:Furniture)=>void;close:()=>void;refresh:()=>void}
export default function MaterialStudio(props:Props){
  const [preset,pick]=useState('box');
  const item=useMemo(()=>{
    if(!isFurnitureModel(preset))return props.item;
    const {label,...fields}=furnitureCatalog[preset];
    return {...props.item,...fields,shape:undefined,model:preset,name:label};
  },[preset,props.item]);
  return <StudioEditor key={preset} {...props} item={item} preset={preset} pick={pick}/>;
}
function StudioEditor({item,project,apply,close,refresh,blank,preset,pick}:Props&{preset:string;pick:(value:string)=>void}){
  const dialog=useRef<HTMLDialogElement>(null);
  const [draft,set]=useState(item),[ids,choose]=useState(()=>members(item,0)),[message,notify]=useState('');
  const [busy,wait]=useState(false);
  const index=ids[0];
  const [mode,tool]=useState<TransformControlsMode>('translate');
  const [multi,toggle]=useState(false);
  const base=useMemo(()=>measureParts({...item,studioParts:draft.studioParts}),[item,draft.studioParts])[index];
  function select(i:number,extend=false){
    const group=members(draft,i);
    const next=extend||multi?(ids.includes(i)?ids.filter(j=>!group.includes(j)):[...group,...ids]):[i,...group.filter(j=>j!==i)];
    if(next.length)choose(next);
    notify('');
  }
  function commit(next:Furniture,selection=ids){
    const error=configurationError(next);
    notify(error??'');
    if(!error){set(next);choose(selection);}
  }
  function run(action:Operation){
    try{
      const {next,selection}=operate(draft,ids,action);
      commit(next,selection);toggle(false);
    }catch(error){notify((error as Error).message);}
  }
  const part:Component=draft.components?.[index]??{kind:'original'};
  const label=slots(draft)[index];
  useEffect(()=>{
    const el=dialog.current!;
    el.showModal();
    return ()=>el.close();
  },[]);
  function change(value:Component|undefined){
    const components={...draft.components};
    if(value)components[index]=value;else delete components[index];
    const next={...draft,components};
    const err=configurationError(next);
    notify(err??'');
    if(!err)set(next);
  }
  async function save(single:boolean){
    const name=single?window.prompt('Parça adı',draft.name.trim()+' · '+label)?.trim():draft.name.trim();
    if(!name)return;
    wait(true);
    try{
      if((await catalogNames()).includes(name)&&!window.confirm(name+' katalogda mevcut. Üzerine kaydedilsin mi?'))return;
      const model=single?extractPart(draft,index,name):{...draft,name};
      const error=configurationError(model);
      if(error)throw Error(error);
      await storeModel(model);
      refresh();notify(name+' kataloğa kaydedildi.');
    }catch(e){notify(e instanceof Error?e.message:'Katalog kaydedilemedi.');}
    finally{wait(false);}
  }
  function cancel(){
    if(!busy&&(draft===item||window.confirm('Sahneye uygulanmayan değişiklikler kapatılacak. Katalog kayıtları korunur. Devam edilsin mi?')))close();
  }
  return <dialog ref={dialog} className="studio" aria-label="Material Studio" onCancel={e=>{e.preventDefault();cancel();}}
    onKeyDown={e=>{e.stopPropagation();if((e.ctrlKey||e.metaKey)&&e.key==='s')e.preventDefault();}} onKeyUp={e=>e.stopPropagation()}>
    <div className="studio-top actions">
      <Icon name="studio"/><strong>Material Studio</strong>
      <input aria-label="Malzeme adı" value={draft.name} maxLength={100} onChange={e=>set({...draft,name:e.target.value})}/>
      <IconButton icon="saveAs" label="Malzemeyi kataloğa kaydet" disabled={busy||!draft.name.trim()} onClick={()=>save(false)}/>
      <IconButton icon="cube" label="Seçili parçayı kataloğa kaydet" disabled={busy} onClick={()=>save(true)}/>
      {apply&&<IconButton icon="save" label="Sahneye uygula" disabled={busy||!draft.name.trim()} onClick={()=>apply({...draft,name:draft.name.trim()})}/>}
      <IconButton icon="close" label="Stüdyoyu kapat" disabled={busy} onClick={cancel}/>
    </div>
    <div className="studio-body">
      <div className="studio-view">
        <div className="actions studio-tools" role="toolbar" aria-label="Parça araçları">
          <IconButton icon="cube" label="Kutu parça ekle" onClick={()=>run('box')}/>
          <IconButton icon="cylinder" label="Silindir parça ekle" onClick={()=>run('cylinder')}/>
          <IconButton icon="copy" label="Parçaları çoğalt" onClick={()=>run('copy')}/>
          <IconButton icon="trash" label="Parçaları sil" disabled={ids.length===slots(draft).length} onClick={()=>run('delete')}/>
          <IconButton icon="multiPart" label="Çoklu seçim" aria-pressed={multi} onClick={()=>toggle(!multi)}/>
          <IconButton icon="groupParts" label="Parçaları grupla" disabled={ids.length<2} onClick={()=>run('group')}/>
          <IconButton icon="ungroupParts" label="Grubu çöz" disabled={!ids.some(i=>draft.studioParts?.[i].group)} onClick={()=>run('ungroup')}/>
          {(['translate','rotate','scale'] as const).map((key,i)=><IconButton key={key} icon={(['move','rotate','dimensions'] as const)[i]}
            label={['Parçaları taşı','Parçaları döndür','Parçaları ölçekle'][i]} aria-pressed={mode===key} onClick={()=>tool(key)}/>)}
        </div>
        <StudioPreview item={draft} ids={ids} select={select} apply={commit} mode={mode}/>
      </div>
      <div className="studio-fields">
        {blank&&<label className="property-row">Başlangıç modeli<select value={preset} onChange={e=>{
          if(draft===item||confirm('Yeni model açılırken kaydedilmemiş değişiklikler silinecek. Devam edilsin mi?'))pick(e.target.value);
        }}><option value="box">Kutu</option>{Object.entries(furnitureCatalog).map(([key,v])=><option value={key} key={key}>{v.label}</option>)}</select></label>}
        <div className="actions"><strong>Parçalar ve kurallar</strong><IconButton icon="undo" label="Parçayı sıfırla" onClick={()=>change(undefined)}/></div>
        {ids.length>1&&<small>{ids.length} parça seçili · Tutamaçlar seçime, alanlar etkin parçaya uygulanır.</small>}
        <ConfigurationPanel key={slots(draft).length} item={draft} project={project} locked={false} slot={index} select={select}
          apply={next=>{set(next);notify('');}}>
          <div key={index}>
            {(['scale','offset','rotation'] as const).map((key,k)=>{
              const values=part[key]??(k?[0,0,0]:[1,1,1]);
              return <div key={key}><h3>{['Boyutlar (m)','Merkezden kaydırma (m)','Dönüş (°)'][k]}</h3>
                <div className="studio-triple">{[0,2,1].map(i=>{
                  const unit=k?1:base.size[i];
                  return <label key={i}>{(k?['X','Z','Y']:['Genişlik','Yükseklik','Derinlik'])[i]}
                    <Numeric min={k===0?.0001:k===1?-20:-360} max={k===0?20:k===1?20:360} step={k===2?1:.001}
                      disabled={!unit} value={Number((unit*values[i]).toFixed(5))}
                      onValue={n=>{
                        const v=values.slice();v[i]=n/unit;change({...part,[key]:v});
                      }}/></label>;
                })}</div></div>;
            })}
            <h3>Yüzey</h3>
            <label className="property-row">Parça rengi<input type="color" value={part.color??base.color} onChange={e=>change({...part,color:e.target.value})}/></label>
            {(['roughness','metalness','opacity'] as const).map((key,i)=><label key={key} className="property-row">
              {['Pürüzlülük','Metaliklik','Opaklık'][i]} · {Math.round((part[key]??base[key])*100)}%
              <input type="range" min={0} max={1} step={.01} value={part[key]??base[key]} onChange={e=>change({...part,[key]:+e.target.value})}/>
            </label>)}
          </div>
        </ConfigurationPanel>
      </div>
    </div>
    <div className="studio-status" role="status">{message||label+' · '+(apply?'Sahneye uygulayana kadar yalnızca önizleme değişir.':'Katalog düzenlemesi')}</div>
  </dialog>;
}
