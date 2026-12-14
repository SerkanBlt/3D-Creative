import {
  CylinderGeometry, EdgesGeometry, LineBasicMaterial, LineSegments,
  Mesh, MeshBasicMaterial, NeutralToneMapping, NoToneMapping, OneFactor, OneMinusSrcAlphaFactor, PMREMGenerator, Vector2, ZeroFactor,
  type Group, type Material, type PerspectiveCamera, type Scene, type WebGLRenderer, type WebGLRenderTarget,
} from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { SSAOPass } from 'three/addons/postprocessing/SSAOPass.js';

export const renderLevels = ['wireframe','solid','realistic','photorealistic'] as const;
export type RenderLevel = typeof renderLevels[number] | 'cycles' | 'webgpu';
export const isBake=(level:RenderLevel)=>level==='cycles'||level==='webgpu';

// Keep the original meshes in the picking and animation paths in every mode.
export class RenderLevels {
  level: RenderLevel = 'solid';
  private readonly originals = new Map<Mesh,Material>();
  private readonly lines: LineSegments[] = [];
  private readonly ink = new LineBasicMaterial({color:'#b5dccc',toneMapped:false});
  private readonly hidden = new MeshBasicMaterial({visible:false});
  private environment?: WebGLRenderTarget;
  private occlusion?: SSAOPass;
  private readonly size = new Vector2();

  constructor(private renderer:WebGLRenderer, private scene:Scene, private camera:PerspectiveCamera) {}

  set(level:RenderLevel,plan?:Group) {
    if(this.level===level)return;
    this.restore();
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
    this.renderer.toneMapping=realistic || level==='photorealistic' ? NeutralToneMapping : NoToneMapping;
    if(plan)this.apply(plan);
  }

  apply(plan:Group) {
    // Solid uses the original textured PBR materials, including transmissive glass.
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

  restore(){
    for(const [mesh,original] of this.originals)mesh.material=original;
    this.originals.clear();
    for(const line of this.lines){
      line.removeFromParent();
      line.geometry.dispose();
    }
    this.lines.length=0;
  }

  // Multiply blurred occlusion over the already rendered perspective view.
  shade(grid:Mesh){
    const baked=isBake(this.level);
    if(this.level!=='realistic' && !baked)return;
    const {renderer,camera,scene}=this;
    renderer.getDrawingBufferSize(this.size);
    const width=Math.ceil(this.size.x*.75),height=Math.ceil(this.size.y*.75);
    const pass=this.occlusion??=new SSAOPass(scene,camera,width,height,24);
    pass.renderToScreen=true;
    pass.kernelRadius=baked ? .17 : .32;
    // SSAO compares normalized linear depths. Keep contact distances in metres.
    const range=camera.far-camera.near;
    pass.minDistance=.008/range;
    pass.maxDistance=(baked ? .2 : .38)/range;
    pass.copyMaterial.uniforms.opacity.value=baked ? .34 : .45;
    pass.copyMaterial.blendDst=OneMinusSrcAlphaFactor;
    // Preserve canvas alpha while attenuating the colour of occluded pixels.
    pass.copyMaterial.blendSrcAlpha=ZeroFactor;
    pass.copyMaterial.blendDstAlpha=OneFactor;
    if(pass.width!==width || pass.height!==height)pass.setSize(width,height);
    const uniforms=pass.ssaoMaterial.uniforms;
    uniforms.cameraNear.value=camera.near;
    uniforms.cameraFar.value=camera.far;
    uniforms.cameraProjectionMatrix.value.copy(camera.projectionMatrix);
    uniforms.cameraInverseProjectionMatrix.value.copy(camera.projectionMatrixInverse);
    const visible=grid.visible;
    grid.visible=false;
    try{
      pass.render(renderer,pass.blurRenderTarget,pass.ssaoRenderTarget,0,false);
    }finally{
      grid.visible=visible;
    }
  }

  resetTargets(){
    this.environment?.dispose();
    this.environment=undefined;
    this.scene.environment=null;
    this.occlusion?.noiseTexture.dispose();
    this.occlusion?.ssaoMaterial.dispose();
    this.occlusion?.dispose();
    this.occlusion=undefined;
  }

  dispose(){
    this.restore();
    this.ink.dispose();
    this.hidden.dispose();
    this.resetTargets();
  }
}
