import {
  Color, DataTexture, EquirectangularReflectionMapping, LinearFilter, Mesh, MeshBasicMaterial,
  NeutralToneMapping, Scene, Vector2, type Camera, type DirectionalLight, type Group, type WebGLRenderer,
} from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { DenoiseMaterial, GradientEquirectTexture, WebGLPathTracer } from 'three-gpu-pathtracer';

export interface PhotoSettings {
  samples:number;
  bounces:number;
  scale:number;
  exposure:number;
  denoise:boolean;
  sky:'day'|'studio'|'warm'|'file';
  hdr?:File;
}
export interface PhotoProgress {
  label:string;
  samples:number;
  exporting:boolean;
  error?:boolean;
}

export class PhotoRenderer {
  private tracer?:WebGLPathTracer;
  private readonly clean=new DenoiseMaterial({sigma:2,kSigma:1.5,threshold:.32});
  private readonly raw=new MeshBasicMaterial({depthTest:false,depthWrite:false});
  private readonly quad=new FullScreenQuad(this.raw);
  private environment?:DataTexture;
  private sky?:PhotoSettings['sky'];
  private file?:File;
  private timer=0;
  private frame=0;
  private revision=0;
  private last='';
  private shaderError=false;

  constructor(private renderer:WebGLRenderer,private report:(p:PhotoProgress)=>void){}

  private status(label:string,samples=0,exporting=false,error=false){
    const key=[label,samples,exporting,error].join();
    if(key===this.last)return;
    this.last=key;
    this.report({label,samples,exporting,error});
  }

  stop(){
    clearTimeout(this.timer);
    cancelAnimationFrame(this.frame);
    this.revision++;
  }

  private async lighting(settings:PhotoSettings,id:number){
    const {sky,hdr}=settings;
    if(this.environment && this.sky===sky && this.file===hdr)return;
    let texture:DataTexture;
    if(sky==='file' && hdr){
      if(hdr.size>64*1024*1024)throw Error('HDRI dosyası 64 MB sınırını aşıyor.');
      const bytes=await hdr.arrayBuffer();
      if(id!==this.revision)return;
      const header=new TextDecoder().decode(bytes.slice(0,4096));
      const dims=header.match(/-Y\s+(\d+)\s+\+X\s+(\d+)/);
      if(!dims || +dims[1]>4096 || +dims[2]>8192)throw Error('Geçerli bir HDR dosyası seçin (en fazla 8192 × 4096).');
      let data;
      try{data=new HDRLoader().parse(bytes);}
      catch{throw Error('HDRI okunamadı. Başka bir .hdr dosyası seçin.');}
      texture=new DataTexture(data.data,data.width,data.height,undefined,data.type);
      texture.flipY=true;
      texture.minFilter=texture.magFilter=LinearFilter;
      texture.needsUpdate=true;
    }else{
      const gradient=new GradientEquirectTexture(256);
      gradient.topColor.set(sky==='warm'?'#ffd9af':sky==='studio'?'#ffffff':'#deedff');
      gradient.bottomColor.set(sky==='warm'?'#80624a':sky==='studio'?'#ababab':'#989389');
      gradient.exponent=1;
      gradient.update();
      texture=gradient;
    }
    texture.mapping=EquirectangularReflectionMapping;
    this.environment?.dispose();
    this.environment=texture;
    this.sky=sky;
    this.file=hdr;
  }

  schedule(plan:Group|undefined,camera:Camera,sun:DirectionalLight,background:Scene['background'],
    settings:PhotoSettings,edge=0,lens=false){
    this.stop();
    const id=this.revision;
    if(lens){this.status('Oda merceğinde hızlı önizleme');return;}
    if(!plan?.children.length){this.status('Sahneye bir öğe ekleyin');return;}
    const renderer=this.renderer;
    if(!renderer.extensions.has('EXT_color_buffer_float')){
      this.status('GPU desteklemiyor · hızlı önizleme',0,false,true);
      return;
    }
    this.status(edge?'PNG hazırlanıyor':'Hızlı önizleme',0,!!edge);
    const failed=(cause:unknown)=>{
      if(id!==this.revision)return;
      console.error('Photorealistic',cause);
      const message=cause instanceof Error && /HDR|GPU/.test(cause.message)?cause.message:'Render tamamlanamadı. Kaliteyi düşürün.';
      this.status(message,0,false,true);
    };
    const start=async()=>{
      await this.lighting(settings,id);
      if(id!==this.revision)return;
      const scene=new Scene();
      scene.environment=this.environment!;
      scene.environmentIntensity=settings.sky==='file'?1:.65;
      scene.background=background instanceof Color?background.clone():new Color('#2c2c2c');
      const light=sun.clone();
      light.target.position.copy(sun.target.position);
      scene.add(light,light.target);
      // World transforms include the last rendered animation pose. Omit helper lines and grid.
      for(const child of plan!.children){
        if(!(child instanceof Mesh) || !child.visible)continue;
        const mesh=new Mesh(child.geometry,child.material);
        mesh.matrixAutoUpdate=false;
        mesh.matrix.copy(child.matrixWorld);
        scene.add(mesh);
      }
      if(!scene.children.some(object=>object instanceof Mesh)){this.status('Görünür bir öğe seçin');return;}
      const tracer=this.tracer??=new WebGLPathTracer(renderer);
      tracer.renderToCanvas=false;
      tracer.renderDelay=0;
      tracer.textureSize.setScalar(edge?1024:512);
      tracer.bounces=settings.bounces;
      tracer.transmissiveBounces=6;
      tracer.filterGlossyFactor=.5;
      const size=renderer.getDrawingBufferSize(new Vector2());
      const longest=Math.max(size.x,size.y);
      tracer.renderScale=edge?(edge+.001)/longest:Math.min(settings.scale,1920/longest);
      const tiles=Math.max(1,Math.ceil(longest*tracer.renderScale/640));
      tracer.tiles.setScalar(tiles);
      tracer.setScene(scene,camera);
      this.status('GPU hazırlanıyor',0,!!edge);
      const started=performance.now();
      let shown=0;
      const tick=()=>{
        if(id!==this.revision)return;
        const previous=renderer.debug.onShaderError;
        try{
          renderer.debug.onShaderError=()=>{this.shaderError=true;};
          tracer.renderSample();
          if(this.shaderError || renderer.getContext().isContextLost())throw Error('GPU işlemi başarısız. Hızlı önizleme kullanılıyor.');
          const n=Math.floor(tracer.samples+1e-6);
          if(!n && performance.now()-started>5000)this.status('İlk örnek hazırlanıyor',0,!!edge);
          if(n>shown){
            shown=n;
            const done=n>=settings.samples;
            this.present(tracer,settings,done && !!edge,id);
            if(!done || !edge)this.status(done?'Hazır':edge?'PNG işleniyor':'Örnekleniyor',n,!!edge);
            if(done)return;
          }
          this.frame=requestAnimationFrame(tick);
        }catch(e){failed(e);}
        finally{renderer.debug.onShaderError=previous;}
      };
      this.frame=requestAnimationFrame(tick);
    };
    this.timer=window.setTimeout(()=>start().catch(failed),edge?0:350);
  }

  private present(tracer:WebGLPathTracer,settings:PhotoSettings,save:boolean,id:number){
    const r=this.renderer;
    const old=r.toneMapping,exposure=r.toneMappingExposure;
    const size=r.getSize(new Vector2()),ratio=r.getPixelRatio();
    const target=tracer.target;
    // Narrow the filter as the noise floor falls, preserving fine material detail.
    this.clean.threshold=Math.max(.08,Math.min(.42,2.6/Math.sqrt(tracer.samples)));
    const material=settings.denoise?this.clean:this.raw;
    if(!material.map)material.needsUpdate=true;
    material.map=target.texture;
    this.quad.material=material;
    try{
      r.toneMapping=NeutralToneMapping;
      r.toneMappingExposure=settings.exposure;
      r.setRenderTarget(null);
      if(save){
        r.setDrawingBufferSize(target.width,target.height,1);
        this.quad.render(r);
        r.domElement.toBlob(blob=>{
          if(id!==this.revision)return;
          if(!blob){this.status('PNG oluşturulamadı',0,false,true);return;}
          const a=document.createElement('a');
          a.download='3D-Creative-'+target.width+'x'+target.height+'.png';
          a.href=URL.createObjectURL(blob);
          a.click();
          window.setTimeout(()=>URL.revokeObjectURL(a.href),30000);
          this.status('PNG hazır',settings.samples);
        },'image/png');
      }
    }finally{
      if(save)r.setDrawingBufferSize(size.x,size.y,ratio);
      try{this.quad.render(r);}
      finally{r.toneMapping=old;r.toneMappingExposure=exposure;}
    }
  }

  dispose(){
    this.stop();
    this.tracer?.dispose();
    this.environment?.dispose();
    this.quad.dispose();
    this.clean.dispose();
    this.raw.dispose();
  }
}
