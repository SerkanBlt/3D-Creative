import { Camera, MeshBasicNodeMaterial, QuadMesh, RenderTarget, Scene, Vector2, type WebGPURenderer } from 'three/webgpu';
import { texture, uv, uniform, vec2 } from 'three/tsl';

const distortion=.65;
export class RoomLens {
  private target=new RenderTarget(1,1);
  private size=new Vector2();
  private strength=uniform(0);
  private aspect=uniform(1);
  private material=new MeshBasicNodeMaterial({depthTest:false,depthWrite:false});
  private quad=new QuadMesh(this.material);
  constructor(){
    const p=uv().mul(2).sub(1);
    const physical=p.mul(vec2(this.aspect,1));
    const r=physical.dot(physical).div(this.aspect.mul(this.aspect).add(1));
    const warped=p.mul(r.mul(this.strength).add(1)).div(this.strength.add(1));
    this.material.fragmentNode=texture(this.target.texture,warped.mul(.5).add(.5));
  }

  pointerToScene(pointer: Vector2, aspect: number, amount: number) {
    const radial = ((pointer.x * aspect) ** 2 + pointer.y ** 2) / (aspect ** 2 + 1);
    const strength = distortion * amount;
    return pointer.multiplyScalar((1 + strength * radial) / (1 + strength));
  }

  render(renderer: WebGPURenderer, scene: Scene, camera: Camera, amount: number) {
    renderer.getDrawingBufferSize(this.size);
    this.target.setSize(this.size.x, this.size.y);
    this.aspect.value = this.size.x / Math.max(1, this.size.y);
    this.strength.value = distortion * amount;
    renderer.setRenderTarget(this.target);
    renderer.render(scene, camera);
    renderer.setRenderTarget(null);
    this.quad.render(renderer);
  }

  dispose() {
    this.target.dispose();
    this.material.dispose();
  }
}
