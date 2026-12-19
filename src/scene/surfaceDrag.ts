import {BufferGeometry,Float32BufferAttribute,Vector2,Vector3,type Camera,type Mesh} from 'three/webgpu';
import {editedFaces,edges,normal,triangles,vertexKey,type Options,type Topology} from './polyEdit';

// Measure in the current view, using the depth of the picked polygon.
export function dragMeasure(t:Topology,target:string,options:Options,mesh:Mesh,camera:Camera,width:number,height:number){
  const face=options.action==='extrude'||options.action==='inset';
  const f=t.faces[face?Number(target):t.links.get(target)![0]];
  const center=f.reduce((sum,v)=>sum.add(v.p),new Vector3()).divideScalar(f.length);
  const project=(p:Vector3)=>{
    const v=p.clone().applyQuaternion(mesh.quaternion).add(mesh.position).project(camera);
    return new Vector2(v.x*width/2,-v.y*height/2);
  };
  const point=project(center);
  const world=center.clone().applyQuaternion(mesh.quaternion).add(mesh.position).project(camera);
  const unit=world.clone();unit.y+=2/height;
  const meters=unit.unproject(camera).distanceTo(world.unproject(camera));
  const axis=face&&options.axis!=='normal'?new Vector3().setComponent({x:0,y:1,z:2}[options.axis],1):normal(f);
  const direction=project(center.clone().addScaledVector(axis,meters*10)).sub(point);
  const edge=face?undefined:edges(f).find(e=>e.id===target);
  const along=edge?project(edge.b.p).sub(project(edge.a.p)):new Vector2();
  // Loop Cut starts at the lexicographically first endpoint in polyEdit.
  if(edge&&target.split('/')[0]!==vertexKey(edge.a.p))along.negate();
  return (dx:number,dy:number,segments:number):Options=>{
    const delta=new Vector2(dx,dy);
    if(options.action==='loop'){
      const ratio=along.length()>8?delta.dot(along)/along.lengthSq():dx/width;
      const slide=Math.min(.95,Math.max(-.95,options.slide+ratio*(segments+1)));
      return {...options,segments,slide:Math.round(slide*100)/100};
    }
    let amount=delta.length()*meters;
    if(options.action==='extrude'){
      const projected=direction.length()>1?delta.dot(direction)*10/direction.lengthSq():0;
      const pixels=Math.abs(projected)>.25*delta.length()?projected:Math.abs(dy)>=Math.abs(dx)?-dy:dx;
      amount=pixels*meters;
    }
    return {...options,segments,amount:Math.max(-10,Math.min(10,Math.round(amount*1e5)/1e5))};
  };
}

// Reuse the GPU buffers for as long as the vertex count stays constant.
// Packing and project validation happen once at the end of the gesture.
export function liveSurface(mesh:Mesh,t:Topology,keys:string[]){
  const original=mesh.geometry;
  const memo=new WeakMap<Topology['faces'][number],{tri:number[][];axis:Vector3}>();
  function describe(f:Topology['faces'][number]){
    let entry=memo.get(f);
    if(!entry){
      entry={tri:triangles(f),axis:normal(f)};
      if(!entry.tri.length||!entry.axis.lengthSq())throw Error('Mesafeyi veya seçimi değiştirin.');
      memo.set(f,entry);
    }
    return entry;
  }
  let fill=new BufferGeometry(),lines=new BufferGeometry();
  function buffers(g:BufferGeometry,n:number,solid:boolean){
    if(g.attributes.position?.count===n)return g;
    g.dispose();
    const result=new BufferGeometry();
    result.setAttribute('position',new Float32BufferAttribute(n*3,3));
    if(solid){
      result.setAttribute('normal',new Float32BufferAttribute(n*3,3));
      result.setAttribute('uv',new Float32BufferAttribute(n*2,2));
    }
    return result;
  }
  return {
    update(options:Options|Topology['faces']){
      const faces=Array.isArray(options)?options:editedFaces(t,keys,options);
      let vertexCount=0,lineCount=0;
      for(const f of faces){
        vertexCount+=describe(f).tri.length*3;
        lineCount+=f.length*2;
      }
      fill=buffers(fill,vertexCount,true);lines=buffers(lines,lineCount,false);
      const {position,normal:ns,uv}=fill.attributes;
      let i=0,j=0;
      for(const f of faces){
        const {tri,axis}=describe(f);
        for(const indices of tri)for(const k of indices){
          const v=f[k],n=v.n??axis,p=v.p;
          position.setXYZ(i,p.x/mesh.scale.x,p.y/mesh.scale.y,p.z/mesh.scale.z);
          ns.setXYZ(i,n.x,n.y,n.z);uv.setXY(i++,v.uv.x,v.uv.y);
        }
        for(let k=0;k<f.length;k++){
          const a=f[k].p,b=f[(k+1)%f.length].p;
          lines.attributes.position.setXYZ(j++,a.x,a.y,a.z);
          lines.attributes.position.setXYZ(j++,b.x,b.y,b.z);
        }
      }
      for(const g of [fill,lines]){
        g.boundingSphere=null;
        for(const a of Object.values(g.attributes))a.needsUpdate=true;
      }
      mesh.geometry=fill;
      return lines;
    },
    dispose(){mesh.geometry=original;fill.dispose();lines.dispose();}
  };
}
