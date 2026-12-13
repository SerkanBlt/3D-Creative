import { Float32BufferAttribute, LinearFilter, Mesh, MeshStandardMaterial, NoColorSpace, TextureLoader, Vector3,
  type BufferGeometry, type DirectionalLight, type Group, type HemisphereLight, type Texture } from 'three';
import { desktopBridge } from '../ui/desktopProjectFiles';
import { CyclesSurfaces } from './CyclesSurfaces';
import type { WebGLRenderer } from 'three';

type Result = { image:string; uv:number[] };
// Reserve most directional light for the high-resolution shadow map.
// Cycles still captures skylight, colour bleed and a soft solar penumbra.
const bakedSunShare=.32;
export type BakeStatus = { label:string; busy?:boolean; ready?:boolean };
function surfaces(plan:Group) {
  return plan.children.filter((mesh): mesh is Mesh<BufferGeometry,MeshStandardMaterial> =>
    mesh instanceof Mesh && mesh.visible && mesh.material instanceof MeshStandardMaterial &&
    !mesh.material.transparent && !('transmission' in mesh.material && mesh.material.transmission));
}

export function bakeInput(plan:Group, sun:DirectionalLight) {
  plan.updateMatrixWorld(true);
  const point=new Vector3();
  const parts=surfaces(plan).map(mesh=>{
    const g=mesh.geometry, position=g.getAttribute('position');
    const vertices:number[]=[];
    for(let i=0;i<(g.index?.count??position.count);i++){
      point.fromBufferAttribute(position,g.index?.getX(i)??i).applyMatrix4(mesh.matrixWorld);
      vertices.push(point.x,point.y,point.z);
    }
    return {vertices,wall:mesh.userData.selection?.kind==='walls',color:mesh.material.color.toArray()};
  });
  return {parts,sun:sun.color.toArray(),energy:sun.intensity*bakedSunShare,
    direction:sun.position.clone().sub(sun.target.position).normalize().toArray()};
}

export class CyclesBake {
  private readonly fullSun:number;
  private map?:Texture;
  private uv:number[]=[];
  private revision=0;
  private running=false;
  private materials=new Set<MeshStandardMaterial>();
  private details=new CyclesSurfaces();
  restoreSurfaces(){
    this.details.restore();
  }

  constructor(private renderer:WebGLRenderer,private sun:DirectionalLight,private sky:HemisphereLight,
    private report:(status:BakeStatus)=>void,private draw:()=>void){
    this.fullSun=sun.intensity;
  }

  clear(label?:string){
    this.details.dispose();
    this.revision++;
    if(this.running)void desktopBridge()?.('cycles_cancel').catch(()=>{});
    this.running=false;
    for(const material of this.materials){
      material.lightMap=null;
      material.needsUpdate=true;
    }
    this.materials.clear();
    this.map?.dispose();
    this.map=undefined;
    this.uv=[];
    this.sun.visible=this.sky.visible=true;
    this.sun.intensity=this.fullSun;
    if(label)this.report({label});
  }

  apply(plan:Group){
    if(!this.map)return;
    this.restoreSurfaces();
    const meshes=surfaces(plan);
    const count=meshes.reduce((n,{geometry:g})=>n+(g.index?.count??g.getAttribute('position').count),0);
    if(this.uv.length!==count*2){
      this.clear('Yüzeyler değişti. Yeniden hesaplayın.');
      return;
    }
    // The same plan can be rebuilt when entering flight mode. Rebind by triangle order.
    this.materials.clear();
    let offset=0;
    for(const mesh of meshes){
      if(mesh.geometry.index){
        const old=mesh.geometry;
        mesh.geometry=old.toNonIndexed();
        old.dispose();
      }
      const end=offset+mesh.geometry.getAttribute('position').count*2;
      mesh.geometry.setAttribute('uv1',new Float32BufferAttribute(this.uv.slice(offset,end),2));
      offset=end;
      const m=mesh.material;
      m.lightMap=this.map;
      // Three divides diffuse irradiance by PI. Cycles already baked that factor.
      m.lightMapIntensity=Math.PI*.93;
      m.needsUpdate=true;
      this.materials.add(m);
    }
    this.details.capture(plan,this.renderer);
    for(const mesh of meshes)this.details.apply(mesh);
    for(const mesh of plan.children){
      if(mesh instanceof Mesh && mesh.material instanceof MeshStandardMaterial && mesh.material.transparent)
        this.details.apply(mesh);
    }
    this.sky.visible=false;
    this.sun.intensity=this.fullSun*(1-bakedSunShare);
    this.report({label:'Cycles Bake · Gezinmeye hazır',ready:true});
  }

  async start(getPlan:()=>Group|undefined){
    this.clear();
    const plan=getPlan(), send=desktopBridge();
    if(!plan || !send || !surfaces(plan).length)return this.report({label:'Önce bir sahne açın.'});
    const id=this.revision;
    this.running=true;
    this.report({label:'Cycles · Işık hesaplanıyor',busy:true});
    try{
      const result=await send<Result>('cycles_bake',{contents:JSON.stringify(bakeInput(plan,this.sun))});
      if(id!==this.revision)return;
      const map=await new TextureLoader().loadAsync('data:image/png;base64,'+result.image);
      const current=getPlan();
      if(id!==this.revision || !current){map.dispose();return;}
      map.channel=1;
      // cycles.py writes linear light values. sRGB decoding would crush thin edges.
      map.colorSpace=NoColorSpace;
      map.minFilter=LinearFilter;
      map.generateMipmaps=false;
      this.map=map;
      this.uv=result.uv;
      this.apply(current);
      this.draw();
    }catch(error){
      if(id===this.revision)this.clear(error instanceof Error?error.message:'Işık dokusu yüklenemedi.');
    }finally{
      if(id===this.revision)this.running=false;
    }
  }
}
