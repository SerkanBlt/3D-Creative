import {addAlpha,packPolyHaven} from './polyhaven';
import {cacheKey,modelUrl,thumbUrl,type LibraryRef} from './sources';

const modelCache='frexi-library-models',thumbCache='frexi-library-thumbs';
const indexKey='frexi-library-index',limitKey='frexi-library-limit';
const megabyte=1024*1024,maxThumbs=3000,retries=5;
export const cacheLimits=[250,500,1000,2000];

export type Progress={phase:'download';loaded:number;total:number}|{phase:'wait';until:number};

// Storage can be missing or full. The library then works without a cache.
const quiet=async<T>(run:()=>Promise<T>)=>{try{return await run();}catch{return undefined;}};
const opened=async(name:string)=>typeof caches==='undefined'?undefined:quiet(()=>caches.open(name));

type Index=Record<string,{size:number;used:number}>;
function readIndex():Index{
  try{return JSON.parse(localStorage.getItem(indexKey)??'{}') as Index;}catch{return {};}
}
function writeIndex(index:Index){try{localStorage.setItem(indexKey,JSON.stringify(index));}catch{/* Only the order of removal is lost. */}}
export function cacheLimit(){
  const saved=Number(localStorage.getItem(limitKey));
  return cacheLimits.includes(saved)?saved:500;
}
export async function setCacheLimit(megabytes:number){
  localStorage.setItem(limitKey,String(megabytes));
  await trim();
}

// Remove the models that were not used for the longest time.
async function trim(keep?:string){
  const cache=await opened(modelCache),index=readIndex();
  let total=Object.values(index).reduce((sum,e)=>sum+e.size,0);
  for(const [key,{size}] of Object.entries(index).sort((a,b)=>a[1].used-b[1].used)){
    if(total<=cacheLimit()*megabyte)break;
    if(key===keep)continue;
    await quiet(async()=>cache?.delete(key));
    delete index[key];
    total-=size;
  }
  writeIndex(index);
}

export async function cacheUsage(){
  const cache=await opened(modelCache),index=readIndex(),known:Index={};
  for(const {url} of await quiet(async()=>cache?.keys())??[]){
    known[url]=index[url]??{size:Number((await cache!.match(url))?.headers.get('content-length'))||0,used:0};
  }
  writeIndex(known);
  return Object.values(known).reduce((sum,e)=>sum+e.size,0);
}
export async function clearCache(){
  if(typeof caches!=='undefined')await Promise.all([modelCache,thumbCache].map(name=>caches.delete(name)));
  localStorage.removeItem(indexKey);
}

// All requests share one pause because the server limits the whole address.
let pausedUntil=0;
export function retryDelay(headers:Headers,attempt:number){
  const after=headers.get('retry-after'),reset=/\bt=(\d+)/.exec(headers.get('ratelimit')??'')?.[1];
  const seconds=after?Number(after)||(Date.parse(after)-Date.now())/1000:Number(reset);
  return Math.min(300,Math.max(1,Number.isFinite(seconds)&&seconds>0?seconds:2**(attempt+1)))*1000;
}
function sleep(time:number,signal?:AbortSignal){
  return new Promise<void>((resolve,reject)=>{
    signal?.throwIfAborted();
    const stop=()=>{clearTimeout(timer);reject(signal!.reason);};
    const timer=setTimeout(()=>{signal?.removeEventListener('abort',stop);resolve();},time);
    signal?.addEventListener('abort',stop,{once:true});
  });
}
async function request(url:string,signal?:AbortSignal,report?:(p:Progress)=>void):Promise<Response>{
  for(let attempt=0;;attempt++){
    while(pausedUntil>Date.now()){
      report?.({phase:'wait',until:pausedUntil});
      await sleep(pausedUntil-Date.now(),signal);
    }
    let response:Response;
    try{response=await fetch(url,{signal,credentials:'omit'});}
    catch(cause){
      signal?.throwIfAborted();
      throw new Error('Model indirilemedi. İnternet bağlantınızı kontrol edin.',{cause});
    }
    if(response.ok)return response;
    await response.body?.cancel();
    if((response.status===429||response.status===503)&&attempt<retries){
      pausedUntil=Math.max(pausedUntil,Date.now()+retryDelay(response.headers,attempt));
      continue;
    }
    // A server can fail for a moment without being busy.
    if(response.status>=500&&attempt<2){
      await sleep(1000*2**attempt,signal);
      continue;
    }
    if(response.status===404)throw new Error('Model sunucuda bulunamadı.',{cause:404});
    throw Error(response.status===429?'Sunucu çok yoğun. Biraz sonra yeniden deneyin.':'Sunucu yanıt vermedi. Kod: '+response.status);
  }
}

async function receive(response:Response,report?:(p:Progress)=>void){
  const total=Number(response.headers.get('content-length'))||0;
  if(!response.body)return response.blob();
  const reader=response.body.getReader(),chunks:Uint8Array<ArrayBuffer>[]=[];
  let loaded=0;
  for(;;){
    const {done,value}=await reader.read();
    if(done)return new Blob(chunks);
    chunks.push(value);
    report?.({phase:'download',loaded:loaded+=value.length,total});
  }
}

async function download(url:string,signal?:AbortSignal,report?:(p:Progress)=>void){
  const response=await request(url,signal,report);
  try{return await receive(response,report);}
  catch(cause){
    signal?.throwIfAborted();
    throw new Error('İndirme yarıda kesildi. Yeniden deneyin.',{cause});
  }
}
// Several files report their progress as one.
async function downloadPolyHaven(ref:LibraryRef,signal?:AbortSignal,report?:(p:Progress)=>void){
  const stop=new AbortController(),parts=new Map<string,number>();
  try{
    return await packPolyHaven(ref,url=>download(url,AbortSignal.any([stop.signal,...signal?[signal]:[]]),p=>{
      if(p.phase==='download'){
        parts.set(url,p.loaded);
        p={...p,loaded:[...parts.values()].reduce((sum,n)=>sum+n,0),total:0};
      }
      report?.(p);
    }),addAlpha);
  }catch(cause){
    // The other files are of no use once one is missing.
    stop.abort();
    throw cause;
  }
}

export async function fetchModel(ref:LibraryRef,signal?:AbortSignal,report?:(p:Progress)=>void):Promise<Blob>{
  const key=cacheKey(ref),cache=await opened(modelCache);
  const hit=await quiet(async()=>(await cache?.match(key))?.blob());
  if(hit){
    writeIndex({...readIndex(),[key]:{size:hit.size,used:Date.now()}});
    return hit;
  }
  report?.({phase:'download',loaded:0,total:0});
  const blob=ref.source==='polyhaven'?await downloadPolyHaven(ref,signal,report):await download(modelUrl(ref),signal,report);
  // A proxy or login page can answer with something else.
  if(await blob.slice(0,4).text()!=='glTF')throw Error('Sunucudan geçerli bir model gelmedi.');
  if(cache&&blob.size<=cacheLimit()*megabyte&&await quiet(async()=>{
    await cache.put(key,new Response(blob,{headers:{'content-type':'model/gltf-binary','content-length':String(blob.size)}}));
    return true;
  })){
    writeIndex({...readIndex(),[key]:{size:blob.size,used:Date.now()}});
    await trim(key);
  }
  return blob;
}
export async function forgetModel(ref:LibraryRef){
  const cache=await opened(modelCache),index=readIndex();
  await quiet(async()=>cache?.delete(cacheKey(ref)));
  delete index[cacheKey(ref)];
  writeIndex(index);
}

let added=0;
export async function fetchThumb(ref:LibraryRef,signal?:AbortSignal):Promise<Blob>{
  // Lighter copies share the picture of the full model.
  const key=cacheKey({...ref,lod:undefined}),cache=await opened(thumbCache);
  const hit=await quiet(async()=>(await cache?.match(key))?.blob());
  if(hit)return hit;
  const blob=await (await request(thumbUrl(ref),signal)).blob();
  await quiet(async()=>{
    await cache?.put(key,new Response(blob,{headers:{'content-type':'image/webp'}}));
    if(!cache||++added%100)return;
    const keys=await cache.keys();
    if(keys.length>maxThumbs)await Promise.all(keys.slice(0,keys.length-maxThumbs+500).map(old=>cache.delete(old)));
  });
  return blob;
}
