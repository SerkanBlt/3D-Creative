import {
  Box3, Color, DataTexture, DataUtils, EquirectangularReflectionMapping, HalfFloatType,
  HemisphereLight, LinearFilter, Mesh, MeshBasicNodeMaterial, QuadMesh, PMREMGenerator,
  Scene, Vector3, WebGPURenderer, type Camera, type DirectionalLight, type Group, RenderTarget,
} from 'three/webgpu';
import { texture } from 'three/tsl';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import {LightHistory} from './LightHistory';
import {pathFrame,type OutputPass} from './PathFrame';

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

// The probe depends on the scene, never on the viewer's camera.
export class PhotoRenderer {
  // Keep the complete viewport, including the grid, selection and glass, as
  // the common base for all refinements. It is regenerated only on a draw.
  private base=new RenderTarget(1,1,{samples:4,type:HalfFloatType});
  private screen=new MeshBasicNodeMaterial({depthTest:false,depthWrite:false});
  private quad=new QuadMesh(this.screen);

  preview(camera:Camera){
    const r=this.renderer;
    if(!this.prepared || this.output || !('device' in r.backend)){
      r.render(this.scene,camera);
      return;
    }
    this.base.setSize(r.domElement.width,r.domElement.height);
    try{
      r.setRenderTarget(this.base);
      r.render(this.scene,camera);
    }finally{r.setRenderTarget(null);}
    this.screen.fragmentNode??=texture(this.base.texture);
    this.quad.render(r);
  }

  private probe?:RenderTarget;
  private environment?:DataTexture;
  private sky?:PhotoSettings['sky'];
  private file?:File;
  private timer=0;
  private revision=0;
  private output?:AbortController;
  private temporal=new LightHistory();
  private live?:AbortController;
  private pending=0;
  private cancelLive(){
    clearTimeout(this.pending);
    this.live?.abort();
    this.live=undefined;
  }
  private exportId=0;
  private prepared=false;

  constructor(private renderer:WebGPURenderer,private scene:Scene,private redraw:()=>void,
    private report:(p:PhotoProgress)=>void){}

  private status(label:string,error=false){
    this.report({label,samples:0,exporting:false,error});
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
      const top=new Color(sky==='warm'?'#ffd9af':sky==='studio'?'#ffffff':'#deedff');
      const bottom=new Color(sky==='warm'?'#80624a':sky==='studio'?'#ababab':'#989389');
      const data=new Uint16Array(128*64*4);
      for(let y=0;y<64;y++){
        const color=bottom.clone().lerp(top,(1-Math.cos(Math.PI*y/63))/2);
        const pixel=[color.r,color.g,color.b,1].map(v=>DataUtils.toHalfFloat(v));
        for(let x=0;x<128;x++)data.set(pixel,(128*y+x)*4);
      }
      texture=new DataTexture(data,128,64,undefined,HalfFloatType);
      texture.minFilter=texture.magFilter=LinearFilter;
      texture.needsUpdate=true;
    }
    texture.mapping=EquirectangularReflectionMapping;
    this.environment?.dispose();
    this.environment=texture;
    this.sky=sky;
    this.file=hdr;
  }

  prepare(plan:Group|undefined,sun:DirectionalLight,settings:PhotoSettings){
    clearTimeout(this.timer);
    const id=++this.revision;
    this.temporal.dispose();
    this.stopExport();
    this.prepared=false;
    if(!plan?.children.length){
      this.scene.environment=null;
      this.probe?.dispose();
      this.probe=undefined;
      this.status('Photorealistic ayarları');
      return;
    }
    this.status('Sahne ışığı hazırlanıyor');
    // Coalesce consecutive project/lighting edits. Orbit, zoom and animation
    // frames do not touch this timer or rebuild the reflection probe.
    this.timer=window.setTimeout(async()=>{
      try{
        await this.lighting(settings,id);
        if(id!==this.revision)return;
        const capture=new Scene();
        capture.background=this.environment!;
        const light=sun.clone();
        light.castShadow=false;
        light.target.position.copy(sun.target.position);
        capture.add(light,light.target,new HemisphereLight('#edf3ff','#7c6856',1.25));
        const bounds=new Box3();
        for(const child of plan.children){
          if(!(child instanceof Mesh) || !child.visible || child.material.transparent)continue;
          const mesh=new Mesh(child.geometry,child.material);
          mesh.matrixAutoUpdate=false;
          mesh.matrix.copy(child.matrixWorld);
          capture.add(mesh);
          bounds.expandByObject(mesh);
        }
        const position=bounds.getCenter(new Vector3());
        if(!bounds.isEmpty())position.y=bounds.min.y+1.45;
        const generator=new PMREMGenerator(this.renderer);
        const size=settings.scale===1?256:settings.scale===.75?128:64;
        const far=Math.max(100,bounds.getSize(new Vector3()).length()*2);
        const old=this.probe;
        try{
          this.probe=generator.fromScene(capture,0,.05,far,{size,position});
        }finally{generator.dispose();}
        this.scene.environment=this.probe.texture;
        this.scene.environmentIntensity=.32;
        old?.dispose();
        this.prepared=true;
        this.redraw();
        this.status('Gezinmeye hazır');
      }catch(e){
        if(id===this.revision)this.status(e instanceof Error && e.message.includes('HDR')?e.message:'Sahne ışığı hazırlanamadı',true);
      }
    },100);
  }

  stopExport(){
    this.exportId++;
    this.output?.abort();this.output=undefined;
    this.cancelLive();
    if(this.prepared)this.status('Gezinmeye hazır');
  }

  refine(moving:boolean,plan:Group|undefined,camera:Camera,sun:DirectionalLight,settings?:PhotoSettings){
    this.cancelLive();
    delete this.renderer.domElement.dataset.samples;
    if(moving||this.output||!plan||!settings||!this.prepared||!this.environment||!('device' in this.renderer.backend))return;
    const job=this.live=new AbortController();
    const env=this.environment;
    this.pending=window.setTimeout(()=>{
      if(job.signal.aborted)return;
      void pathFrame(this.renderer,plan,camera,sun,env,settings,job.signal,undefined,this.base.texture,this.temporal).catch(e=>{
        if(!job.signal.aborted){console.error(e);this.status('Işın izleme başlatılamadı. Önizleme açık.',true);}
      });
    },80);
  }

  async exportImage(plan:Group,camera:Camera,sun:DirectionalLight,settings:PhotoSettings,edge:number,pass:OutputPass){
    if(!this.prepared || !this.environment || this.output)return;
    this.cancelLive();
    const id=++this.exportId;
    const job=this.output=new AbortController();
    try{
      const update=(samples:number)=>this.report({label:pass+' işleniyor',samples,exporting:true});
      update(0);
      await pathFrame(this.renderer,plan,camera,sun,this.environment,settings,job.signal,{edge,pass,update});
      if(id===this.exportId)this.status(pass+' hazır');
    }catch(e){
      if(id===this.exportId){console.error(e);this.status('Çıktı alınamadı. WebGPU ve çözünürlüğü kontrol edin.',true);}
    }finally{
      if(this.output===job){this.output=undefined;this.redraw();}
    }
  }

  dispose(){
    this.temporal.dispose();
    this.base.dispose();this.screen.dispose();
    clearTimeout(this.timer);
    this.revision++;
    this.exportId++;
    this.output?.abort();this.cancelLive();
    this.scene.environment=null;
    this.probe?.dispose();
    this.environment?.dispose();
  }
}
