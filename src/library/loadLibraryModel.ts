import type {ModelAsset} from '../project/modelAsset';
import type {Furniture} from '../project/schema';
import {cacheKey,type LibraryRef} from './sources';
import {fetchModel,forgetModel,type Progress} from './store';

export type LibraryModel=Pick<Furniture,'asset'|'name'|'color'|'w'|'d'|'h'>&{asset:ModelAsset};
// Copies in the scene share geometry and textures while any of them is still in use.
const loaded=new Map<string,WeakRef<LibraryModel>>();
// Reading two heavy models at once can exhaust the memory of the page.
let queue:Promise<unknown>=Promise.resolve();

export async function loadLibraryModel(ref:LibraryRef,signal?:AbortSignal,report?:(p:Progress|{phase:'import'})=>void):Promise<LibraryModel>{
  const key=cacheKey(ref),known=loaded.get(key)?.deref();
  if(known)return known;
  const blob=await fetchModel(ref,signal,report);
  report?.({phase:'import'});
  const work=queue.then(async()=>{
    signal?.throwIfAborted();
    const {importModel}=await import('../scene/importModel');
    try{return (await importModel(new File([blob],'model.glb'),[],true,true)).model;}
    catch(cause){await forgetModel(ref);throw cause;}
  });
  queue=work.catch(()=>{});
  const model=await work;
  signal?.throwIfAborted();
  loaded.set(key,new WeakRef(model));
  return model;
}
