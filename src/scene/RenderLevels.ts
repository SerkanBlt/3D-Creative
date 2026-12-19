import {
  CylinderGeometry, EdgesGeometry, LineBasicNodeMaterial, LineSegments,
  Mesh, MeshBasicNodeMaterial, AgXToneMapping, NoToneMapping, PMREMGenerator,
  type Group, type Material, type PerspectiveCamera, type Scene, type WebGPURenderer, type RenderTarget,
} from 'three/webgpu';
import {BakeSurfaces} from './BakeSurfaces';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { RenderPipeline } from 'three/webgpu';
import {ssgi} from 'three/addons/tsl/display/SSGINode.js';
import {ssr} from 'three/addons/tsl/display/SSRNode.js';
import { mrt, normalView, pass, vec4, getNormalFromDepth, convertToTexture, uv, uniform, output, roughness, metalness } from 'three/tsl';
import { fxaa } from 'three/addons/tsl/display/FXAANode.js';
import { ao } from 'three/addons/tsl/display/GTAONode.js';

export const renderLevels = ['wireframe','solid','realistic','photorealistic'] as const;
export type RenderLevel = typeof renderLevels[number] | 'webgpu';
export const isBake=(level:RenderLevel)=>level==='webgpu';

// Keep the original meshes in the picking and animation paths in every mode.
export class RenderLevels {
  level: RenderLevel = 'solid';
  private readonly originals = new Map<Mesh,Material>();
  private readonly lines: LineSegments[] = [];
  private readonly ink = new LineBasicNodeMaterial({color:'#b5dccc',toneMapped:false});
  private readonly hidden = new MeshBasicNodeMaterial({visible:false});
  private surfaces=new BakeSurfaces();
  private environment?: RenderTarget;
  reflectionScale=.75;
  private pipeline?:RenderPipeline;
  private illumination?:ReturnType<typeof ssgi>;
  private normals?:ReturnType<typeof convertToTexture>;
  private reflection?:ReturnType<typeof ssr>;
  private occlusion?:ReturnType<typeof ao>;
  private scenePass?:ReturnType<typeof pass>;


  constructor(private renderer:WebGPURenderer, private scene:Scene, private camera:PerspectiveCamera) {}

  set(level:RenderLevel,plan?:Group) {
    if(this.level===level)return;
    this.restore();
    this.releasePipeline();
    this.level=level;
    const realistic=level==='realistic';
    const needsEnvironment=realistic || isBake(level);
    if(needsEnvironment && !this.environment){
      const generator=new PMREMGenerator(this.renderer);
      const room=new RoomEnvironment();
      this.environment=generator.fromScene(room,.04);
      room.dispose();
      generator.dispose();
    }
    this.scene.environment=needsEnvironment ? this.environment!.texture : null;
    this.scene.environmentIntensity=isBake(level) ? .08 : .12;
    this.renderer.toneMapping=realistic || isBake(level) || level==='photorealistic' ? AgXToneMapping : NoToneMapping;
    if(plan)this.apply(plan);
  }

  apply(plan:Group) {
    // Solid uses the original textured PBR materials, including transmissive glass.
    if(this.level==='realistic'||this.level==='photorealistic'){
      for(const mesh of plan.children){
        if(mesh instanceof Mesh && mesh.material.isMeshStandardMaterial && !mesh.material.transparent){
          this.surfaces.apply(mesh);
          if('device' in this.renderer.backend)mesh.material.outputNode=vec4(output.rgb,roughness.oneMinus().pow(3).mul(.65).add(metalness.mul(.6)).saturate());
        }
      }
    }
    if(this.level!=='wireframe')return;
    for(const mesh of plan.children){
      if(!(mesh instanceof Mesh))continue;
      this.originals.set(mesh,mesh.material);
      mesh.material=this.hidden;
      // Reduced radial subdivisions keep tall curved surfaces legible.
      const geometry=mesh.geometry;
      let proxy:CylinderGeometry|undefined;
      if(geometry instanceof CylinderGeometry && geometry.parameters.radialSegments===128){
        const {radiusTop,radiusBottom,height}=geometry.parameters;
        proxy=new CylinderGeometry(radiusTop,radiusBottom,height,24);
      }
      const edges=new LineSegments(new EdgesGeometry(proxy??geometry,1),this.ink);
      proxy?.dispose();
      mesh.add(edges);
      this.lines.push(edges);
    }
  }

  detach(removed:Set<Mesh>){return this.surfaces.detach(removed);}

  restore(){
    // Three caches shadow attributes until the geometry is disposed.
    this.surfaces.restore(true);
    for(const [mesh,original] of this.originals)mesh.material=original;
    this.originals.clear();
    for(const line of this.lines){
      line.removeFromParent();
      line.geometry.dispose();
    }
    this.lines.length=0;
  }

  render(shadows:boolean){
    const {renderer,scene,camera}=this;
    const hybrid=this.level==='photorealistic' && 'device' in renderer.backend;
    if(!hybrid && (!shadows || (this.level!=='realistic' && !isBake(this.level)))){
      renderer.render(scene,camera);
      return;
    }
    const screenLighting=hybrid || this.level==='realistic' && 'device' in renderer.backend;
    if(!this.pipeline){
      const view=this.scenePass=pass(scene,camera,{samples:0});
      if(hybrid)view.setMRT(mrt({output,normal:vec4(normalView,1)}));
      const color=view.getTextureNode('output');
      if(screenLighting){
        // Differencing depth at grazing angles makes flat glass look rippled.
        // Hybrid reads the actual view normal stored alongside the color.
        const depth=view.getTextureNode('depth');
        const depthTexture=depth.value as unknown as Parameters<typeof getNormalFromDepth>[1];
        const surface=hybrid ? view.getTextureNode('normal')
          : (this.normals=convertToTexture(vec4(getNormalFromDepth(uv(),depthTexture,uniform(camera.projectionMatrixInverse)),1)));
        // Transmission already samples the viewport. Exclude fully opaque
        // alpha from non-PBR objects and soften rough reflections.
        const glossy=color.a.greaterThan(.02).and(color.a.lessThan(.99));
        const gloss=hybrid?glossy.select(color.a,0):color.a;
        // SSRNode uses LOD = 4 * roughness². Resolve the gaps between ray
        // samples in the filtered mips, without blurring the scene.
        const spread=hybrid?gloss.oneMinus().mul(.6).max(.38):null;
        const reflection=this.reflection=ssr(color,depth,surface,gloss,spread,camera);
        reflection.resolutionScale=.5;
        reflection.quality.value=hybrid ? .55 : .22;
        reflection.maxDistance.value=4;reflection.thickness.value=.08;
        let lit=color.rgb.add(reflection.rgb);
        if(!hybrid){
          const gi=this.illumination=ssgi(color,depth,surface,camera);
          gi.sliceCount.value=2;gi.stepCount.value=6;
          gi.radius.value=1.4;gi.thickness.value=.12;
          gi.giIntensity.value=2;gi.aoIntensity.value=.75;
          gi.useTemporalFiltering=false;
          const scalable=gi as typeof gi & {setSize:(w:number,h:number)=>void};
          const resize=scalable.setSize.bind(gi);
          scalable.setSize=(w,h)=>resize(Math.ceil(w/2),Math.ceil(h/2));
          const indirect=gi.rgb.mul(color.rgb).min(color.rgb.mul(.38));
          lit=color.rgb.mul(gi.a.mul(.55).add(.45)).add(indirect).add(reflection.rgb);
        }
        this.pipeline=new RenderPipeline(renderer,fxaa(vec4(color.rgb.add(lit.sub(color.rgb).mul(depth.r.lessThan(1).select(1,0))),1)));
      }else{
        const ambient=this.occlusion=ao(view.getTextureNode('depth'),null as unknown as Parameters<typeof ao>[1],camera);
        ambient.resolutionScale=.5;
        ambient.samples.value=8;
        const factor=ambient.getTextureNode().r.mul(.45).add(.55);
        this.pipeline=new RenderPipeline(renderer,fxaa(vec4(color.rgb.mul(factor),color.a)));
      }
    }
    if(this.occlusion)this.occlusion.radius.value=isBake(this.level)?.17:.32;
    if(hybrid && this.reflection)this.reflection.resolutionScale=this.reflectionScale;
    this.pipeline.render();
  }

  resetTargets(){
    this.environment?.dispose();
    this.environment=undefined;
    this.scene.environment=null;
    this.releasePipeline();
  }

  private releasePipeline(){
    this.illumination?.dispose();this.illumination=undefined;
    this.normals?.renderTarget?.dispose();this.normals=undefined;
    this.reflection?.dispose();this.reflection=undefined;
    this.pipeline?.dispose();
    this.pipeline=undefined;
    this.scenePass?.dispose();
    this.scenePass=undefined;
    this.occlusion?.dispose();
    this.occlusion=undefined;
  }

  dispose(){
    this.restore();
    this.surfaces.dispose();
    this.ink.dispose();
    this.hidden.dispose();
    this.resetTargets();
  }
}
