import {Box3,Matrix4,Vector3,type Mesh} from 'three/webgpu';
import {vertexKey,type Topology} from './polyEdit';

export type ElementMode='part'|'vertex'|'edge'|'face';
export function selectedVertices(t:Topology,mode:ElementMode,ids:string[]){
  const keys=new Set<string>();
  for(const id of ids){
    if(mode==='face'){
      for(const v of t.faces[Number(id)]??[])keys.add(vertexKey(v.p));
    }else for(const key of id.split('/'))if(t.vertices.has(key))keys.add(key);
  }
  return keys;
}

// Polygon corners at a UV seam share a position, but retain their own UVs.
export function elementTransform(mesh:Mesh,t:Topology,mode:ElementMode,ids:string[]){
  const keys=selectedVertices(t,mode,ids);
  if(!keys.size)return;
  const frame=new Matrix4().compose(mesh.position,mesh.quaternion,new Vector3(1,1,1));
  const inverse=frame.clone().invert();
  const bounds=new Box3();
  for(const k of keys)bounds.expandByPoint(t.vertices.get(k)!.p.clone().applyMatrix4(frame));
  const moved=new Map<string,Vector3>();
  const affected=t.faces.map(f=>f.map(v=>vertexKey(v.p))).map(keysForFace=>keysForFace.some(k=>keys.has(k))?keysForFace:null);
  function transform(delta:Matrix4){
    const local=inverse.clone().multiply(delta).multiply(frame);
    for(const k of keys)moved.set(k,t.vertices.get(k)!.p.clone().applyMatrix4(local));
    return t.faces.map((f,i)=>{
      const changed=affected[i];
      if(!changed)return f;
      return f.map((v,j)=>({p:moved.get(changed[j])??v.p,uv:v.uv}));
    });
  }
  // The component offset puts packed vertices back into mesh coordinates.
  // Match nearby vertices if Float32 conversion changed a key.
  function restore(next:Topology){
    if(mode==='face')return ids.filter(id=>next.faces[+id]);
    const remap=new Map<string,string>();
    for(const [k,p] of moved){
      const expected=p;
      let best=vertexKey(expected);
      if(!next.vertices.has(best)){
        let min=1e-8;
        for(const [id,v] of next.vertices){
          const d=expected.distanceToSquared(v.p);
          if(d<min){min=d;best=id;}
        }
      }
      remap.set(k,best);
    }
    return ids.map(id=>id.split('/').map(k=>remap.get(k)??k).sort().join('/'))
      .filter(id=>mode==='edge'?next.links.has(id):next.vertices.has(id));
  }
  return {bounds,transform,restore};
}
