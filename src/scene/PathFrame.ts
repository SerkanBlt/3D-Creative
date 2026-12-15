import {MeshPhysicalNodeMaterial,AgXToneMapping,Color,DataTexture,HalfFloatType,Mesh,MeshBasicNodeMaterial,QuadMesh,RenderTarget,
  Scene,SRGBColorSpace,StorageTexture,UnsignedByteType,type Camera,type DirectionalLight,type Group,type Texture,type WebGPURenderer} from 'three/webgpu';
import {fwidth,uniform,mrt,output,materialColor,normalWorld,positionView,vec4,vec3,texture,renderOutput,metalness} from 'three/tsl';
import {transportScene} from './transport';
import shader from './transport.wgsl?raw';
import {Wavelet} from './Wavelet';
import type {PhotoSettings} from './PhotoRenderer';

export type OutputPass='PNG'|'Beauty'|'Albedo'|'Normal'|'Depth'|'AO';
type ExportJob={edge:number;pass:OutputPass;update:(n:number)=>void};
const pipelines=new WeakMap<GPUDevice,Promise<GPUComputePipeline>>();

async function save(renderer:WebGPURenderer,target:RenderTarget,pass:OutputPass,signal:AbortSignal){
  const {width:w,height:h}=target;
  const raw=await renderer.readRenderTargetPixelsAsync(target,0,0,w,h) as Uint16Array|Uint8Array;
  signal.throwIfAborted();
  const png=pass==='PNG',stride=raw.length/h;
  let blob:Blob;
  if(png){
    const canvas=document.createElement('canvas');
    canvas.width=w;canvas.height=h;
    const ctx=canvas.getContext('2d')!,pixels=ctx.createImageData(w,h);
    for(let y=0;y<h;y++)pixels.data.set(raw.subarray(y*stride,y*stride+w*4),y*w*4);
    ctx.putImageData(pixels,0,0);
    blob=await new Promise<Blob>((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(Error('PNG'))));
  }else{
    const pixels=new Uint16Array(w*h*4);
    for(let y=0;y<h;y++)pixels.set(raw.subarray(y*stride,y*stride+w*4),(h-1-y)*w*4);
    const image=new DataTexture(pixels,w,h,undefined,HalfFloatType);
    const {EXRExporter}=await import('three/addons/exporters/EXRExporter.js');
    const bytes=await new EXRExporter().parse(image);
    blob=new Blob([new Uint8Array(bytes)],{type:'image/x-exr'});
    image.dispose();
  }
  signal.throwIfAborted();
  const a=document.createElement('a');
  a.href=URL.createObjectURL(blob);
  a.download='Orbe-'+pass+(png?'.png':'.exr');
  a.click();
  window.setTimeout(()=>URL.revokeObjectURL(a.href),30000);
}

export async function pathFrame(renderer:WebGPURenderer,plan:Group,camera:Camera,sun:DirectionalLight,env:Texture,
  settings:PhotoSettings,signal:AbortSignal,job?:ExportJob,preview?:Texture){
  const backend=renderer.backend as unknown as {device:GPUDevice;get(t:Texture):{texture:GPUTexture}};
  const {device}=backend,canvas=renderer.domElement;
  if(!job)delete canvas.dataset.samples;
  if(!device)throw Error('WebGPU gerekli');
  const scale=job?job.edge/Math.max(canvas.width,canvas.height):1;
  const w=Math.max(1,Math.round(canvas.width*scale)),h=Math.max(1,Math.round(canvas.height*scale));
  const pass=job?.pass??'Beauty',view=camera.clone(),scene=new Scene(),sunCopy=sun.clone();
  const tracing=pass==='Beauty'||pass==='PNG'||pass==='AO';
  if(tracing && w*h*16>device.limits.maxStorageBufferBindingSize)throw Error('GPU bellek sınırı');
  sunCopy.shadow.autoUpdate=true;
  const glass=new Set<import("three/webgpu").MeshPhysicalNodeMaterial>();
  scene.add(sunCopy,sunCopy.target);
  scene.environment=env;
  scene.environmentIntensity=.12;
  for(const child of plan.children){
    if(!(child instanceof Mesh)||!child.visible)continue;
    // The live transmissive material reads a shared viewport texture. An
    // independent MRT snapshot must not resize it during an export.
    let surface=child.material;
    if(surface.transmission){
      surface=new MeshPhysicalNodeMaterial({transparent:true,depthWrite:false,
        opacity:1-surface.transmission,color:surface.color,roughness:surface.roughness,ior:surface.ior});
      glass.add(surface);
    }
    const m=new Mesh(child.geometry,surface);
    m.userData.portal=child.userData.portal;
    m.castShadow=!child.material.transparent;
    m.receiveShadow=true;
    m.matrixAutoUpdate=false;
    m.matrix.copy(child.matrixWorld);
    scene.add(m);
  }
  scene.updateMatrixWorld(true);
  const target=new RenderTarget(w,h,{count:4,type:HalfFloatType});
  const [direct,base,guide,depth]=target.textures;
  direct.name='output';base.name='base';guide.name='guide';depth.name='depthParts';
  const light=new StorageTexture(w,h),ao=new StorageTexture(w,h);
  light.generateMipmaps=ao.generateMipmaps=false;
  light.type=ao.type=HalfFloatType;
  const buffers:GPUBuffer[]=[];
  const material=new MeshBasicNodeMaterial({depthWrite:false,depthTest:false});
  const quad=new QuadMesh(material);
  const final=job?new RenderTarget(w,h,{type:pass==='PNG'?UnsignedByteType:HalfFloatType}):null;
  let filter:Wavelet|undefined;
  try{
    const old=renderer.getClearColor(Object.assign(new Color(),{a:1}) as Parameters<WebGPURenderer["getClearColor"]>[0]),alpha=renderer.getClearAlpha();
    try{
      renderer.setClearColor(0,0);
      renderer.setRenderTarget(target);
      // Splitting into eighths of a metre avoids millimetre-scale self intersections
      // caused by reconstructing rays from a single half-float depth.
      const distance=positionView.z.negate().mul(8);
      renderer.setMRT(mrt({output,base:vec4(vec4(materialColor).rgb,metalness),
        guide:vec4(normalWorld,positionView.z.negate()),depthParts:vec4(distance.floor(),distance.fract(),0,1)}));
      renderer.render(scene,view);
    }finally{
      renderer.setMRT(null);renderer.setRenderTarget(null);renderer.setClearColor(old,alpha);
    }
    const strength=uniform(0);
    const show=(samples:number)=>{

      try{
        const indirect=filter?.run(renderer,light,samples)??light;
        if(!material.fragmentNode){
          const a=texture(base),g=texture(guide),d=texture(direct);
          const color=d.rgb.add(texture(indirect).rgb.mul(a.rgb).mul(a.a.oneMinus()));
          const beauty=vec4(g.xyz.dot(g.xyz).greaterThan(.5).select(color,vec3(.025)),1);
          // Keep MSAA silhouettes and the scene background intact. Replace
          // the preview's diffuse fill with the measured indirect lighting.
          const live=texture(preview??direct).rgb;
          const bounce=texture(indirect).rgb.sub(vec3(.22,.24,.27)).mul(a.rgb).mul(a.a.oneMinus());
          // Avoid applying single-sample guide data over resolved silhouette pixels.
          const edge=fwidth(g.xyz).length().add(fwidth(g.a).div(g.a.max(.1)).mul(5)).saturate();
          const lit=live.add(bounce.mul(edge.oneMinus()).mul(strength).mul(.78)).max(live.mul(.4));
          material.fragmentNode=preview?vec4(g.xyz.dot(g.xyz).greaterThan(.8).select(lit,live),1):
            pass==='Albedo'?vec4(a.rgb,1):pass==='Normal'?vec4(g.xyz,1):
            pass==='Depth'?vec4(vec3(g.a),1):pass==='AO'?texture(ao):
            pass==='PNG'?renderOutput(beauty,AgXToneMapping,SRGBColorSpace):beauty;
        }
        renderer.setRenderTarget(final);
        quad.render(renderer);
      }finally{renderer.setRenderTarget(null);}
    };
    if(tracing){
      if(!pipelines.has(device))pipelines.set(device,device.createComputePipelineAsync({
        layout:'auto',compute:{module:device.createShaderModule({code:shader}),entryPoint:'main'}}));
      const pipeline=await pipelines.get(device)!;
      signal.throwIfAborted();
      const data=transportScene(scene);
      const buffer=(size:number,usage:number,values?:Float32Array)=>{
        if(size>device.limits.maxStorageBufferBindingSize)throw Error('GPU bellek sınırı');
        const buffer=device.createBuffer({size,usage,mappedAtCreation:!!values});
        buffers.push(buffer);
        if(values){new Float32Array(buffer.getMappedRange()).set(values);buffer.unmap();}
        return {buffer};
      };
      const storage=GPUBufferUsage.STORAGE;
      const params=buffer(176,GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST);
      const gpu=(t:Texture)=>backend.get(t).texture.createView({baseMipLevel:0,mipLevelCount:1});
      renderer.initTexture(env);renderer.initTexture(light);renderer.initTexture(ao);
      const resources=[...[data.faces,data.nodes,data.portals].map(v=>buffer(v.byteLength,storage,v)),
        params,gpu(guide),gpu(env),buffer(w*h*16,storage),gpu(light),gpu(ao),gpu(depth),
        buffer(data.local.byteLength,storage,data.local),buffer(data.instances.byteLength,storage,data.instances)];
      const bindings=device.createBindGroup({layout:pipeline.getBindGroupLayout(0),
        entries:resources.map((resource,binding)=>({binding,resource}))});
      const values=new Float32Array(44),ints=new Uint32Array(values.buffer);
      view.matrixWorld.toArray(values);
      view.projectionMatrixInverse.toArray(values,16);
      sunCopy.position.clone().sub(sunCopy.target.position).normalize().toArray(values,32);
      sunCopy.color.clone().multiplyScalar(sunCopy.intensity).toArray(values,36);
      values[39]=settings.sky==='file'?1:.65;
      ints[41]=pass==='AO'?1:settings.bounces;ints[42]=data.count;
      if(settings.denoise&&pass!=='AO')filter=new Wavelet(w,h,light,guide,base);
      const rows=8*Math.max(1,Math.floor(65536/(8*w)));
      for(let frame=0;frame<settings.samples;frame++){
        ints[40]=frame;
        for(let start=0;start<h;start+=rows){
          signal.throwIfAborted();
          ints[43]=start;
          device.queue.writeBuffer(params.buffer,0,values);
          const encoder=device.createCommandEncoder(),compute=encoder.beginComputePass();
          compute.setPipeline(pipeline);compute.setBindGroup(0,bindings);
          compute.dispatchWorkgroups(Math.ceil(w/8),Math.ceil(Math.min(rows,h-start)/8));
          compute.end();device.queue.submit([encoder.finish()]);
          await device.queue.onSubmittedWorkDone();
        }
        signal.throwIfAborted();
        job?.update(frame+1);
        // Accumulate off screen. Present one stable result instead of flashing
        // noisy intermediate frames over an already antialiased viewport.
        if(!job && frame+1===settings.samples){
          show(frame+1);
          const start=performance.now();
          do{
            const now=await new Promise<number>(resolve=>requestAnimationFrame(resolve));
            signal.throwIfAborted();
            const t=Math.max(0,Math.min(1,(now-start)/220));
            strength.value=t*t*(3-2*t);
            quad.render(renderer);
          }while(strength.value<1);
          canvas.dataset.samples=String(frame+1);
        }
      }
    }
    if(job&&final){show(settings.samples);await save(renderer,final,pass,signal);}
  }finally{
    glass.forEach(m=>m.dispose());
    buffers.forEach(b=>b.destroy());
    filter?.dispose();material.dispose();final?.dispose();target.dispose();light.dispose();ao.dispose();sunCopy.dispose();
  }
}
