import {Box3,Color,Mesh,Vector3,type BufferGeometry,type Group,type MeshStandardNodeMaterial,type Scene} from 'three/webgpu';
import {buildBvh} from './bakeAtlas';

function equal(a:ArrayLike<number>,b:ArrayLike<number>){
  if(a.length!==b.length)return false;
  for(let i=0;i<a.length;i++)if(a[i]!==b[i])return false;
  return true;
}

// Two-level hierarchy: each distinct model has one local triangle tree.
// Repeated chairs, handles etc. only add a world bound and inverse transform.
export function transportScene(plan:Group|Scene){
  const faces:number[]=[],portals:number[]=[],instances:number[]=[],local:number[]=[],bounds:Box3[]=[];
  const groups=new Map<string,{g:BufferGeometry;root:number;box:Box3}[]>();
  const tints=new Map<BufferGeometry,Color>();
  // Bounce light uses one colour per instance, so average the vertex colours.
  const tint=(mesh:Mesh<BufferGeometry,MeshStandardNodeMaterial>)=>{
    const colors=mesh.material.vertexColors&&mesh.geometry.getAttribute('color');
    if(!colors)return mesh.material.color;
    let mean=tints.get(mesh.geometry);
    if(!mean){
      mean=new Color(0,0,0);
      const sample=new Color();
      for(let i=0;i<colors.count;i++)mean.add(sample.fromBufferAttribute(colors,i));
      tints.set(mesh.geometry,mean.multiplyScalar(1/colors.count));
    }
    return mean.clone().multiply(mesh.material.color);
  };
  const a=new Vector3(),b=new Vector3(),c=new Vector3(),cross=new Vector3();
  for(const mesh of plan.children){
    if(!(mesh instanceof Mesh)||!mesh.visible)continue;
    if(mesh.userData.portal)portals.push(...mesh.userData.portal);
    const g:BufferGeometry=mesh.geometry;
    if(mesh.userData.dielectric||mesh.material.transparent||mesh.matrixWorld.determinant()===0)continue;
    const p=g.attributes.position,index=g.index;
    const key=[p.count,index?.count,p.getX(0),p.getY(0),p.getZ(0)].join('/');
    const group=groups.get(key)??[];
    let model=group.find(m=>m.g===g||(equal(m.g.attributes.position.array,p.array)&&equal(m.g.index?.array??[],index?.array??[])));
    if(!model){
      const triangles:Box3[]=[],offset=faces.length/12;
      const point=(v:Vector3,i:number)=>v.fromBufferAttribute(p,index?index.getX(i):i);
      const box=new Box3();
      for(let i=0;i<(index?.count??p.count);i+=3){
        point(a,i);point(b,i+1);point(c,i+2);
        const bound=new Box3().setFromPoints([a,b,c]);
        b.sub(a);c.sub(a);
        if(cross.crossVectors(b,c).lengthSq()<1e-18)continue;
        faces.push(...a,0,...b,0,...c,0);
        triangles.push(bound.expandByScalar(.00002));
        box.union(bound);
      }
      if(!triangles.length)continue;
      const tree=buildBvh(triangles,triangles.map((_,i)=>i));
      const root=local.length/8;
      for(let i=0;i<tree.length;i+=8){
        tree[i+3]+=root;
        if(tree[i+7]>=0)tree[i+7]+=offset;
        local.push(...tree.subarray(i,i+8));
      }
      model={g,box,root};
      group.push(model);groups.set(key,group);
    }
    bounds.push(model.box.clone().applyMatrix4(mesh.matrixWorld));
    instances.push(...mesh.matrixWorld.clone().invert().elements,...tint(mesh),model.root);
  }
  if(!bounds.length)throw new Error('İzlenecek opak yüzey yok.');
  return {faces:new Float32Array(faces),nodes:buildBvh(bounds,bounds.map((_,i)=>i)),
    local:new Float32Array(local),instances:new Float32Array(instances),
    count:portals.length/12,portals:new Float32Array(portals.length?portals:Array(12).fill(0))};
}
