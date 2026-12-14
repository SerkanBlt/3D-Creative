struct Face { a:vec4f, ab:vec4f, ac:vec4f, color:vec4f }
struct Node { lo:vec4f, hi:vec4f }
struct Params { sun:vec3f, width:u32, light:vec3f, samples:u32, start:u32 }
@group(0) @binding(0) var<storage,read> faces:array<Face>;
@group(0) @binding(1) var<storage,read> nodes:array<Node>;
@group(0) @binding(2) var<storage,read> blocks:array<u32>;
@group(0) @binding(3) var<storage,read_write> pixels:array<u32>;
@group(0) @binding(4) var<uniform> params:Params;

const sky=vec3f(.32,.38,.45);
const eps=.0005;

// Front hits only: rays starting inside overlapping solids can escape.
fn trace(p:vec3f, ray:vec3f, shadow:bool)->vec2f {
  let inv=1.0/select(ray,vec3f(1e-8),abs(ray)<vec3f(1e-8));
  var best=vec2f(1e6,-1);
  var i=0u;
  while(i<arrayLength(&nodes)){
    let node=nodes[i];
    let a=(node.lo.xyz-p)*inv;
    let b=(node.hi.xyz-p)*inv;
    let lo=min(a,b);
    let hi=max(a,b);
    if(max(max(lo.x,lo.y),max(lo.z,eps))>min(min(hi.x,hi.y),min(hi.z,best.x))){
      i=u32(node.lo.w);
      continue;
    }
    i++;
    if(node.hi.w<0){continue;}
    let f=faces[u32(node.hi.w)];
    let h=cross(ray,f.ac.xyz);
    let det=dot(f.ab.xyz,h);
    if(det<=1e-9){continue;}
    let s=p-f.a.xyz;
    let u=dot(s,h);
    if(u<0 || u>det){continue;}
    let q=cross(s,f.ab.xyz);
    let v=dot(ray,q);
    if(v<0 || u+v>det){continue;}
    let t=dot(f.ac.xyz,q)/det;
    if(t>eps && t<best.x){
      best=vec2f(t,node.hi.w);
      if(shadow){return best;}
    }
  }
  return best;
}

fn normal(f:Face)->vec3f {
  let n=cross(f.ab.xyz,f.ac.xyz);
  return n/max(length(n),1e-12);
}

fn sunlight(p:vec3f,n:vec3f,l:vec3f)->vec3f {
  let cosine=dot(n,l);
  if(cosine<=0 || trace(p,l,true).y>=0){return vec3f(0);}
  return params.light*cosine;
}

@compute @workgroup_size(8,8)
fn main(@builtin(workgroup_id) group:vec3u,@builtin(local_invocation_id) local:vec3u){
  let base=(params.start+group.x)*4u;
  let detail=blocks[base+3u];
  var id=blocks[base];
  var xy=vec2u(blocks[base+1u],blocks[base+2u])+local.xy;
  if(detail!=0u){
    let lane=local.y*8u+local.x;
    if(lane>=blocks[base+2u]){return;}
    id=blocks[detail+lane];
    xy=vec2u(0);
  }
  let f=faces[id];
  let dst=vec2u(u32(f.a.w),u32(f.ab.w))+xy;
  // Collapsed triangles at the poles of revolved meshes have no tangent
  // frame. A NaN ray would defeat every BVH rejection test.
  let n=normal(f);
  if(dot(n,n)<.5){
    pixels[dst.y*params.width+dst.x]=pack4x8unorm(vec4f(sky,1));
    return;
  }
  // Extend boundary lighting into the padding, never sample an adjacent island.
  let uv=max(vec2f(0),(vec2f(xy)-1.0)/(f.ac.w-3.0));
  // Avoid evaluating exactly on the shared plane of a floor and wall.
  let w=mix(uv/max(1.0,uv.x+uv.y),vec2f(1.0/3.0),select(.003,1.0,detail!=0u));
  let p=f.a.xyz+w.x*f.ab.xyz+w.y*f.ac.xyz+n*eps;
  let axis=select(vec3f(0,1,0),vec3f(1,0,0),abs(n.y)>.9);
  let tangent=normalize(cross(axis,n));
  let bitangent=cross(n,tangent);
  var sum=vec3f(0);
  let phase=fract(dot(vec2f(dst),vec2f(.75487767,.56984029)));
  let samples=select(params.samples,64u,f.color.w>0.0 && params.samples>4u);
  for(var i=0u;i<samples;i++){
    let r=(f32(i)+.5)/f32(samples);
    let angle=6.2831853*fract(phase+f32(i)*.61803399);
    let offset=(cos(angle)*tangent+sin(angle)*bitangent)*sqrt(r);
    let ray=n*sqrt(1.0-r)+offset;
    let hit=trace(p,ray,false);
    if(hit.y<0){
      sum+=sky;
    }else{
      let other=faces[u32(hit.y)];
      let m=normal(other);
      let q=p+hit.x*ray+m*eps;
      // Approximate the remaining diffuse bounces with a hemispherical sky term.
      sum+=other.color.rgb*(sky*(.46+.25*m.y)+sunlight(q,m,params.sun));
    }
  }
  // Direct shadows come exclusively from the live high-resolution shadow map.
  let rgb=max(vec3f(.125),sum/f32(samples));
  pixels[dst.y*params.width+dst.x]=pack4x8unorm(vec4f(rgb,1));
}
