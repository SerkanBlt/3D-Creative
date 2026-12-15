struct Face { a:vec4f, ab:vec4f, ac:vec4f }
struct Instance {inverse:mat4x4f, colorRoot:vec4f}
struct Node { lo:vec4f, hi:vec4f }
struct Portal {center:vec4f,u:vec4f,v:vec4f}
struct Params {
  camera:mat4x4f, inverse:mat4x4f, sun:vec4f, light:vec4f,
  frame:u32, bounces:u32, portals:u32, start:u32, previousView:mat4x4f, previousProjection:mat4x4f, reuseAt:u32
}
@group(0) @binding(0) var<storage,read> faces:array<Face>;
@group(0) @binding(1) var<storage,read> nodes:array<Node>;
@group(0) @binding(2) var<storage,read> windows:array<Portal>;
@group(0) @binding(3) var<uniform> params:Params;
@group(0) @binding(4) var guide:texture_2d<f32>;
@group(0) @binding(5) var sky:texture_2d<f32>;
@group(0) @binding(6) var<storage,read_write> history:array<vec4u>;
@group(0) @binding(7) var result:texture_storage_2d<rgba16float,write>;
@group(0) @binding(8) var ao:texture_storage_2d<rgba16float,write>;
@group(0) @binding(9) var depthParts:texture_2d<f32>;
@group(0) @binding(10) var<storage,read> localTree:array<Node>;
@group(0) @binding(11) var<storage,read> instances:array<Instance>;
@group(0) @binding(12) var<storage,read> skyCdf:array<f32>;
@group(0) @binding(13) var<storage,read_write> glossy:array<vec2u>;
@group(0) @binding(14) var previousGuide:texture_2d<f32>;
@group(0) @binding(15) var previousLight:texture_2d<f32>;
@group(0) @binding(16) var albedoMetal:texture_2d<f32>;
const pi=3.14159265;
const eps=.0003;
fn reciprocal(ray:vec3f)->vec3f{
  return 1.0/select(ray,vec3f(1e-8),abs(ray)<vec3f(1e-8));
}
fn miss(node:Node,p:vec3f,inv:vec3f,limit:f32)->bool{
  let a=(node.lo.xyz-p)*inv;
  let b=(node.hi.xyz-p)*inv;
  let lo=min(a,b);
  let hi=max(a,b);
  return max(max(lo.x,lo.y),max(lo.z,eps))>min(min(hi.x,hi.y),min(hi.z,limit));
}
fn trace(origin:vec3f,direction:vec3f,shadow:bool)->vec3f {
  let inv=reciprocal(direction);
  var best=vec3f(1e6,-1,-1);
  var j=0u;
  while(j<arrayLength(&nodes)){
    let world=nodes[j];
    if(miss(world,origin,inv,best.x)){j=u32(world.lo.w);continue;}
    j++;
    if(world.hi.w<0.){continue;}
    let model=instances[u32(world.hi.w)];
    let p=(model.inverse*vec4f(origin,1.)).xyz;
    // Do not normalize: local t must remain a world-space distance.
    let ray=(model.inverse*vec4f(direction,0.)).xyz;
    let localInv=reciprocal(ray);
    var i=u32(model.colorRoot.w);
    let end=u32(localTree[i].lo.w);
    while(i<end){
      let node=localTree[i];
      if(miss(node,p,localInv,best.x)){i=u32(node.lo.w);continue;}
      i++;
      if(node.hi.w<0.){continue;}
      let f=faces[u32(node.hi.w)];
      let h=cross(ray,f.ac.xyz);
      let det=dot(f.ab.xyz,h);
      if(abs(det)<1e-10){continue;}
      let s=p-f.a.xyz;
      let u=dot(s,h)/det;
      if(u<0 || u>1){continue;}
      let q=cross(s,f.ab.xyz);
      let v=dot(ray,q)/det;
      if(v<0 || u+v>1){continue;}
      let t=dot(f.ac.xyz,q)/det;
      if(t>eps && t<best.x){
        best=vec3f(t,node.hi.w,world.hi.w);
        if(shadow){return best;}
      }
    }
  }
  return best;
}

fn normal(f:Face)->vec3f {
  let n=cross(f.ab.xyz,f.ac.xyz);
  return n/max(length(n),1e-12);
}


var<private> state:u32;
fn rand()->f32{
  state=state*747796405u+2891336453u;
  let word=((state>>((state>>28u)+4u))^state)*277803737u;
  return f32((word>>22u)^word)*2.3283064e-10;
}
fn environment(ray:vec3f)->vec3f{
  let size=textureDimensions(sky);
  let uv=vec2f(atan2(ray.z,ray.x)*(.5/pi)+.5,asin(clamp(ray.y,-1.,1.))/pi+.5);
  return textureLoad(sky,min(vec2u(uv*vec2f(size)),size-1u),0).rgb*params.light.w;
}

// Density in solid angle for a uniform mixture of all aperture rectangles.
fn portalPdf(p:vec3f,ray:vec3f)->f32{
  var pdf=0.;
  for(var i=0u;i<params.portals;i++){
    let w=windows[i];
    let u=w.u.xyz;
    let v=w.v.xyz;
    let n=normalize(cross(u,v));
    let cosine=dot(n,ray);
    if(abs(cosine)<1e-6){continue;}
    let t=dot(n,w.center.xyz-p)/cosine;
    if(t<=eps){continue;}
    let d=p+ray*t-w.center.xyz;
    if(abs(dot(d,u))<=.5*dot(u,u) && abs(dot(d,v))<=.5*dot(v,v)){
      pdf+=t*t/(abs(cosine)*w.center.w);
    }
  }
  return pdf/f32(max(1u,params.portals));
}

fn sampleSky()->vec3f{
  var lo=0u;
  var hi=32767u;
  let u=rand();
  while(lo<hi){
    let mid=(lo+hi)/2u;
    if(skyCdf[mid]<=u){lo=mid+1u;}else{hi=mid;}
  }
  let y=(f32(lo/256u)+rand())/64.-1.;
  let phi=((f32(lo%256u)+rand())/128.-1.)*pi;
  let r=sqrt(max(0.,1.-y*y));
  return vec3f(r*cos(phi),y,r*sin(phi));
}
fn skyPdf(ray:vec3f)->f32{
  let x=min(255u,u32((atan2(ray.z,ray.x)/pi+1.)*128.));
  let y=min(127u,u32((ray.y+1.)*64.));
  let i=y*256u+x;
  var mass=skyCdf[i];
  if(i>0u){mass-=skyCdf[i-1u];}
  return mass*8192./pi;
}

fn cosineRay(n:vec3f)->vec3f{
  let axis=select(vec3f(0,1,0),vec3f(1,0,0),abs(n.y)>.9);
  let t=normalize(cross(axis,n));
  let r=rand();
  let phi=2.*pi*rand();
  return sqrt(1.-r)*n+sqrt(r)*(cos(phi)*t+sin(phi)*cross(n,t));
}

// Trace secondary visibility in the whole room, including off-screen objects.
fn incident(origin:vec3f,ray:vec3f)->vec3f{
  let h=trace(origin,ray,false);
  if(h.y<0.){return environment(ray);}
  let model=instances[u32(h.z)];
  var n=normalize((transpose(model.inverse)*vec4f(normal(faces[u32(h.y)]),0.)).xyz);
  if(dot(n,ray)>0.){n=-n;}
  var e=environment(n)*.42;
  let cosine=max(0.,dot(n,params.sun.xyz));
  if(cosine>0. && trace(origin+ray*h.x+n*eps,params.sun.xyz,true).y<0.){
    e+=params.light.rgb*(cosine/pi);
  }
  return e*model.colorRoot.rgb;
}

fn smith(cosine:f32,alpha:f32)->f32{
  return 2.*cosine/max(.00001,cosine+sqrt(alpha*alpha+(1.-alpha*alpha)*cosine*cosine));
}

fn glossySample(p:vec3f,n:vec3f,wi:vec3f,rough:f32,transmission:f32,base:vec4f)->vec3f{
  let axis=select(vec3f(0,1,0),vec3f(1,0,0),abs(n.y)>.9);
  let t=normalize(cross(axis,n));
  let phi=rand()*2.*pi;
  let u=rand();
  let alpha=max(.002,rough*rough);
  let slope=alpha*sqrt(u/max(1.-u,.00001));
  let m=normalize(n+slope*(t*cos(phi)+cross(n,t)*sin(phi)));
  let wo=reflect(wi,m);
  let f0=mix(vec3f(.036),base.rgb,saturate(base.a));
  let vm=saturate(dot(-wi,m));
  let fresnel=f0+(1.-f0)*pow(1.-vm,5.);
  let nv=saturate(dot(-wi,n));
  let nl=saturate(dot(wo,n));
  var l=vec3f(0);
  if(nl>0. && vm>0.){
    // GGX normal distribution cancels against the sampled half-vector PDF.
    let visibility=smith(nv,alpha)*smith(nl,alpha)*vm/max(.001,nv*dot(n,m));
    l=incident(p+n*eps,wo)*fresnel*min(visibility,2.);
  }
  if(transmission>0.){
    // Parallel glass slab, 35 mm thick as in the scene material.
    let inside=refract(wi,m,1./1.47);
    let exitDir=refract(inside,m,1.47);
    if(dot(exitDir,exitDir)>.5){
      let exitPoint=p+inside*(.035/max(.1,-dot(inside,n)));
      l+=incident(exitPoint,exitDir)*transmission*(1.-fresnel);
    }
  }
  return min(l,vec3f(8));
}

@compute @workgroup_size(8,8)
fn main(@builtin(global_invocation_id) id:vec3u){
  let size=textureDimensions(guide);
  let xy=id.xy+vec2u(0,params.start);
  if(any(xy>=size)){return;}
  let index=xy.y*size.x+xy.x;
  state=(index+1u)*2654435761u+params.frame*1597334677u;
  let g=textureLoad(guide,xy,0);
  if(g.a<=0. || dot(g.xyz,g.xyz)<.5){
    textureStore(result,xy,vec4f(0));
    textureStore(ao,xy,vec4f(1,0,0,0));
    return;
  }
  let ndc=(vec2f(xy)+.5)/vec2f(size)*vec2f(2,-2)+vec2f(-1,1);
  let eye=params.inverse*vec4f(ndc,.5,1.);
  var n=normalize(g.xyz);
  let parts=textureLoad(depthParts,xy,0);
  let distance=(parts.x+parts.y)*.125;
  let ortho=params.inverse[3].w==1. && params.inverse[2].w==0.;
  let view=select(eye.xyz*(-distance/eye.z),vec3f(eye.xy,-distance),ortho);
  var p=(params.camera*vec4f(view,1.)).xyz;
  let transmission=saturate(1.-parts.w);
  var spec=vec3f(0);
  if(parts.z<.55 || transmission>.01){
    let packed=glossy[index];
    spec=vec3f(unpack2x16float(packed.x),unpack2x16float(packed.y).x);
    if(params.frame<16u){
      let wi=normalize((params.camera*vec4f(select(view,vec3f(0,0,-1),ortho),0.)).xyz);
      let sampleValue=glossySample(p,n,wi,parts.z,transmission,textureLoad(albedoMetal,xy,0));
      spec=mix(spec,sampleValue,1./f32(params.frame+1u));
      glossy[index]=vec2u(pack2x16float(spec.xy),pack2x16float(vec2f(spec.z,0)));
    }
  }
  let primary=p;
  var energy=vec3f(1);
  var radiance=vec3f(0);
  var ambient=1.;
  for(var bounce=0u;bounce<params.bounces;bounce++){
    p+=n*eps;
    var ray=cosineRay(n);
    // Balance heuristic MIS. The two densities share a solid-angle measure.
    let mixWeight=select(0.,.35,params.portals>0u && bounce==0u);
    let skyWeight=select(0.,.23,arrayLength(&skyCdf)>1u);
    let choice=rand();
    if(choice<skyWeight){ray=sampleSky();}
    else if(choice<skyWeight+mixWeight){
      let w=windows[min(params.portals-1u,u32(rand()*f32(params.portals)))];
      ray=normalize(w.center.xyz+w.u.xyz*(rand()-.5)+w.v.xyz*(rand()-.5)-p);
    }
    let brdf=max(0.,dot(n,ray))/pi;
    if(brdf<=0.){break;}
    var pdf=brdf*(1.-mixWeight-skyWeight);
    if(mixWeight>0.){pdf+=mixWeight*portalPdf(p,ray);}
    if(skyWeight>0.){pdf+=skyWeight*skyPdf(ray);}
    let weight=brdf/pdf;
    energy*=weight;
    let hit=trace(p,ray,false);
    if(bounce==0u){ambient=1.-weight*(1.-smoothstep(0.,.6,hit.x));}
    if(hit.y<0.){
      radiance+=energy*environment(ray);
      break;
    }
    let face=faces[u32(hit.y)];
    p+=ray*hit.x;
    let model=instances[u32(hit.z)];
    n=normalize((transpose(model.inverse)*vec4f(normal(face),0.)).xyz);
    if(dot(n,ray)>0.){n=-n;}
    energy*=model.colorRoot.rgb;
    let cosSun=max(dot(n,params.sun.xyz),0.);
    if(cosSun>0. && trace(p+n*eps,params.sun.xyz,true).y<0.){
      radiance+=energy*params.light.rgb*(cosSun/pi);
    }
    if(bounce>=2u){
      let rr=clamp(max(energy.x,max(energy.y,energy.z)),.1,.95);
      if(rand()>rr){break;}
      energy/=rr;
    }
  }
  // Online temporal accumulation at an unchanged camera; reset on any scene edit.
  let old=history[index];
  let rate=1./f32(params.frame+1u);
  let rgb=mix(bitcast<vec3f>(old.xyz),radiance,rate);
  let y=dot(radiance,vec3f(.2126,.7152,.0722));
  let moments=mix(unpack2x16float(old.w),vec2f(min(y*y,65000.),ambient),rate);
  history[index]=vec4u(bitcast<vec3u>(rgb),pack2x16float(moments));
  let mu=dot(rgb,vec3f(.2126,.7152,.0722));
  var variance=max(moments.x-mu*mu,0.)*rate;
  var diffuse=rgb;
  if(params.frame+1u==params.reuseAt && transmission<.01){
    let prev=params.previousView*vec4f(primary,1.);
    let clip=params.previousProjection*prev;
    let uv=clip.xy/clip.w*vec2f(.5,-.5)+.5;
    if(clip.w>0. && all(uv>=vec2f(0)) && all(uv<vec2f(1))){
      let q=vec2u(uv*vec2f(size));
      let surface=textureLoad(previousGuide,q,0);
      let depthError=abs(surface.a+prev.z);
      let tolerance=max(.002,abs(prev.z)*.0015);
      if(dot(surface.xyz,g.xyz)>.97 && depthError<tolerance){
        let oldLight=textureLoad(previousLight,q,0);
        let range=vec3f(.02+2.*sqrt(variance+oldLight.a));
        let safe=clamp(oldLight.rgb,rgb-range,rgb+range);
        let confidence=.42*(1.-depthError/tolerance);
        diffuse=mix(rgb,safe,confidence);
        variance=variance*(1.-confidence)*(1.-confidence)+oldLight.a*confidence*confidence;
      }
    }
  }
  textureStore(result,xy,vec4f(diffuse,variance));
  textureStore(ao,xy,vec4f(saturate(moments.y),spec));
}
