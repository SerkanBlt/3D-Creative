/// <reference types="@webgpu/types" />
import {bakeAtlas,bakeFaceMask,type BakeInput} from './bakeAtlas';
import shader from './irradiance.wgsl?raw';

type LightMap={pixels:Uint8Array<ArrayBuffer>;size:number;uv:number[]};
let cache:{input:BakeInput;map:LightMap}|undefined;
function same(a:unknown,b:unknown):boolean{
  if(typeof a!=='object'||typeof b!=='object'||!a||!b)return a===b;
  const keys=Object.keys(a);
  if(Array.isArray(a)&&Array.isArray(b)){
    if(a.length!==b.length)return false;
    for(let i=0;i<a.length;i++)if(a[i]!==b[i]&&!same(a[i],b[i]))return false;
    return true;
  }
  return keys.length===Object.keys(b).length&&keys.every(k=>same(a[k as keyof typeof a],b[k as keyof typeof b]));
}

import {DataTexture,MeshBasicNodeMaterial,QuadMesh,RenderTarget} from 'three/webgpu';
import {Fn,texture,uv,uniform,vec2,vec3,vec4,float} from 'three/tsl';
import {viewportRenderer} from './viewportRenderer';

// Atlas UVs on opposite sides of a seam can be neighbours in texture space.
// Reject taps outside the exact face, including taps on unallocated texels.
async function denoise(pixels:Uint8Array<ArrayBuffer>,atlas:ReturnType<typeof bakeAtlas>){
  const {size}=atlas;
  const ids=bakeFaceMask(atlas);
  const renderer=viewportRenderer();
  const input=new DataTexture(pixels,size,size);
  const faces=new DataTexture(new Uint8Array(ids.buffer),size,size);
  faces.needsUpdate=input.needsUpdate=true;
  const targets=[0,1].map(()=>new RenderTarget(size,size,{depthBuffer:false}));
  const material=new MeshBasicNodeMaterial({depthTest:false,depthWrite:false});
  const quad=new QuadMesh(material);
  const source=texture(input),mask=texture(faces),step=uniform(1);
  material.fragmentNode=Fn(()=>{
    const p=uv(),id=mask.sample(p).toVar(),center=source.sample(p).toVar();
    const sum=vec3(0).toVar(),weights=float(0).toVar();
    const kernel=[1,4,6,4,1];
    for(let y=-2;y<=2;y++)for(let x=-2;x<=2;x++){
      const q=p.add(vec2(x/size,y/size).mul(step)).toVar();
      const s=source.sample(q).toVar();
      const diff=s.rgb.sub(center.rgb);
      const same=mask.sample(q).sub(id).length().lessThan(.001);
      const weight=same.select(diff.dot(diff).mul(-24).exp().mul(kernel[x+2]*kernel[y+2]),0).toVar();
      sum.addAssign(s.rgb.mul(weight));
      weights.addAssign(weight);
    }
    return vec4(sum.div(weights.max(.00001)),center.a);
  })();
  try{
    for(let i=0;i<2;i++){
      step.value=1<<i;
      renderer.setRenderTarget(targets[i]);
      quad.render(renderer);
      source.value=targets[i].texture;
    }
    renderer.setRenderTarget(null);
    const result=await renderer.readRenderTargetPixelsAsync(targets[1],0,0,size,size);
    return new Uint8Array(result as Uint8Array);
  }finally{
    renderer.setRenderTarget(null);
    input.dispose();faces.dispose();material.dispose();targets.forEach(t=>t.dispose());
  }
}

export async function webGpuBake(input:BakeInput,signal:AbortSignal,preview:((map:LightMap)=>void)|undefined,
  progress:(label:string)=>void){
  signal.throwIfAborted();
  if(cache&&same(cache.input,input))return cache.map;
  progress('GPU aranıyor');
  const adapter=await navigator.gpu?.requestAdapter();
  if(!adapter)throw new Error('WebGPU kullanılamıyor. HTTPS ve donanım hızlandırmasını kontrol edin.');
  signal.throwIfAborted();
  progress('GPU başlatılıyor');
  const device=await adapter.requestDevice({requiredLimits:{
    // Default limits hold about two million triangles.
    maxBufferSize:adapter.limits?.maxBufferSize,maxStorageBufferBindingSize:adapter.limits?.maxStorageBufferBindingSize}});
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
      const raw=new Uint8Array(read.getMappedRange()).slice();
      read.unmap();
      const pixels=await wait(denoise(raw,atlas));
      if(!pixels.some((v,i)=>i%4===3 && v===255))throw new Error('WebGPU ışık haritası oluşturulamadı.');
      return {pixels,size,uv};
    }
    preview?.(await render(4));
    const map=await render(24);
    signal.throwIfAborted();
    cache={input,map};
    return map;
  }finally{
    signal.removeEventListener('abort',stop);
    stop();
  }
}
