import {useEffect,useRef,useState} from 'react';
import type {ModelAsset} from '../project/modelAsset';
import type {Furniture,Project} from '../project/schema';
import {cacheKey,type LibraryRef} from '../library/sources';
import type {Progress} from '../library/store';
import {errorText} from './messages';

type Position={x:number;y:number;z:number};
export interface Download{id:number;model:LibraryRef;position?:Position;progress?:Progress|{phase:'import'};error?:string}
type Add=Pick<Furniture,'asset'|'library'|'name'|'color'|'w'|'d'|'h'>;
const parallel=4;
const load=async(...args:Parameters<typeof import('../library/loadLibraryModel').loadLibraryModel>)=>
  (await import('../library/loadLibraryModel')).loadLibraryModel(...args);

// Downloads models that the user adds, and those that an opened project refers to.
export function useLibraryModels(project:Project,revision:number,add:(imported:Add,position?:Position)=>void,hydrate:(assets:Map<string,ModelAsset>)=>void){
  const [downloads,setDownloads]=useState<Download[]>([]);
  const adding=useRef(new Map<number,AbortController>()),nextId=useRef(0);
  const change=(id:number,fields:Partial<Download>)=>setDownloads(list=>list.map(d=>d.id===id?{...d,...fields}:d));
  const drop=(id:number)=>{
    adding.current.get(id)?.abort();
    adding.current.delete(id);
    setDownloads(list=>list.filter(d=>d.id!==id));
  };
  async function run({id,model,position}:Download){
    const controller=new AbortController();
    adding.current.set(id,controller);
    try{
      const {asset,name:_,...size}=await load(model,controller.signal,progress=>change(id,{progress}));
      if(controller.signal.aborted)return;
      drop(id);
      add({...size,name:model.title,asset,library:model},position);
    }catch(cause){
      if(!controller.signal.aborted)change(id,{progress:undefined,error:errorText(cause,'Model açılamadı.')});
    }
  }
  const start=({source,id:model,revision:commit,lod,title}:LibraryRef,position?:Position)=>{
    const download={id:nextId.current++,model:{source,id:model,revision:commit,...(lod&&{lod}),title},position};
    setDownloads(list=>[...list,download]);
    void run(download);
  };
  const retry=(download:Download)=>{change(download.id,{error:undefined});void run(download);};
  // A model must not arrive in a project that was opened afterwards.
  useEffect(()=>()=>{
    for(const controller of adding.current.values())controller.abort();
    adding.current.clear();
    setDownloads([]);
  },[revision]);

  const missing=new Map(project.objects.flatMap(item=>item.library&&!item.asset?[[cacheKey(item.library),item.library] as const]:[]));
  const wanted=[...missing.keys()].sort().join('\n');
  const [failed,setFailed]=useState<Record<string,string>>({});
  const active=useRef(new Map<string,AbortController>());
  const latest=useRef(hydrate);
  latest.current=hydrate;
  const ready=useRef(new Map<string,ModelAsset>()),timer=useRef<number>(undefined);
  useEffect(()=>{
    for(const [key,controller] of active.current)if(!missing.has(key)){controller.abort();active.current.delete(key);}
    const waiting=[...missing].filter(([key])=>!active.current.has(key)&&!failed[key]&&!ready.current.has(key));
    // Every update rebuilds the scene, so models that arrive together are shown together.
    const flush=()=>{
      timer.current=undefined;
      const assets=ready.current;
      ready.current=new Map();
      if(assets.size)latest.current(assets);
    };
    const next=async():Promise<void>=>{
      const entry=waiting.shift();
      if(!entry)return;
      const [key,ref]=entry,controller=active.current.get(key)!;
      if(!controller.signal.aborted)try{
        const {asset}=await load(ref,controller.signal);
        ready.current.set(key,asset);
        timer.current??=window.setTimeout(flush,600);
      }catch(cause){
        if(!controller.signal.aborted)setFailed(errors=>({...errors,[key]:errorText(cause,'Model açılamadı.')}));
      }
      if(active.current.get(key)===controller)active.current.delete(key);
      return next();
    };
    for(const [key] of waiting)active.current.set(key,new AbortController());
    for(let i=0;i<parallel;i++)void next();
  },[wanted,failed]);
  useEffect(()=>()=>{
    for(const controller of active.current.values())controller.abort();
    active.current.clear();
    clearTimeout(timer.current);
    timer.current=undefined;
  },[]);
  const problems=[...missing.keys()].flatMap(key=>failed[key]??[]);
  return {downloads,start,cancel:drop,retry,
    missing:missing.size,failed:problems.length,problem:problems[0],retryMissing:()=>setFailed({})};
}
