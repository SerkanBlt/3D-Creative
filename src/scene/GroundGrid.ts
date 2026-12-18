import { Color, DoubleSide, Mesh, MeshBasicNodeMaterial, PlaneGeometry, type Box3 } from 'three/webgpu';
import { abs, color as rgb, cameraPosition, distance, float, fract, fwidth, max, mix, positionLocal, positionWorld, smoothstep, uniform, vec2, vec3, vec4 } from 'three/tsl';

export class GroundGrid extends Mesh<PlaneGeometry, MeshBasicNodeMaterial> {
  private horizon=uniform(1);
  private radius=uniform(96);
  private ink=uniform(new Color('#27332c'));
  constructor(){
    super(new PlaneGeometry(2,2).rotateX(-Math.PI/2),new MeshBasicNodeMaterial({
      transparent:true,depthWrite:false,side:DoubleSide,toneMapped:false
    }));
    const ground=positionWorld.xz;
    const footprint=fwidth(ground);
    const gridLine=(spacing:number)=>{
      const d=abs(fract(ground.div(spacing).add(.5)).sub(.5)).mul(spacing);
      const w=footprint.clamp(.00001,spacing*.45);
      const lines=vec2(smoothstep(w.x.mul(.08),w.x.mul(.94),d.x),smoothstep(w.y.mul(.08),w.y.mul(.94),d.y)).oneMinus();
      return max(lines.x,lines.y).mul(smoothstep(spacing*.08,spacing*.40,max(footprint.x,footprint.y)).oneMinus());
    };
    const lines=max(max(gridLine(.1).mul(.14),gridLine(1).mul(.29)),gridLine(10).mul(.4));
    const width=footprint.clamp(.00001,.25);
    const axis=vec2(smoothstep(width.x.mul(.2),width.x.mul(1.17),abs(ground.x)),smoothstep(width.y.mul(.2),width.y.mul(1.17),abs(ground.y))).oneMinus();
    const strength=max(axis.x,axis.y);
    const color=axis.y.greaterThanEqual(axis.x).select(rgb(new Color('#bc5757')),rgb(new Color('#488659')));
    const far=smoothstep(this.radius.mul(.28),this.radius.mul(.86),distance(ground,cameraPosition.xz)).oneMinus();
    const edge=smoothstep(.70,.98,max(abs(positionLocal.x),abs(positionLocal.z))).oneMinus();
    // Keep the renderer's additional MRT outputs when drawing the grid.
    this.material.outputNode=vec4(mix(this.ink,color,strength),max(lines,strength.mul(.65)).mul(mix(float(1),far.mul(edge),this.horizon)));
    this.position.y=-.012;
  }

  fit(bounds: Box3) {
    const size = Math.max(24, bounds.max.x - bounds.min.x, bounds.max.z - bounds.min.z);
    this.position.x = (bounds.max.x + bounds.min.x) / 2;
    this.position.z = (bounds.max.z + bounds.min.z) / 2;
    const radius = size * 4;
    this.scale.set(radius, 1, radius);
    this.radius.value = radius;
  }

  setHorizonFade(value: boolean) {
    this.horizon.value = Number(value);
  }

  setBackground(color: Color) {
    const luminance = color.r * .2126 + color.g * .7152 + color.b * .0722;
    this.ink.value.set(luminance < .25 ? '#85918b' : '#27332c');
  }

  dispose() {
    this.geometry.dispose();
    this.material.dispose();
  }
}
