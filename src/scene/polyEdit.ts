import {remapFaces} from '../project/faceCoverings';
import {Box3,Color,Mesh,ShapeUtils,Vector2,Vector3} from 'three/webgpu';
import {pack} from '../project/modelAsset';
import {modelColors} from './assetGeometry';
import type {Component} from '../project/configuration';

export type Action='extrude'|'inset'|'bevel'|'loop'|'sharp';
export interface Options {action:Action;amount:number;segments:number;individual:boolean;axis:'normal'|'x'|'y'|'z';slide:number}
// The optional tint is a packed sRGB colour from the model.
export type Corner={p:Vector3;uv:Vector2;n?:Vector3;tint?:number};
type Face=Corner[];
const parentFace=new WeakMap<Face,Face>();
const vec=()=>new Vector3();
const corner=(p:Vector3,uv=new Vector2(),n?:Vector3,tint?:number):Corner=>({p,uv,n,tint});
export const vertexKey=(p:Vector3)=>[p.x,p.y,p.z].map(x=>Math.round(x*1e6)).join(',');
export const edgeId=(a:Corner,b:Corner)=>[vertexKey(a.p),vertexKey(b.p)].sort().join('/');
const blend=(a:Corner,b:Corner,t:number)=>corner(a.p.clone().lerp(b.p,t),a.uv.clone().lerp(b.uv,t),undefined,a.tint);
export const edges=(f:Face)=>f.map((a,i)=>({a,b:f[(i+1)%f.length],id:edgeId(a,f[(i+1)%f.length]),i}));
export const normal=(f:Face)=>edges(f).reduce((v,{a,b})=>v.add(vec().crossVectors(a.p,b.p)),vec()).normalize();
function indexed(faces:Face[]){
  const map=new Map<string,number[]>();
  faces.forEach((f,i)=>edges(f).forEach(({id})=>{
    if(!map.has(id))map.set(id,[]);
    map.get(id)!.push(i);
  }));
  return map;
}

// Reconstruct polygon boundaries across UV seams. Keep triangles if a region has holes.
function boundary(group:Face[]){
  const remaining=new Map<string,{a:Corner;b:Corner}>();
  for(const f of group)for(const e of edges(f)){
    if(!remaining.delete(e.id))remaining.set(e.id,e);
  }
  const next=new Map([...remaining.values()].map(e=>[vertexKey(e.a.p),e]));
  if(next.size!==remaining.size||next.size<3)return;
  const start=next.keys().next().value!;
  let k=start;
  const loop:Face=[];
  while(next.has(k)){
    const {a,b}=next.get(k)!;loop.push(a);next.delete(k);k=vertexKey(b.p);
  }
  if(!next.size&&k===start)return loop;
}

export function topology(mesh:Mesh,counts?:number[]){
  const g=mesh.geometry,{position,normal:n,uv}=g.attributes;
  const count=(g.index?.count??position.count)/3;
  const colors=modelColors(mesh);
  const read=(i:number)=>{
    const j=g.index?.getX(i)??i;
    return corner(vec().fromBufferAttribute(position,j).multiply(mesh.scale),
      new Vector2(uv?.getX(j)??0,uv?.getY(j)??0),n?vec().fromBufferAttribute(n,j):undefined,
      colors&&new Color().fromBufferAttribute(colors,j).getHex());
  };
  const triangles=Array.from({length:count},(_,i)=>[read(i*3),read(i*3+1),read(i*3+2)]);
  const faces:Face[]=[],lookup:number[]=[],visited=new Set<number>();
  const links=counts?null:indexed(triangles);
  let cursor=0;
  for(let i=0;i<count;i++){
    if(visited.has(i))continue;
    const ids=[i],axis=normal(triangles[i]);
    visited.add(i);
    if(counts){
      const length=counts[cursor++]??1;
      for(let j=1;j<length&&i+j<count;j++){ids.push(i+j);visited.add(i+j);}
    }else for(const id of ids)for(const e of edges(triangles[id])){
      for(const other of links!.get(e.id)??[]){
        if(visited.has(other)||axis.dot(normal(triangles[other]))<.9999999)continue;
        visited.add(other);ids.push(other);
      }
    }
    const polygon=ids.length>1&&boundary(ids.map(id=>triangles[id]));
    if(polygon){
      ids.forEach(id=>lookup[id]=faces.length);faces.push(polygon);
    }else for(const id of ids){
      if(normal(triangles[id]).lengthSq()===0)continue;
      lookup[id]=faces.length;faces.push(triangles[id]);
    }
  }
  const vertices=new Map<string,Corner>();
  for(const f of faces)for(const v of f)vertices.set(vertexKey(v.p),v);
  return {faces,lookup,links:indexed(faces),vertices};
}
export type Topology=ReturnType<typeof topology>;

function ring(f:Face,widths:number[]){
  const axis=normal(f);
  return f.map((v,i)=>{
    const j=(i+f.length-1)%f.length;
    const u=vec().subVectors(v.p,f[j].p).normalize(),w=vec().subVectors(f[(i+1)%f.length].p,v.p).normalize();
    const a=vec().crossVectors(axis,u),b=vec().crossVectors(axis,w);
    const cos=a.dot(b),det=1-cos*cos;
    const shift=det<1e-9?a.multiplyScalar(widths[i]):a.multiplyScalar((widths[j]-cos*widths[i])/det)
      .addScaledVector(b,(widths[i]-cos*widths[j])/det);
    return corner(v.p.clone().add(shift),v.uv,undefined,v.tint);
  });
}

function region(faces:Face[],ids:number[],o:Options){
  const selected=new Set(ids);
  const out=faces.filter((_,i)=>!selected.has(i));
  const groups=o.individual?ids.map(i=>[faces[i]]):[ids.map(i=>faces[i])];
  for(const group of groups){
    const loops=o.action==='inset'?[boundary(group)]:group;
    const axis=o.axis==='normal'?group.reduce((sum,f)=>sum.add(normal(f)),vec()).normalize():
      vec().setComponent({x:0,y:1,z:2}[o.axis],1);
    const links=indexed(group);
    if(axis.lengthSq()<.001)throw Error('Yön seçin veya yüzleri ayrı işleyin.');
    for(const f of loops){
      if(!f)throw Error('Tek bir bağlantılı bölge seçin veya ayrı yüzleri kullanın.');
      const top=o.action==='inset'?ring(f,f.map(()=>o.amount)):f.map(v=>corner(v.p.clone().addScaledVector(axis,o.amount),v.uv,undefined,v.tint));
      if(o.action==='inset'&&edges(f).some(({a,b,i})=>vec().subVectors(b.p,a.p).dot(vec().subVectors(top[(i+1)%f.length].p,top[i].p))<=0))
        throw Error('İç mesafeyi küçültün.');
      parentFace.set(top,o.action==='inset'?group[0]:f);
      out.push(top);
      for(const {a,b,id,i} of edges(f)){
        if(links.get(id)?.length!==1)continue;
        const j=(i+1)%f.length;
        out.push([corner(a.p,undefined,undefined,a.tint),corner(b.p,new Vector2(1,0),undefined,b.tint),
          corner(top[j].p,new Vector2(1,1),undefined,b.tint),corner(top[i].p,new Vector2(0,1),undefined,a.tint)]);
      }
    }
  }
  return out;
}

function cut(t:Topology,id:string,o:Options){
  const splits=new Map<number,Face[]>(),queue=[{id,reverse:false}];
  for(const step of queue)for(const i of t.links.get(step.id)??[]){
    const f=t.faces[i];
    if(f.length!==4||splits.has(i))continue;
    const e=edges(f).find(e=>e.id===step.id)!;
    const a=e.a,b=e.b,c=f[(e.i+2)%4],d=f[(e.i+3)%4];
    const reverse=(vertexKey(a.p)>vertexKey(b.p))!==step.reverse;
    const strips:Face[]=[];
    let left=a,right=d;
    for(let k=1;k<=o.segments+1;k++){
      const s=k===o.segments+1?1:(k+(reverse?-1:1)*o.slide)/(o.segments+1);
      const l=blend(a,b,s),r=blend(d,c,s);
      strips.push([left,l,r,right]);left=l;right=r;
    }
    for(const strip of strips)parentFace.set(strip,f);
    splits.set(i,strips);
    queue.push({id:edgeId(d,c),reverse:(vertexKey(d.p)>vertexKey(c.p))!==reverse});
  }
  if(!splits.size)throw Error('Loop Cut için dörtgen yüzün bir kenarını seçin.');
  return t.faces.flatMap((f,i)=>splits.get(i)??[f]);
}

function bevel(t:Topology,selection:Set<string>,o:Options){
  const {faces,links}=t;
  const chosen=new Set([...selection].filter(id=>links.get(id)?.length===2));
  if(!chosen.size)throw Error('İki yüzün birleştiği bir kenar seçin.');
  const out=faces.map(f=>{
    const widths=edges(f).map(({id})=>chosen.has(id)?o.amount:0);
    if(!widths.some(Boolean))return f;
    const next=ring(f,widths);
    if(edges(f).some(({a,b,i})=>vec().subVectors(b.p,a.p).dot(vec().subVectors(next[(i+1)%f.length].p,next[i].p))<=0))
      throw Error('Pah genişliğini küçültün.');
    return next;
  });
  const ends=new Map<string,Face[]>();
  const end=(v:Corner,path:Face)=>{
    const k=vertexKey(v.p);
    if(!ends.has(k))ends.set(k,[]);
    ends.get(k)!.push(path);
  };
  for(const id of chosen){
    const [i,j]=links.get(id)!;
    const {a,b,i:k}=edges(faces[i]).find(e=>e.id===id)!;
    const na=normal(faces[i]),nb=normal(faces[j]);
    const arc=(v:Corner,l:number)=>{
      const from=out[i][l],to=out[j][faces[j].findIndex(p=>vertexKey(p.p)===vertexKey(v.p))];
      const path:Face=[];
      for(let n=0;n<=o.segments;n++){
        const u=n/o.segments;
        const p=from.p.clone().multiplyScalar((1-u)**2).addScaledVector(v.p,2*u*(1-u)).addScaledVector(to.p,u*u);
        path.push(corner(p,from.uv.clone().lerp(to.uv,u),o.segments>1?na.clone().lerp(nb,u).normalize():undefined,from.tint));
      }
      return path;
    };
    const left=arc(a,k),right=arc(b,(k+1)%faces[i].length);
    for(let n=0;n<o.segments;n++)out.push([right[n],left[n],left[n+1],right[n+1]]);
    end(a,left.slice().reverse());end(b,right);
  }
  // Cap the rounded corners or splice the arc into the adjacent end face.
  for(const [id,paths] of ends){
    const path=paths[0].slice(),rest=paths.slice(1);
    while(rest.length){
      const idx=rest.findIndex(p=>vertexKey(p[0].p)===vertexKey(path.at(-1)!.p));
      if(idx>=0)path.push(...rest.splice(idx,1)[0].slice(1));
      else{
        const j=rest.findIndex(p=>vertexKey(p.at(-1)!.p)===vertexKey(path[0].p));
        if(j<0)break;
        path.unshift(...rest.splice(j,1)[0].slice(0,-1));
      }
    }
    if(rest.length)throw Error('Bu köşede bitişik kenarları birlikte seçin.');
    // Two perpendicular bevels can already share a complete miter arc.
    if(path.every((v,i)=>vertexKey(v.p)===vertexKey(path[path.length-1-i].p)))continue;
    if(vertexKey(path[0].p)===vertexKey(path.at(-1)!.p))path.pop();
    else{
      let inserted=false;
      for(let i=0;i<faces.length;i++){
        const k=out[i].findIndex(v=>vertexKey(v.p)===id);
        if(k<0)continue;
        const f=out[i],axis=normal(f);
        if(path.some(v=>Math.abs(axis.dot(vec().subVectors(v.p,f[k].p)))>1e-5))continue;
        out[i]=[...f.slice(0,k),...path.map(v=>corner(v.p,f[k].uv,undefined,f[k].tint)),...f.slice(k+1)];
        inserted=true;break;
      }
      if(inserted)continue;
    }
    if(path.length>=3){
      const center=corner(path.reduce((sum,v)=>sum.add(v.p),vec()).divideScalar(path.length),undefined,undefined,path[0].tint);
      for(const {a,b} of edges(path))out.push([a,b,center]);
    }
  }
  return out;
}

export function triangles(f:Face){
  if(f.length===3)return [[0,1,2]];
  const n=normal(f),u=vec().subVectors(f[1].p,f[0].p).normalize(),v=vec().crossVectors(n,u);
  return ShapeUtils.triangulateShape(f.map(({p})=>new Vector2(p.dot(u),p.dot(v))),[]);
}

export function editedFaces(t:Topology,selected:string[],o:Options){
  if(!selected.length)throw Error('Önce bir yüz veya kenar seçin.');
  if(!Number.isFinite(o.amount)||!Number.isInteger(o.segments)||o.segments<1||o.segments>32||Math.abs(o.slide)>=1)
    throw Error('Geçersiz araç ayarları.');
  if(o.action==='extrude'?!o.amount:(o.action==='bevel'||o.action==='inset')&&o.amount<=0)throw Error('Geçerli bir mesafe girin.');
  const sharpen=new Set<number>();
  if(o.action==='sharp')for(const id of selected)for(const i of t.links.get(id)??[])sharpen.add(i);
  const faces=o.action==='bevel'?bevel(t,new Set(selected),o):o.action==='loop'?cut(t,selected[0],o):
    o.action==='sharp'?t.faces.map((f,i)=>sharpen.has(i)?f.map(v=>corner(v.p,v.uv,undefined,v.tint)):f):
    region(t.faces,selected.map(Number),o);
  return faces;
}

export function editSurface(mesh:Mesh,part:Component,t:Topology,selected:string[],o:Options):Component{
  const faces=editedFaces(t,selected,o);
  const next=packSurface(part,t,faces,o.action==='bevel');
  if((part.faceColors||part.faceCoverings)&&(o.action==='loop'||o.action==='inset'||o.action==='extrude')){
    const indices=new Map(t.faces.map((f,i)=>[f,i]));
    const ids=faces.map(f=>indices.get(f)??indices.get(parentFace.get(f)!));
    next.faceColors=remapFaces(part.faceColors,ids);
    next.faceCoverings=remapFaces(part.faceCoverings,ids);
  }
  return next;
}

export function packSurface(part:Component,t:Topology,faces:Face[],bevel=false):Component{
  const bounds=new Box3(),before=new Box3();
  for(const f of t.faces)for(const v of f)before.expandByPoint(v.p);
  for(const f of faces)for(const v of f)bounds.expandByPoint(v.p);
  const center=bounds.getCenter(vec()),dims=bounds.getSize(vec()).toArray();
  const offset=center.clone().sub(before.getCenter(vec())).add(vec().fromArray(part.offset??[0,0,0])).toArray();
  const data:number[]=[],counts:number[]=[];
  const colors=t.faces.some(f=>f[0].tint!==undefined)?[] as number[]:undefined;
  for(const f of faces){
    const tris=triangles(f),axis=normal(f);
    if(!tris.length||!axis.lengthSq())throw Error('Yüz oluşturulamadı. Seçimi veya mesafeyi değiştirin.');
    counts.push(tris.length);
    for(const tri of tris)for(const i of tri){
      const {p,n,uv}=f[i],norm=n??axis;
      data.push(p.x-center.x,p.y-center.y,p.z-center.z,norm.x,norm.y,norm.z,uv.x,uv.y);
      const tint=f[i].tint??0xffffff;
      colors?.push(tint>>16,tint>>8&255,tint&255);
    }
  }
  const packed=pack(new Uint8Array(new Float32Array(data).buffer));
  const {mesh:previous,scale,rotation,offset:priorOffset,edge}=part;
  const beforeBevel=bevel?{faceImages:part.faceImages,faceCoverings:part.faceCoverings,faceColors:part.faceColors,mesh:previous,scale,rotation,offset:priorOffset,edge}:undefined;
  return {...part,beforeBevel,edge:undefined,scale:undefined,rotation:undefined,offset,mesh:{
    name:'Studio',dims,counts,data:packed,...(colors?{colors:pack(new Uint8Array(colors))}:{}),color:'#ffffff',roughness:.7,metalness:0,opacity:1}};
}
