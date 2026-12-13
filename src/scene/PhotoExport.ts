import { MeshBasicMaterial, NeutralToneMapping, WebGLRenderer, type Camera, type Scene } from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { DenoiseMaterial, WebGLPathTracer } from 'three-gpu-pathtracer';
import type { PhotoProgress, PhotoSettings } from './PhotoRenderer';

// An explicit PNG request gets its own canvas and a snapshot of the view.
// No intermediate sample can replace the interactive scene.
export class PhotoExport {
  private readonly renderer=new WebGLRenderer();
  private readonly tracer=new WebGLPathTracer(this.renderer);
  private readonly clean=new DenoiseMaterial({sigma:2,kSigma:1.5,threshold:.32});
  private readonly raw=new MeshBasicMaterial({depthTest:false,depthWrite:false});
  private readonly quad=new FullScreenQuad(this.raw);
  private frame=0;
  private revision=0;

  constructor(private report:(p:PhotoProgress)=>void){}

  stop(){
    this.revision++;
    cancelAnimationFrame(this.frame);
  }

  start(scene:Scene,camera:Camera,aspect:number,settings:PhotoSettings,edge:number){
    this.stop();
    const id=this.revision;
    const {renderer,tracer}=this;
    const width=aspect>=1?edge:Math.round(edge*aspect);
    const height=aspect>=1?Math.round(edge/aspect):edge;
    renderer.setSize(width,height,false);
    renderer.toneMapping=NeutralToneMapping;
    renderer.toneMappingExposure=settings.exposure;
    tracer.renderToCanvas=false;
    tracer.renderDelay=0;
    tracer.textureSize.setScalar(1024);
    tracer.bounces=settings.bounces;
    tracer.transmissiveBounces=6;
    tracer.filterGlossyFactor=.5;
    tracer.tiles.set(Math.ceil(width/384),Math.ceil(height/384));
    tracer.setScene(scene,camera);
    let shown=0,shaderError=false;
    renderer.debug.onShaderError=()=>{shaderError=true;};
    const tick=()=>{
      if(id!==this.revision)return;
      try{
        tracer.renderSample();
        if(shaderError || renderer.getContext().isContextLost())throw Error('GPU');
        const samples=Math.floor(tracer.samples+1e-6);
        if(samples>=settings.samples){
          this.clean.threshold=Math.max(.08,Math.min(.42,2.6/Math.sqrt(samples)));
          const material=settings.denoise?this.clean:this.raw;
          if(!material.map)material.needsUpdate=true;
          material.map=tracer.target.texture;
          this.quad.material=material;
          renderer.setRenderTarget(null);
          this.quad.render(renderer);
          renderer.domElement.toBlob(blob=>{
            if(id!==this.revision)return;
            if(!blob){this.report({label:'PNG oluşturulamadı',samples:0,exporting:false,error:true});return;}
            const a=document.createElement('a');
            a.download='3D-Creative-'+width+'x'+height+'.png';
            a.href=URL.createObjectURL(blob);
            a.click();
            window.setTimeout(()=>URL.revokeObjectURL(a.href),30000);
            this.report({label:'PNG hazır',samples,exporting:false});
          },'image/png');
          return;
        }
        if(samples>shown){
          shown=samples;
          this.report({label:'PNG işleniyor',samples,exporting:true});
        }
        this.frame=requestAnimationFrame(tick);
      }catch{
        this.report({label:'PNG tamamlanamadı. Kaliteyi düşürün.',samples:0,exporting:false,error:true});
      }
    };
    this.frame=requestAnimationFrame(tick);
  }

  dispose(){
    this.stop();
    this.tracer.dispose();
    this.clean.dispose();
    this.raw.dispose();
    this.quad.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
  }
}
