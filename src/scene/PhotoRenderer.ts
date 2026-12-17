import {Color, DataTexture, DataUtils, EquirectangularReflectionMapping, HalfFloatType,
  LinearFilter, Scene, WebGPURenderer, type Camera, type DirectionalLight, type Group} from 'three/webgpu';
import type {SceneBake} from './SceneBake';
import type {OutputPass} from './PathFrame';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';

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
  private environment?:DataTexture;
  private sky?:PhotoSettings['sky'];
  private file?:File;
  private timer=0;
  private revision=0;
  private output?:AbortController;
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

  prepare(getPlan:()=>Group|undefined,settings:PhotoSettings,bake?:SceneBake){
    clearTimeout(this.timer);
    const id=++this.revision;
    this.stopExport();
    this.prepared=false;
    if(!getPlan()?.children.length){
      this.scene.environment=null;
      this.status('Photorealistic ayarları');
      return;
    }
    this.status('Sahne ışığı hazırlanıyor');
    // Coalesce consecutive project/lighting edits. Orbit, zoom and animation
    // frames do not touch this timer or restart the bake.
    this.timer=window.setTimeout(async()=>{
      try{
        await this.lighting(settings,id);
        if(id!==this.revision)return;
        this.scene.environment=this.environment!;
        this.scene.environmentIntensity=.12;
        if(bake && !bake.hasMap){
          await bake.start(getPlan);
          if(id!==this.revision)return;
          if(!bake.hasMap)throw Error('Bake');
        }
        this.prepared=true;
        this.redraw();
        this.status('Gezinmeye hazır');
      }catch(e){
        if(id!==this.revision)return;
        this.status(e instanceof Error && e.message.includes('HDR')?e.message:'Sahne ışığı hazırlanamadı',true);
        this.redraw();
      }
    },100);
  }

  stopExport(){
    this.exportId++;
    this.output?.abort();this.output=undefined;

    if(this.prepared)this.status('Gezinmeye hazır');
  }

  async exportImage(plan:Group,camera:Camera,sun:DirectionalLight,settings:PhotoSettings,edge:number,pass:OutputPass){
    if(!this.prepared || !this.environment || this.output)return;

    const id=++this.exportId;
    const job=this.output=new AbortController();
    try{
      const update=(samples:number)=>this.report({label:pass+' işleniyor',samples,exporting:true});
      update(0);
      const {pathFrame}=await import('./PathFrame');
      if(job.signal.aborted)return;
      await pathFrame(this.renderer,plan,camera,sun,this.environment,settings,job.signal,{edge,pass,update});
      if(id===this.exportId)this.status(pass+' hazır');
    }catch(e){
      if(id===this.exportId){console.error(e);this.status('Çıktı alınamadı. WebGPU ve çözünürlüğü kontrol edin.',true);}
    }finally{
      if(this.output===job){this.output=undefined;this.redraw();}
    }
  }

  dispose(){
    clearTimeout(this.timer);
    this.revision++;
    this.exportId++;
    this.output?.abort();
    this.scene.environment=null;
    this.environment?.dispose();
  }
}
