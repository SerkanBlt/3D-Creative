import {useEffect,useRef,useState} from 'react';
import {siteName,type ModelOrigin} from '../library/modelSites';
import type {Furniture} from '../project/schema';
import type {ModelZip} from '../scene/modelZip';
import {errorText} from './messages';

type Position={x:number;y:number;z:number};
export type Imported=Pick<Furniture,'asset'|'name'|'color'|'w'|'d'|'h'|'origins'>;
export interface ImportOptions{folder?:boolean;page?:string;position?:Position}
interface Pack{name:string;models:string[];zip:ModelZip;options:ImportOptions}

const unreadable='Model okunamadı. Dosya bozuk veya desteklenmiyor.';
// Poly Haven names its archives like sofa_1k.gltf.zip.
const title=(name:string)=>name.replace(/\.zip$/i,'').replace(/\.(glb|gltf|obj|stl)$/i,'');

// One import flow for picked, dropped and downloaded files.
export function useModelImport({revision,full,add,failed}:{revision:number;full:boolean;
  add:(model:Imported,notice?:string,position?:Position)=>void;failed:()=>void}){
  // A glTF waits here until its missing files are selected.
  const waiting=useRef<{main:File;files:File[]}>(undefined);
  const queue=useRef(Promise.resolve()),latest=useRef({revision,full,add,failed});
  latest.current={revision,full,add,failed};
  const [jobs,setJobs]=useState(0),[error,setError]=useState(''),[incomplete,setIncomplete]=useState(false);
  const [pack,setPack]=useState<Pack>();
  const [simplify,setSimplify]=useState(()=>localStorage.getItem('import-simplify')!=='false');

  useEffect(()=>{
    waiting.current=undefined;
    setError('');setIncomplete(false);setPack(undefined);
  },[revision]);

  async function convert(main:File,files:File[],{page,position}:ImportOptions,name?:string){
    const started=latest.current.revision;
    if(latest.current.full)throw Error('Sahnede en fazla 500 öğe olabilir.');
    const {importModel}=await import('../scene/importModel');
    const {model,triangles,pieces}=await importModel(main,files,simplify);
    // Another project was opened in the meantime.
    if(latest.current.revision!==started)return;
    const count=(n:number)=>n.toLocaleString('tr-TR'),shown=name||model.name;
    const origins:ModelOrigin[]|undefined=page?[{url:page,title:shown.slice(0,200)}]:undefined;
    const notice=[page&&shown+' eklendi · '+siteName(page),
      triangles.after<triangles.before&&'Model sadeleştirildi: '+count(triangles.before)+' → '+count(triangles.after)+' üçgen',
      pieces.after<pieces.before&&'Küçük parçalar birleştirildi: '+count(pieces.before)+' → '+count(pieces.after)+' parça'].filter(Boolean).join(' · ');
    latest.current.add({...model,name:shown,...(origins&&{origins})},notice||undefined,position);
  }
  async function read(picked:File[],options:ImportOptions){
    const [{MissingFiles,isModelFile},{isZip,readZip}]=await Promise.all([import('../scene/modelFiles'),import('../scene/modelZip')]);
    const models=options.folder?[]:picked.filter(file=>isModelFile(file)||isZip(file));
    if(models.length>1)throw Error('Tek seferde bir model seçin.');
    if(models[0]&&isZip(models[0])){
      waiting.current=undefined;
      const zip=await readZip(models[0]),name=title(models[0].name);
      if(zip.models.length>1){setPack({name,models:zip.models,zip,options});return;}
      const {main,files}=zip.open(zip.models[0]);
      // Packed models are often called "scene". The name of the ZIP says more.
      await convert(main,files,options,name);
      return;
    }
    const previous=models.length?undefined:waiting.current;
    const main=models[0]??previous?.main;
    if(!main)throw Error('GLB, glTF, OBJ, STL veya ZIP seçin.');
    const files=[...previous?.files??[],...picked];
    waiting.current=undefined;
    try{await convert(main,files,options);}
    catch(cause){
      if(cause instanceof MissingFiles){waiting.current={main,files};setIncomplete(true);}
      throw cause;
    }
  }
  // Downloads can finish together. Models are read one after another to limit memory use.
  function run(job:()=>Promise<void>,inPack=false){
    setJobs(n=>n+1);
    const next=queue.current.then(async()=>{
      setError('');setIncomplete(false);
      try{await job();return true;}
      catch(cause){setError(errorText(cause,unreadable));if(!inPack)latest.current.failed();return false;}
      finally{setJobs(n=>n-1);}
    });
    queue.current=next.then(()=>{});
    return next;
  }
  return {
    busy:jobs>0,error,incomplete,pack,simplify,
    load:(files:File[],options:ImportOptions={})=>run(()=>read(files,options)),
    pick:(path:string)=>run(async()=>{
      if(!pack)return;
      const {main,files}=pack.zip.open(path);
      await convert(main,files,pack.options);
    },true),
    closePack:()=>setPack(undefined),
    changeSimplify(value:boolean){
      setSimplify(value);
      localStorage.setItem('import-simplify',String(value));
    },
  };
}
export type ModelImports=ReturnType<typeof useModelImport>;
