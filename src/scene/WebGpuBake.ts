/// <reference types="@webgpu/types" />
import {bakeAtlas,type BakeInput} from './bakeAtlas';
import shader from './irradiance.wgsl?raw';

type LightMap={pixels:Uint8Array<ArrayBuffer>;size:number;uv:number[]};
let cache:{key:string;map:LightMap}|undefined;

// A small bilateral filter, restricted to a single tile to prevent edge leaks.
function denoise(src:Uint8Array,atlas:ReturnType<typeof bakeAtlas>){
  const out=new Uint8Array(src);
  const stride=atlas.size*4;
  for(const {x,y,size} of atlas.tiles){
    for(let j=1;j<size-1;j++)for(let i=1;i<size-1;i++){
      const k=(j+y)*stride+4*(x+i);
      let r=0,g=0,b=0,total=0;
      for(let v=-stride;v<=stride;v+=stride)for(let u=-4;u<=4;u+=4){
        const p=k+v+u;
        const delta=(src[p]-src[k]+src[p+1]-src[k+1]+src[p+2]-src[k+2])/90;
        const weight=(v===0?2:1)*(u===0?2:1)/(1+delta*delta);
        r+=src[p]*weight;g+=src[p+1]*weight;b+=src[p+2]*weight;total+=weight;
      }
      out[k]=r/total;out[k+1]=g/total;out[k+2]=b/total;
    }
  }
  return out;
}

export async function webGpuBake(input:BakeInput,signal:AbortSignal,preview:(map:LightMap)=>void){
  signal.throwIfAborted();
  const key=JSON.stringify(input);
  if(cache?.key===key)return cache.map;
  const adapter=await navigator.gpu?.requestAdapter();
  if(!adapter)throw new Error('WebGPU kullanılamıyor. HTTPS ve donanım hızlandırmasını kontrol edin.');
  signal.throwIfAborted();
  const device=await adapter.requestDevice();
  const stop=()=>device.destroy();
  signal.addEventListener('abort',stop);
  try{
    signal.throwIfAborted();
    const module=device.createShaderModule({code:shader});
    const pipeline=await device.createComputePipelineAsync({layout:'auto',compute:{module,entryPoint:'main'}});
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
      const count=blocks.length/4;
      // Bound dispatch time and let the viewport render between batches.
      for(let start=0;start<count;start+=512){
        signal.throwIfAborted();
        ints[8]=start;
        device.queue.writeBuffer(params,0,values);
        const encoder=device.createCommandEncoder();
        const pass=encoder.beginComputePass();
        pass.setPipeline(pipeline);
        pass.setBindGroup(0,bind);
        pass.dispatchWorkgroups(Math.min(512,count-start));
        pass.end();
        device.queue.submit([encoder.finish()]);
        await device.queue.onSubmittedWorkDone();
      }
      signal.throwIfAborted();
      const copy=device.createCommandEncoder();
      copy.copyBufferToBuffer(output,0,read,0,bytes);
      device.queue.submit([copy.finish()]);
      await read.mapAsync(GPUMapMode.READ);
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
