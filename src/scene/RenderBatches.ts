import {
  BatchedMesh, Group, InstancedMesh, Matrix4, Mesh, MeshStandardNodeMaterial,
  type BufferGeometry, type Scene,
} from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

type Part=Mesh<BufferGeometry,MeshStandardNodeMaterial>;
type Batch={proxy:InstancedMesh|BatchedMesh;parts:Part[];previous:Matrix4[]};

// Equal dimensions alone are insufficient: cylinders can be rotated in
// geometry space, and two otherwise equal faces may use different UVs.
function identical(a:BufferGeometry,b:BufferGeometry){
  if(a===b)return true;
  const equal=(x:ArrayLike<number>,y:ArrayLike<number>)=>{
    if(x.length!==y.length)return false;
    for(let i=0;i<x.length;i++)if(x[i]!==y[i])return false;
    return true;
  };
  if(a.index && b.index && !equal(a.index.array,b.index.array))return false;
  return Object.keys(a.attributes).every(k=>equal(a.attributes[k].array,b.attributes[k].array));
}

export class RenderBatches {
  private batches:Batch[]=[];
  private fixed:{proxy:Mesh;parts:Part[];matrices:Matrix4[]}[]=[];
  private root=new Group();
  private sources:Mesh[]=[];
  private plan?:Group;
  private materials:unknown[]=[];

  constructor(private multiDraw:boolean){}

  private add(proxy:Batch['proxy'],parts:Part[]){
    proxy.castShadow=parts[0].castShadow;
    proxy.receiveShadow=parts[0].receiveShadow;
    this.batches.push({proxy,parts,previous:[]});
    this.sources.push(...parts);
    this.root.add(proxy);
  }

  private build(plan:Group){
    this.dispose();
    this.plan=plan;
    const groups=new Map<string,Part[]>();
    for(const child of plan.children){
      this.materials.push(child instanceof Mesh?child.material:null);
      if(!(child instanceof Mesh) || !child.visible || child.layers.mask!==1 ||
        !(child.material instanceof MeshStandardNodeMaterial) || child.material.transparent)continue;
      const geometry:BufferGeometry=child.geometry;
      const layout=Object.entries(geometry.attributes).map(([name,a])=>name+':'+a.itemSize).join(',');
      const key=[child.material.uuid,child.castShadow,child.receiveShadow,!!geometry.index,layout].join('/');
      const group=groups.get(key)??[];
      group.push(child);
      groups.set(key,group);
    }
    for(const parts of groups.values()){
      if(parts.length<3)continue;
      const material=parts[0].material;
      const remaining:Part[]=[];
      // Baked parts have unique atlas UVs. Combine their transformed
      // vertices once without adding matrix texture reads to the shader.
      if(material.lightMap){
        // Avoid copying dense rounded geometry already uploaded for reflections.
        const fixed=parts.filter(p=>p.geometry.attributes.position.count<=144 &&
          !p.userData.opening && p.userData.furnitureLeaf===undefined);
        if(fixed.length<3)continue;
        const matrices=fixed.map(p=>{
          if(p.matrixAutoUpdate)p.updateMatrix();
          return p.matrix.clone();
        });
        const geometry=mergeGeometries(fixed.map((p,i)=>p.geometry.clone().applyMatrix4(matrices[i])));
        if(!geometry)continue;
        const proxy=new Mesh(geometry,material);
        proxy.castShadow=fixed[0].castShadow;
        proxy.receiveShadow=fixed[0].receiveShadow;
        this.fixed.push({proxy,parts:fixed,matrices});
        this.root.add(proxy);
        continue;
      }
      const candidates=new Map<string,Part[]>();
      for(const part of parts){
        const g=part.geometry;
        const key=g.type+JSON.stringify('parameters' in g?g.parameters:g.attributes.position.count);
        const set=candidates.get(key)??[];
        set.push(part);
        candidates.set(key,set);
      }
      for(const set of candidates.values()){
        const g=set[0].geometry;
        if(set.length>=3 && set.every(p=>identical(g,p.geometry))){
          this.add(new InstancedMesh(g,material,set.length),set);
        }else remaining.push(...set);
      }
      if(!this.multiDraw || remaining.length<3)continue;
      let vertices=0,indices=0;
      for(const {geometry:g} of remaining){
        vertices+=g.attributes.position.count;
        indices+=g.index?.count??0;
      }
      const batch=new BatchedMesh(remaining.length,vertices,indices,material);
      batch.sortObjects=false;
      batch.frustumCulled=false; // BatchedMesh culls each instance individually.
      for(const part of remaining)batch.addInstance(batch.addGeometry(part.geometry));
      this.add(batch,remaining);
    }
  }

  // Only substitute the meshes during drawing. Picking, exports and the
  // light-map builder always see the original scene in its original order.
  begin(scene:Scene,plan:Group,overrides?:ReadonlyMap<Mesh,unknown>){
    if(this.plan!==plan || this.materials.length!==plan.children.length ||
      plan.children.some((p,i)=>p instanceof Mesh && this.materials[i]!==p.material && !overrides?.has(p)))this.build(plan);
    for(const {proxy,parts,previous} of this.batches){
      // A local tint must not force unrelated batches to be rebuilt.
      proxy.visible=!overrides?.size || !parts.some(part=>overrides.has(part));
      if(!proxy.visible)continue;
      for(const part of parts)part.layers.mask=0;
      let dirty=false;
      for(let i=0;i<parts.length;i++){
        const part=parts[i];
        if(part.matrixAutoUpdate)part.updateMatrix();
        if(previous[i]?.equals(part.matrix))continue;
        (previous[i]??=new Matrix4()).copy(part.matrix);
        proxy.setMatrixAt(i,part.matrix);
        dirty=true;
      }
      if(dirty && proxy instanceof InstancedMesh){
        proxy.instanceMatrix.needsUpdate=true;
        proxy.boundingSphere=null;
      }
    }
    // Mask only the mesh, keeping its selection outline children visible.
    for(const {proxy,parts,matrices} of this.fixed){
      // A drag, opening or animation can move a part independently.
      // Render the original group until its saved pose is restored.
      proxy.visible=parts.every((part,i)=>{
        if(part.matrixAutoUpdate)part.updateMatrix();
        return !overrides?.has(part) && part.matrix.equals(matrices[i]);
      });
      if(proxy.visible)for(const part of parts)part.layers.mask=0;
    }
    scene.add(this.root);
  }

  end(){
    this.root.removeFromParent();
    for(const source of this.sources)source.layers.mask=1;
    for(const {parts} of this.fixed)for(const part of parts)part.layers.mask=1;
  }

  dispose(){
    this.end();
    this.root.clear();
    for(const {proxy} of this.batches)proxy.dispose();
    for(const {proxy} of this.fixed)proxy.geometry.dispose();
    this.fixed=[];
    this.batches=[];
    this.sources=[];
    this.materials=[];
    this.plan=undefined;
  }
}
