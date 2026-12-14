import { DataTexture, Float32BufferAttribute, LinearFilter, Mesh, MeshStandardMaterial, NoColorSpace, TextureLoader, Vector3,
  type BufferGeometry, type DirectionalLight, type Group, type HemisphereLight, type Texture } from 'three';
import { desktopBridge } from '../ui/desktopProjectFiles';
import { CyclesSurfaces } from './CyclesSurfaces';
import type { WebGLRenderer } from 'three';

type Result = { image:string; uv:number[] };
// Reserve most directional light for the high-resolution shadow map.
// Cycles still captures skylight, colour bleed and a soft solar penumbra.
const bakedSunShare=.32;
export type BakeStatus = { label:string; busy?:boolean; ready?:boolean; fallback?:boolean };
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
  private controller?:AbortController;
  private watchdog?:number;
  private materials=new Set<MeshStandardMaterial>();
  private details=new CyclesSurfaces();
  restoreSurfaces(){
    this.details.restore();
  }

  recover(){
    this.clear();
    this.report({label:'WebGPU bağlantısı kesildi. Solid görünümüne geçildi.',fallback:true});
  }

  constructor(private renderer:WebGLRenderer,private sun:DirectionalLight,private sky:HemisphereLight,
    private report:(status:BakeStatus)=>void,private draw:()=>void,private engine:'cycles'|'webgpu'){
    this.fullSun=sun.intensity;
  }

  clear(label?:string){
    window.clearTimeout(this.watchdog);
    this.details.dispose();
    this.revision++;
    this.controller?.abort();
    this.controller=undefined;
    if(this.running && this.engine==='cycles')void desktopBridge()?.('cycles_cancel').catch(()=>{});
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
    this.sun.intensity=this.engine==='webgpu'?this.fullSun:this.fullSun*(1-bakedSunShare);
  }

  async start(getPlan:()=>Group|undefined){
    this.clear();
    const plan=getPlan(), send=desktopBridge();
    if(!plan || !surfaces(plan).length)return this.report({label:'Önce bir sahne açın.'});
    const id=this.revision;
    this.running=true;
    const name=this.engine==='webgpu'?'WebGPU':'Cycles';
    this.report({label:name+' · Işık hesaplanıyor',busy:true});
    try{
      const input=bakeInput(plan,this.sun);
      const bind=(map:Texture,uv:number[])=>{
        const current=getPlan();
        if(id!==this.revision || !current){map.dispose();return;}
        map.channel=1;
        map.colorSpace=NoColorSpace;
        map.minFilter=map.magFilter=LinearFilter;
        map.generateMipmaps=false;
        this.map=map;
        this.uv=uv;
        this.apply(current);
        this.draw();
      };
      if(this.engine==='webgpu'){
        const {signal}=this.controller=new AbortController();
        let last='';
        const progress=(stage:string)=>{
          if(id!==this.revision)return;
          window.clearTimeout(this.watchdog);
          this.watchdog=window.setTimeout(()=>{
            if(id!==this.revision)return;
            this.clear('WebGPU yanıt vermedi. Yeniden deneyin.');
            this.draw();
          },15000);
          if(stage!==last)this.report({label:'WebGPU · '+stage,busy:true});
          last=stage;
        };
        progress('Işık hesaplanıyor');
        const {webGpuBake}=await import('./WebGpuBake');
        const update=({pixels,size,uv}:Awaited<ReturnType<typeof webGpuBake>>)=>{
          if(id!==this.revision)return;
          if(this.map instanceof DataTexture){
            this.map.image.data=pixels;
            this.map.needsUpdate=true;
            this.draw();
          }else{
            const texture=new DataTexture(pixels,size,size);
            texture.needsUpdate=true;
            bind(texture,uv);
          }
        };
        update(await webGpuBake(input,signal,update,progress));
      }else{
        if(!send)throw new Error('Cycles için masaüstü uygulamasını kullanın.');
        const result=await send<Result>('cycles_bake',{contents:JSON.stringify(input)});
        if(id!==this.revision)return;
        bind(await new TextureLoader().loadAsync('data:image/png;base64,'+result.image),result.uv);
      }
      if(id===this.revision && this.map)this.report({label:name+' Bake · Gezinmeye hazır',ready:true});
    }catch(error){
      if(id!==this.revision)return;
      const message=error instanceof Error?error.message:String(error);
      if(this.engine==='webgpu' && /external instance|device.*lost|bağlantısı kesildi|GPUDevice|GPU process/i.test(message)){
        this.recover();
      }else{
        this.clear(message || 'Işık dokusu yüklenemedi.');
      }
      this.draw();
    }finally{
      if(id===this.revision){
        window.clearTimeout(this.watchdog);
        this.running=false;
      }
    }
  }
}
