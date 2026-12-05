import { Camera, Mesh, PlaneGeometry, Scene, ShaderMaterial, Vector2, WebGLRenderTarget, type WebGLRenderer } from 'three';

const distortion = .65;

export class RoomLens {
  private readonly target = new WebGLRenderTarget(1, 1);
  private readonly size = new Vector2();
  private readonly scene = new Scene();
  private readonly camera = new Camera();
  private readonly material = new ShaderMaterial({
    uniforms: { sourceTexture: { value: this.target.texture }, lens: { value: 0 }, aspect: { value: 1 } },
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
    vertexShader: `
      varying vec2 coordinate;
      void main() {
        coordinate = uv;
        gl_Position = vec4(position.xy, 0.0, 1.0);
      }`,
    fragmentShader: `
      uniform sampler2D sourceTexture;
      uniform float lens;
      uniform float aspect;
      varying vec2 coordinate;
      void main() {
        vec2 fromCenter = 2.0 * coordinate - 1.0;
        vec2 physical = fromCenter * vec2(aspect, 1.0);
        float radiusSquared = dot(physical, physical) / (aspect * aspect + 1.0);
        float scale = (1.0 + lens * radiusSquared) / (1.0 + lens);
        gl_FragColor = texture2D(sourceTexture, 0.5 + 0.5 * fromCenter * scale);
        #include <colorspace_fragment>
      }`,
  });
  private readonly quad = new Mesh(new PlaneGeometry(2, 2), this.material);

  constructor() {
    this.quad.frustumCulled = false;
    this.scene.add(this.quad);
  }

  pointerToScene(pointer: Vector2, aspect: number, amount: number) {
    const radial = ((pointer.x * aspect) ** 2 + pointer.y ** 2) / (aspect ** 2 + 1);
    const strength = distortion * amount;
    return pointer.multiplyScalar((1 + strength * radial) / (1 + strength));
  }

  render(renderer: WebGLRenderer, scene: Scene, camera: Camera, amount: number) {
    renderer.getDrawingBufferSize(this.size);
    this.target.setSize(this.size.x, this.size.y);
    this.material.uniforms.aspect.value = this.size.x / Math.max(1, this.size.y);
    this.material.uniforms.lens.value = distortion * amount;
    renderer.setRenderTarget(this.target);
    renderer.render(scene, camera);
    renderer.setRenderTarget(null);
    renderer.render(this.scene, this.camera);
  }

  dispose() {
    this.target.dispose();
    this.quad.geometry.dispose();
    this.material.dispose();
  }
}
