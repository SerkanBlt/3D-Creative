/// <reference types="@webgpu/types" />
import {bakeAtlas,type BakeInput} from './bakeAtlas';
import shader from './irradiance.wgsl?raw';

type LightMap={pixels:Uint8Array<ArrayBuffer>;size:number;uv:number[]};
let cache:{key:string;map:LightMap}|undefined;

// A small bilateral filter, restricted to a single tile to prevent edge leaks.
function denoise(src:Uint8Array,atlas:ReturnType<typeof bakeAtlas>){
  const out=new Uint8Array(src);
  const stride=atlas.size*4;
  for(const {id,x,y,size,detail} of atlas.tiles){
    if(detail)continue;
    const radius=atlas.faces[id*16+15] ? 2 : 1;
    for(let j=1;j<size-1;j++)for(let i=1;i<size-1;i++){
      const k=(j+y)*stride+4*(x+i);
      let r=0,g=0,b=0,total=0;
      for(let v=-radius;v<=radius;v++)for(let u=-radius;u<=radius;u++){
        if(i+u<0 || j+v<0 || i+u>=size || j+v>=size)continue;
        const p=k+v*stride+u*4;
        const delta=(src[p]-src[k]+src[p+1]-src[k+1]+src[p+2]-src[k+2])/90;
        const weight=(radius+1-Math.abs(v))*(radius+1-Math.abs(u))/(1+delta*delta);
        r+=src[p]*weight;g+=src[p+1]*weight;b+=src[p+2]*weight;total+=weight;
      }
      out[k]=r/total;out[k+1]=g/total;out[k+2]=b/total;
    }
  }
  return out;
}

export async function webGpuBake(input:BakeInput,signal:AbortSignal,preview:(map:LightMap)=>void,
  progress:(label:string)=>void){
  signal.throwIfAborted();
  const key=JSON.stringify(input);
  if(cache?.key===key)return cache.map;
  progress('GPU aranıyor');
  const adapter=await navigator.gpu?.requestAdapter();
  if(!adapter)throw new Error('WebGPU kullanılamıyor. HTTPS ve donanım hızlandırmasını kontrol edin.');
  signal.throwIfAborted();
  progress('GPU başlatılıyor');
  const device=await adapter.requestDevice();
  let stopped=false;
  const stop=()=>{
    if(stopped)return;
    stopped=true;
    device.destroy();
  };
  const lost=device.lost.then(()=>{if(!stopped)throw new Error('WebGPU bağlantısı kesildi.');});
  const wait=async<T>(work:Promise<T>)=>{
    const result=await Promise.race([work,lost]);
    signal.throwIfAborted();
    return result as T;
  };
  signal.addEventListener('abort',stop);
  try{
    signal.throwIfAborted();
    progress('Işık hesabı hazırlanıyor');
    const module=device.createShaderModule({code:shader});
    const pipeline=await wait(device.createComputePipelineAsync({layout:'auto',compute:{module,entryPoint:'main'}}));
    signal.throwIfAborted();
    const atlas=bakeAtlas(input);
    const {size,uv,faces,nodes,blocks}=atlas;
    const storage=(data:Float32Array|Uint32Array)=>{
      const buffer=device.createBuffer({size:data.byteLength,usage:GPUBufferUsage.STORAGE,mappedAtCreation:true});
      new Uint8Array(buffer.getMappedRange()).set(new Uint8Array(data.buffer));
      buffer.unmap();
      return buffer;
    };
    const bytes=size*size*4;
    const output=device.createBuffer({size:bytes,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_SRC});
    const read=device.createBuffer({size:bytes,usage:GPUBufferUsage.MAP_READ|GPUBufferUsage.COPY_DST});
    const params=device.createBuffer({size:48,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST});
    const values=new Float32Array(12);
    values.set(input.direction);
    values.set(input.sun.map(c=>c*input.energy/Math.PI),4);
    const ints=new Uint32Array(values.buffer);
    ints[3]=size;
    const bind=device.createBindGroup({layout:pipeline.getBindGroupLayout(0),
      entries:[storage(faces),storage(nodes),storage(blocks),output,params]
        .map((buffer,binding)=>({binding,resource:{buffer}}))});

    async function render(samples:number){
      ints[7]=samples;
      const count=atlas.groupCount;
      // Keep individual dispatches small, but overlap GPU work with the
      // host round trip. Queue writes are ordered before their own dispatch.
      const limit=samples===4?128:64;
      const stage=samples===4?'Önizleme':'Işık hesaplanıyor';
      let batch=32;
      let depth=1;
      progress(stage+' · %0');
      for(let start=0;start<count;){
        signal.throwIfAborted();
        const began=performance.now();
        for(let job=0;job<depth && start<count;job++){
          ints[8]=start;
          device.queue.writeBuffer(params,0,values);
          const encoder=device.createCommandEncoder();
          const pass=encoder.beginComputePass();
          pass.setPipeline(pipeline);
          pass.setBindGroup(0,bind);
          const groups=Math.min(batch,count-start);
          pass.dispatchWorkgroups(groups);
          pass.end();
          device.queue.submit([encoder.finish()]);
          start+=groups;
        }
        await wait(device.queue.onSubmittedWorkDone());
        progress(stage+' · %'+Math.floor(100*start/count));
        const elapsed=performance.now()-began;
        if(elapsed>120){
          if(depth>1)depth--;
          else batch=Math.max(1,batch>>1);
        }else if(elapsed<65){
          if(batch<limit)batch=Math.min(limit,batch*2);
          else depth=Math.min(4,depth+1);
        }
      }
      signal.throwIfAborted();
      progress('Işık dokusu aktarılıyor');
      const copy=device.createCommandEncoder();
      copy.copyBufferToBuffer(output,0,read,0,bytes);
      device.queue.submit([copy.finish()]);
      await wait(read.mapAsync(GPUMapMode.READ));
      const pixels=denoise(new Uint8Array(read.getMappedRange()),atlas);
      read.unmap();
      if(!pixels.some((v,i)=>i%4===3 && v===255))throw new Error('WebGPU ışık haritası oluşturulamadı.');
      return {pixels,size,uv};
    }
    preview(await render(4));
    const map=await render(24);
    signal.throwIfAborted();
    cache={key,map};
    return map;
  }finally{
    signal.removeEventListener('abort',stop);
    stop();
  }
}
