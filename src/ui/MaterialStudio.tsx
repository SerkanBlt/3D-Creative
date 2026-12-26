import {askConfirm,askText,errorText} from './messages';
import type {CoverMode} from '../scene/coverDrag';
import {type FaceImage,readFaceImage,defaultPlacement,facePatterns,type FaceCovering,type FacePattern} from '../project/faceCoverings';
import type {ElementMode} from '../scene/elementTransform';
import {SurfaceTools,tools,type ToolSettings} from './SurfaceTools';
import type {Action,Options} from '../scene/polyEdit';
import {useEffect,useMemo,useRef,useState} from 'react';
import {members,operate,type Operation} from '../project/studioParts';
import type {TransformControlsMode} from 'three/addons/controls/TransformControls.js';
import {furnitureCatalog,isFurnitureModel} from '../project/furnitureCatalog';
import type {Furniture,Project} from '../project/schema';
import {configurationError,slots,type Component} from '../project/configuration';
import {catalogNames,storeModel} from '../project/studioCatalog';
import {extractPart,measureParts,separatePart} from '../scene/studioModel';
import {ConfigurationPanel} from './ConfigurationPanel';
import {StudioPreview,type StudioView} from './StudioPreview';
import {Icon,IconButton} from './IconButton';
import './studio.css';

function Numeric({value,onValue,...props}:React.InputHTMLAttributes<HTMLInputElement>&{value:number|'';onValue:(n:number)=>void}){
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
  const [draft,update]=useState(item),[ids,choose]=useState(()=>members(item,0)),[message,notify]=useState('');
  const [busy,wait]=useState(false);
  const [snap,setSnap]=useState(project.view.snap??true),[cling,setCling]=useState(project.view.cling??false);
  const [full,expand]=useState(false);
  type Entry={draft:Furniture;ids:number[]};
  const past=useRef<Entry[]>([]),future=useRef<Entry[]>([]);
  const editing=useRef<Element|null>(null);
  function set(next:Furniture){
    if(next.components!==draft.components||next.studioParts!==draft.studioParts)mark([]);
    const input=document.activeElement;
    const merge=input instanceof HTMLInputElement&&input===editing.current;
    if(!merge){
      past.current.push({draft,ids});
      if(past.current.length>100)past.current.shift();
    }
    editing.current=input instanceof HTMLInputElement?input:null;
    future.current=[];
    update(next);
  }
  function travel(redo:boolean){
    const entry=(redo?future:past).current.pop();
    if(!entry)return;
    (redo?past:future).current.push({draft,ids});
    editing.current=null;
    mark([]);update(entry.draft);choose(entry.ids);notify('');toggle(false);
  }
  // A disabled history button can leave focus on body. Own shortcuts for
  // the entire modal lifetime so they never reach the project history.
  useEffect(()=>{
    function shortcut(e:KeyboardEvent){
      if(!e.ctrlKey&&!e.metaKey){
        if(e.altKey||e.shiftKey||e.isComposing||!['1','2','3'].includes(e.key))return;
        if(e.target instanceof Element&&e.target.closest('input,textarea,select,[contenteditable]'))return;
        e.preventDefault();e.stopImmediatePropagation();
        if(!e.repeat)switchElement((['vertex','edge','face'] as const)[Number(e.key)-1]);
        return;
      }
      const k=e.key.toLowerCase();
      if(!['s','z','y'].includes(k))return;
      e.preventDefault();e.stopImmediatePropagation();
      if(k==='s')return;
      if(e.target instanceof HTMLInputElement)e.target.blur();
      travel(k==='y'||e.shiftKey);
    }
    window.addEventListener('keydown',shortcut,true);
    return ()=>window.removeEventListener('keydown',shortcut,true);
  });
  function fullscreen(){expand(v=>!v);}
  const [element,chooseElement]=useState<ElementMode>('part');
  const elements={part:'Parça',vertex:'Vertex',edge:'Edge',face:'Face'};
  const [placement,setPlacement]=useState<CoverMode>();
  const imageInput=useRef<HTMLInputElement>(null);
  function switchElement(next:ElementMode){
    setPlacement(undefined);
    if(next!==element)mark([]);
    chooseElement(next);activate(undefined);notify('');
  }
  const [action,activate]=useState<Action>();
  const [picks,mark]=useState<string[]>([]);
  const settings=useRef<ToolSettings|null>(null);
  const execute=useRef<((o:Options,all:boolean)=>Component)|null>(null);
  function startTool(next?:Action){
    setPlacement(undefined);
    if(next)dialog.current?.querySelector('.studio-fields')?.scrollTo(0,0);
    if(next){
      const type=next==='inset'||next==='extrude'?'face':'edge';
      if(type!==element)mark([]);
      else if(next==='loop')mark(picks.slice(0,1));
      chooseElement(type);
    }
    activate(next);notify('');
  }

  const [angle,setAngle]=useState<StudioView>('orbit');
  const index=ids[0];
  const [mode,tool]=useState<TransformControlsMode>('translate');
  const [multi,toggle]=useState(false);
  const base=useMemo(()=>measureParts({...item,studioParts:draft.studioParts}),[item,draft.studioParts])[index];
  function select(i:number,extend=false){
    mark([]);
    if(i<0){choose([]);notify('');return;}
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
    switchElement("part");
    try{
      const {next,selection}=operate(draft,ids,action);
      commit(next,selection);toggle(false);
    }catch(error){notify(errorText(error,'İşlem uygulanamadı.'));}
  }
  const part:Component=draft.components?.[index]??{kind:'original'};
  const label=slots(draft)[index]??'Parça seçin';
  const edge=part.edge??(part.kind==='original'?base?.edge:part.kind==='rounded'?.18:0)??0;
  const supportsEdge=!part.mesh&&(part.kind==='original'?!!base?.profile:part.kind!=='custom');
  useEffect(()=>{
    const el=dialog.current!;
    el.showModal();
    el.focus({preventScroll:true});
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
  function paint(color?:string){
    const faceColors={...part.faceColors};
    for(const id of picks){
      if(color)faceColors[+id]=color;else delete faceColors[+id];
    }
    change({...part,faceColors:Object.keys(faceColors).length?faceColors:undefined});
    mark(picks);
  }
  const fit=useRef<((stretch:boolean)=>void)|null>(null);
  const covering=part.faceCoverings?.[+picks[0]];
  const keyOf=(c?:FaceCovering)=>c?.pattern==='image'?'img-'+c.image:c?.pattern??'';
  const mixed=picks.some(id=>keyOf(part.faceCoverings?.[+id])!==keyOf(covering));
  const repeating=covering?.repeat!==false;
  const mixedRepeat=picks.some(id=>(part.faceCoverings?.[+id]?.repeat!==false)!==repeating);
  const canPlace=element==='face'&&!action&&picks.length>0&&picks.every(id=>part.faceCoverings?.[+id]&&part.faceCoverings[+id].pattern!=='smooth');
  function place(faceCoverings:Record<number,FaceCovering>){
    editing.current=null;
    change({...part,faceCoverings});mark(picks);
  }
  function imagePlacement({w,h}:FaceImage){
    const width=Math.min(100,10000*w/h);
    return {...defaultPlacement,width:Math.round(width*100)/100,height:Math.max(.1,Math.round(width*h/w*100)/100)};
  }
  function resetPlacement(){
    const next={...part.faceCoverings};
    for(const id of picks){
      const c=next[+id];
      next[+id]={...c,...(c.pattern==='image'?imagePlacement(part.faceImages![c.image!]):defaultPlacement)};
    }
    place(next);
  }
  function useImage(image:number,images=part.faceImages!){
    const faceCoverings={...part.faceCoverings};
    for(const id of picks)faceCoverings[+id]={...imagePlacement(images[image]),repeat:part.faceCoverings?.[+id]?.repeat,pattern:'image',image};
    change({...part,faceImages:images,faceCoverings});mark(picks);
    setPlacement('move');
  }
  const current=useRef({draft,picks,index});
  current.current={draft,picks,index};
  async function upload(file:File){
    wait(true);
    try{
      const image=await readFaceImage(file);
      if(current.current.draft!==draft||current.current.picks!==picks||current.current.index!==index)return;
      const images=part.faceImages??[];
      const existing=images.findIndex(i=>i.w===image.w&&i.h===image.h&&i.rgba===image.rgba);
      if(existing>=0)useImage(existing);
      else if(images.length<16)useImage(images.length,[...images,image]);
      else{
        const used=new Set(Object.values(part.faceCoverings??{}).map(c=>c.image));
        const free=images.findIndex((_,i)=>!used.has(i));
        if(free<0)notify('16 görsel kullanılıyor. Yeni bir görsel için bir yüz kaplamasını kaldırın.');
        else useImage(free,images.map((v,i)=>i===free?image:v));
      }
    }catch{notify('Görsel açılamadı. PNG, JPEG veya WebP seçin.');}
    finally{wait(false);}
  }
  function cover(patch?:Partial<FaceCovering>){
    const faceCoverings={...part.faceCoverings};
    for(const id of picks){
      if(!patch)delete faceCoverings[+id];
      else faceCoverings[+id]={...defaultPlacement,...faceCoverings[+id],...patch};
    }
    change({...part,faceCoverings:Object.keys(faceCoverings).length?faceCoverings:undefined});
    mark(picks);
  }
  async function save(single:boolean){
    const name=single?await askText('Parça adı',draft.name.trim()+' · '+label):draft.name.trim();
    if(!name)return;
    wait(true);
    try{
      if((await catalogNames()).includes(name)&&!await askConfirm(name+' katalogda mevcut. Üzerine kaydedilsin mi?','Üzerine kaydet'))return;
      const model=single?extractPart(draft,index,name):{...draft,name};
      const error=configurationError(model);
      if(error)throw Error(error);
      await storeModel(model);
      refresh();notify(name+' kataloğa kaydedildi.');
    }catch(e){notify(errorText(e,'Katalog kaydedilemedi.'));}
    finally{wait(false);}
  }
  async function cancel(){
    if(!busy&&(draft===item||await askConfirm('Sahneye uygulanmayan değişiklikler kapatılacak. Katalog kayıtları korunur. Devam edilsin mi?')))close();
  }
  return <div className="studio-host"><dialog ref={dialog} className={'studio'+(full?' studio-full':'')} onBlur={()=>{editing.current=null;}} aria-label="Material Studio" onCancel={e=>{e.preventDefault();if(full)void fullscreen();else void cancel();}}
    onKeyDown={e=>e.stopPropagation()} onKeyUp={e=>e.stopPropagation()}>
    <div className="studio-top actions">
      <Icon name="studio"/><strong>Material Studio</strong>
      <input aria-label="Malzeme adı" value={draft.name} maxLength={100} onChange={e=>set({...draft,name:e.target.value})}/>
      <IconButton icon="undo" label="Geri al" disabled={!past.current.length} onClick={()=>travel(false)}/>
      <IconButton icon="redo" label="Yinele" disabled={!future.current.length} onClick={()=>travel(true)}/>
      <IconButton icon={full?'exitFullscreen':'fullscreen'} label={full?'Tam ekrandan çık':'Tam ekran'} onClick={fullscreen}/>
      <IconButton icon="saveAs" label="Malzemeyi kataloğa kaydet" disabled={busy||!draft.name.trim()} onClick={()=>save(false)}/>
      <IconButton icon="cube" label="Seçili parçayı kataloğa kaydet" disabled={busy||!ids.length} onClick={()=>save(true)}/>
      {apply&&<IconButton icon="save" label="Sahneye uygula" disabled={busy||!draft.name.trim()} onClick={()=>apply({...draft,name:draft.name.trim()})}/>}
      <IconButton icon="close" label="Stüdyoyu kapat" disabled={busy} onClick={cancel}/>
    </div>
    <div className="studio-body">
      <div className="studio-view">
        <div className="actions studio-tools" role="toolbar" aria-label="Parça araçları">
          <IconButton icon="snap" label="Snap · 5 cm" aria-pressed={snap} onClick={()=>setSnap(!snap)}/>
          <IconButton icon="cling" label="Cling" title="Cling · Kenar ve merkez hizalama" aria-pressed={cling} onClick={()=>setCling(!cling)}/>
          <IconButton icon="cube" label="Kutu parça ekle" onClick={()=>run('box')}/>
          <IconButton icon="cylinder" label="Silindir parça ekle" onClick={()=>run('cylinder')}/>
          <IconButton icon="copy" label="Parçaları çoğalt" disabled={!ids.length} onClick={()=>run('copy')}/>
          <IconButton icon="trash" label="Parçaları sil" disabled={!ids.length||ids.length===slots(draft).length} onClick={()=>run('delete')}/>
          <IconButton icon="multiPart" label="Çoklu seçim" aria-pressed={multi} onClick={()=>toggle(!multi)}/>
          <IconButton icon="groupParts" label="Parçaları grupla" disabled={ids.length<2} onClick={()=>run('group')}/>
          <IconButton icon="ungroupParts" label="Grubu çöz" disabled={!ids.some(i=>draft.studioParts?.[i].group)} onClick={()=>run('ungroup')}/>
          {(['translate','rotate','scale'] as const).map((key,i)=><IconButton key={key} icon={(['move','rotate','dimensions'] as const)[i]}
            label={['Parçaları taşı','Parçaları döndür','Parçaları ölçekle'][i]} aria-pressed={!action&&mode===key} onClick={()=>{startTool();tool(key);}}/>)}
        </div>
        <div className="studio-camera">
          <div className="actions studio-angles" role="group" aria-label="Görünüşler">
            {(['orbit','top','front','side'] as const).map((v,i)=><IconButton key={v}
              icon={(['viewOrbit','viewTop','viewFront','viewSide'] as const)[i]} aria-pressed={angle===v}
              label={['Perspektif görünüş','Üst görünüş','Ön görünüş','Sağ yan görünüş'][i]} onClick={()=>setAngle(v)}/>)}
          </div>
        <div className="element-buttons actions" role="group" aria-label="Seçim modu">
          {(Object.keys(elements) as ElementMode[]).map((k,i)=><IconButton key={k} icon={k==='part'?'cube':k}
            label={elements[k]} title={['Parça','Vertex · Köşe (1)','Edge · Kenar (2)','Face · Yüz (3)'][i]}
            aria-pressed={element===k} onClick={()=>switchElement(k)}/>)}
        </div>
        <div className="mesh-buttons actions">
          {(Object.keys(tools) as Action[]).map(k=><IconButton key={k} icon={k} label={tools[k]} aria-pressed={action===k}
            disabled={!ids.length} onClick={()=>startTool(k===action?undefined:k)}/>)}
        </div>
        <StudioPreview fit={fit} coverMode={canPlace?placement:undefined} place={place} element={element} multiple={multi} settings={settings} report={notify} commitSurface={change} action={action} picks={picks} pick={mark} execute={execute} angle={angle} snap={snap} cling={cling} item={draft} ids={ids} select={select} apply={commit} mode={mode}/>
        </div>
      </div>
      <div className="studio-fields">
        {!action&&element!=='part'&&<div className="surface-tools"><strong>{elements[element]} · {picks.length} seçili</strong>
          {element==='face'&&picks.length>0&&base&&<div className="actions">
            <label className="property-row">Yüz rengi<input type="color"
              value={part.faceColors?.[+picks[0]]??part.color??base.color} onChange={e=>paint(e.target.value)}/></label>
            <IconButton icon="undo" label="Yüz rengini sıfırla" disabled={!picks.some(id=>part.faceColors?.[+id])} onClick={()=>paint()}/>
          </div>}
          {element==='face'&&picks.length>0&&base&&<>
            <label className="property-row"><span>Yüz kaplaması</span>
              <select aria-label="Yüz kaplaması" value={mixed?'mixed':keyOf(covering)}
                onChange={e=>{
                  const value=e.target.value;
                  if(value.startsWith('img-'))useImage(Number(value.slice(4)));
                  else cover(value?{pattern:value as FacePattern,image:undefined}:undefined);
                }}>
                {mixed&&<option disabled value="mixed">Farklı kaplamalar</option>}
                <option value="">Parçadan devral</option>
                {part.faceImages?.map((image,i)=><option key={i} value={'img-'+i}>{image.name}</option>)}
                {Object.entries(facePatterns).map(([id,name])=><option key={id} value={id}>{name}</option>)}
              </select>
            </label>
            <input type="file" ref={imageInput} hidden aria-label="Kaplama görseli" accept="image/png,image/jpeg,image/webp"
              onChange={e=>{const file=e.target.files?.[0];e.target.value='';if(file)void upload(file);}}/>
            <div className="actions cover-tools">
              <IconButton icon="coverImage" label="Kaplama görseli yükle" disabled={busy} onClick={()=>imageInput.current?.click()}/>
              {canPlace&&(['move','rotate','scale'] as const).map((k,i)=><IconButton key={k}
                icon={(['move','rotate','dimensions'] as const)[i]} label={['Kaplamayı taşı','Kaplamayı döndür','Kaplamayı ölçekle'][i]}
                aria-pressed={placement===k} onClick={()=>setPlacement(placement===k?undefined:k)}/>)}
            </div>
            {canPlace&&covering&&<>
              <div className="actions cover-tools">
                <label className="actions"><input type="checkbox" checked={repeating&&!mixedRepeat}
                  ref={el=>{if(el)el.indeterminate=mixedRepeat;}}
                  onChange={e=>cover({repeat:e.target.checked})}/>Tekrarla</label>
                {picks.every(id=>part.faceCoverings?.[+id]?.pattern==='image')&&<>
                  <IconButton icon="frame" label="Yüzeye sığdır" title="Yüzeye sığdır · Oranı koru ve tekrarı kapat" onClick={()=>fit.current?.(false)}/>
                  <IconButton icon="fullscreen" label="Yüzeye yay" title="Yüzeye yay · İki ekseni doldur ve tekrarı kapat" onClick={()=>fit.current?.(true)}/>
                </>}
              </div>
              <div className="actions"><small>Desen boyutu ve konumu</small>
                <IconButton icon="undo" label="Kaplama yerleşimini sıfırla" onClick={resetPlacement}/>
              </div>
              <div className="studio-triple face-placement">
                {(['width','height','angle','x','y'] as const).map((k,i)=>{
                  const different=picks.some(id=>part.faceCoverings?.[+id]?.[k]!==covering[k]);
                  return <label key={k}>{['Genişlik (cm)','Yükseklik (cm)','Dönüş (°)','Yatay (cm)','Dikey (cm)'][i]}
                    <Numeric min={i<2?.1:i===2?-360:-10000} max={i===2?360:10000} step={1}
                      value={different?'':covering[k]} placeholder="Farklı" onValue={n=>cover({[k]:n})}/>
                  </label>;
                })}
              </div>
            </>}
          </>}
          <small>{canPlace&&placement?'Kaplamayı düzenlemek için seçili yüzü sürükle.':!picks.length?'Seçmek için tıkla · Shift ile çoklu seçim':element==='vertex'&&picks.length===1&&mode!=='translate'?'Dönüşüm merkezi parçanın merkezidir.':'Taşımak, döndürmek veya ölçeklemek için tutamaçları sürükle.'}</small>
        </div>}
        {action&&ids.length>0&&<SurfaceTools settings={settings} key={action} action={action} count={picks.length} restore={part.beforeBevel?()=>{
            const {faceImages,faceCoverings,faceColors,scale,rotation,offset,edge,mesh}=part.beforeBevel!;
            change({...part,faceImages,faceCoverings,faceColors,scale,rotation,offset,edge,mesh,beforeBevel:undefined});startTool();
          }:undefined} close={()=>startTool()}
          apply={(o,all)=>{
            try{
              if(execute.current)change(execute.current(o,all));
            }catch(err){notify(errorText(err,'İşlem uygulanamadı.'));}
          }}/>}
        {blank&&<label className="property-row">Başlangıç modeli<select value={preset} onChange={async e=>{
          const {value}=e.target;
          if(draft===item||await askConfirm('Yeni model açılırken kaydedilmemiş değişiklikler silinecek. Devam edilsin mi?'))pick(value);
        }}><option value="box">Kutu</option>{Object.entries(furnitureCatalog).map(([key,v])=><option value={key} key={key}>{v.label}</option>)}</select></label>}
        <div className="actions"><strong>Parçalar ve kurallar</strong>
          {(draft.asset||part.kind==='custom'||element==='face'&&picks.length>0)&&<IconButton icon="separateParts"
            label={element==='face'&&picks.length?'Seçili yüzleri ayır':'Bağımsız parçalara ayır'} disabled={!ids.length||!!action}
            onClick={()=>{
              try{
                const next=separatePart(draft,index,element==='face'?picks:[]);
                switchElement('part');toggle(false);commit(next,[slots(draft).length]);
              }catch(err){notify(errorText(err,'Parça ayrılamadı.'));}
            }}/>}
          <IconButton icon="undo" label="Parçayı sıfırla" disabled={!ids.length} onClick={()=>change(undefined)}/></div>
        {ids.length>1&&<small>{ids.length} parça seçili · Tutamaçlar seçime, alanlar etkin parçaya uygulanır.</small>}
        {!ids.length?<label className="property-row">Ürün parçası<select value="" onChange={e=>select(+e.target.value)}>
          <option value="" disabled>Parça seçin</option>{slots(draft).map((name,i)=><option key={i} value={i}>{name}</option>)}
        </select></label>:<ConfigurationPanel key={slots(draft).length} item={draft} project={project} locked={false} slot={index} select={select}
          apply={next=>{set(next);notify('');}}>
          <div key={index}>
            {(['scale','offset','rotation'] as const).map((key,k)=>{
              const values=part[key]??(k?[0,0,0]:[1,1,1]);
              return <div key={key}><h3>{['Boyutlar (m)','Merkezden kaydırma (m)','Dönüş (°)'][k]}</h3>
                <div className="studio-triple">{[0,2,1].map(i=>{
                  const unit=k?1:part.mesh?.dims[i]??base.size[i];
                  return <label key={i}>{(k?['X','Z','Y']:['Genişlik','Yükseklik','Derinlik'])[i]}
                    <Numeric min={k===0?.0001:k===1?-20:-360} max={k===0?20:k===1?20:360} step={k===2?1:.001}
                      disabled={!unit} value={Number((unit*values[i]).toFixed(5))}
                      onValue={n=>{
                        const v=values.slice();v[i]=n/unit;change({...part,[key]:v});
                      }}/></label>;
                })}</div></div>;
            })}
            <h3>Kenarlar</h3>
            {supportsEdge?<><div className="actions">
              <IconButton icon="edgeRound" label="Kenarları ovalleştir" onClick={()=>change({...part,edge:edge||.18})}/>
              <IconButton icon="edgeSharp" label="Kenarları keskinleştir" onClick={()=>change({...part,edge:0})}/>
              <small>{edge?Math.round(edge*100)+'%':'Keskin'}</small>
            </div>
            <label className="property-row">Yuvarlatma<input type="range" min={0} max={.5} step={.01} value={edge}
              onChange={e=>change({...part,edge:+e.target.value})}/></label></>:<div className="actions">
              <IconButton icon="edgeRound" label="Kenarları ovalleştir" onClick={()=>startTool('bevel')}/>
              <IconButton icon="edgeSharp" label="Kenarları keskinleştir" onClick={()=>startTool('sharp')}/>
              <small>Tek kenar veya tüm ortak kenarlar</small>
            </div>}
            <h3>Yüzey</h3>
            <label className="property-row">Parça rengi<input type="color" value={part.color??base.color} onChange={e=>change({...part,color:e.target.value})}/></label>
            {(['roughness','metalness','opacity'] as const).map((key,i)=><label key={key} className="property-row">
              {['Pürüzlülük','Metaliklik','Opaklık'][i]} · {Math.round((part[key]??base[key])*100)}%
              <input type="range" min={0} max={1} step={.01} value={part[key]??base[key]} onChange={e=>change({...part,[key]:+e.target.value})}/>
            </label>)}
          </div>
        </ConfigurationPanel>}
      </div>
    </div>
    <div className="studio-status" role="status">{message||label+' · '+(apply?'Sahneye uygulayana kadar yalnızca önizleme değişir.':'Katalog düzenlemesi')}</div>
  </dialog></div>;
}
