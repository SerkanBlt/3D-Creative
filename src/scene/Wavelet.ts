import {MeshBasicNodeMaterial,QuadMesh,RenderTarget,HalfFloatType,type WebGPURenderer,type Texture} from 'three/webgpu';
import {Fn,texture,uv,uniform,vec2,vec3,vec4,float} from 'three/tsl';

// B3 spline à trous. Filter demodulated irradiance, propagate variance with squared weights.
export class Wavelet {
  private targets:RenderTarget[];
  private material=new MeshBasicNodeMaterial({depthTest:false,depthWrite:false});
  private quad=new QuadMesh(this.material);
  private source;
  private noise=uniform(1);
  private stride=uniform(1);
  constructor(w:number,h:number,input:Texture,guide:Texture,base:Texture){
    this.targets=[0,1].map(()=>new RenderTarget(w,h,{type:HalfFloatType}));
    const source=this.source=texture(input);
    const geometry=texture(guide),albedo=texture(base);
    this.material.fragmentNode=Fn(()=>{
      const p=uv(),g=geometry.sample(p).toVar(),a=albedo.sample(p).rgb.toVar();
      const center=source.sample(p).toVar(),luma=vec3(.2126,.7152,.0722);
      const sum=vec3(0).toVar(),weight=float(0).toVar(),variance=float(0).toVar();
      const kernel=[1,4,6,4,1];
      for(let y=-2;y<=2;y++)for(let x=-2;x<=2;x++){
        const q=p.add(vec2(x/w,y/h).mul(this.stride)).toVar();
        const neighbor=geometry.sample(q).toVar(),s=source.sample(q).toVar();
        const normal=g.xyz.dot(neighbor.xyz).clamp(0,1).pow(32);
        const depth=g.a.sub(neighbor.a).abs().div(g.a.mul(.008).add(.002).mul(this.stride));
        const color=albedo.sample(q).rgb.sub(a).length().mul(6);
        const delta=s.rgb.sub(center.rgb).dot(luma).abs();
        const light=delta.div(center.a.add(s.a).max(0).sqrt().mul(4).add(this.noise));
        const k=normal.mul(kernel[x+2]*kernel[y+2]).mul(depth.add(color).add(light).negate().exp()).toVar();
        weight.addAssign(k);
        sum.addAssign(s.rgb.mul(k));
        variance.addAssign(s.a.mul(k).mul(k));
      }
      const norm=weight.max(.00001);
      return vec4(sum.div(norm),variance.div(norm.mul(norm)));
    })();
  }
  run(renderer:WebGPURenderer,input:Texture,samples:number){
    this.noise.value=.04+1.2/Math.sqrt(samples);
    for(let i=0;i<3;i++){
      this.source.value=input;
      this.stride.value=1<<i;
      const target=this.targets[i%2];
      renderer.setRenderTarget(target);
      this.quad.render(renderer);
      input=target.texture;
    }
    return input;
  }
  dispose(){this.targets.forEach(t=>t.dispose());this.material.dispose();}
}
