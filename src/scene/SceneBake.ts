import { errorText } from '../ui/messages';
import { DataTexture, Float32BufferAttribute, LinearFilter, Mesh, MeshStandardNodeMaterial, NoColorSpace, Vector3,
  type BufferGeometry, type DirectionalLight, type Group, type HemisphereLight } from 'three/webgpu';
import { BakeSurfaces } from './BakeSurfaces';
import type { WebGPURenderer } from 'three/webgpu';

// Weight sunlight reflected by other surfaces. Direct light remains live.
const bounceSunShare=.32;
export type BakeStatus = { label:string; busy?:boolean; ready?:boolean; fallback?:boolean };
function surfaces(plan:Group) {
  return plan.children.filter((mesh): mesh is Mesh<BufferGeometry,MeshStandardNodeMaterial> =>
    mesh instanceof Mesh && mesh.visible && mesh.material instanceof MeshStandardNodeMaterial &&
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
    const colors=mesh.material.vertexColors&&g.getAttribute('color');
    // Studio paints whole triangles. A single RGB sample per triangle is sufficient.
    const samples:number[]=[],{r,g:green,b}=mesh.material.color;
    if(colors)for(let i=0;i<vertices.length/3;i+=3){
      const j=g.index?.getX(i)??i;
      samples.push(colors.getX(j)*r,colors.getY(j)*green,colors.getZ(j)*b);
    }
    return {vertices,...(colors?{triangleColors:samples}:{}),wall:mesh.userData.selection?.kind==='walls',color:mesh.material.color.toArray()};
  });
  return {parts,sun:sun.color.toArray(),energy:sun.intensity*bounceSunShare,
    direction:sun.position.clone().sub(sun.target.position).normalize().toArray()};
}

export class SceneBake {
  private map?:DataTexture;
  get hasMap(){return !!this.map;}
  private uv:number[]=[];
  private revision=0;
  private controller?:AbortController;
  private watchdog?:number;
  private materials=new Set<MeshStandardNodeMaterial>();
  private details=new BakeSurfaces();
  restoreSurfaces(){
    // Three r183 still references UV attributes while releasing GPU geometry. Keep them until geometry disposal.
    this.details.restore(true);
  }

  recover(){
    this.clear();
    this.report({label:'WebGPU bağlantısı kesildi. Solid görünümüne geçildi.',fallback:true});
  }

  constructor(private renderer:WebGPURenderer,private sun:DirectionalLight,private sky:HemisphereLight,
    private report:(status:BakeStatus)=>void,private draw:()=>void,private hybrid=false){}

  clear(label?:string){
    window.clearTimeout(this.watchdog);
    this.details.dispose(true);
    this.revision++;
    this.controller?.abort();
    this.controller=undefined;
    for(const material of this.materials){
      material.lightMap=null;
      material.needsUpdate=true;
    }
    this.materials.clear();
    this.map?.dispose();
    this.map=undefined;
    this.uv=[];
    this.sun.visible=this.sky.visible=true;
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
      const attr=mesh.geometry.getAttribute('uv1');
      if(attr instanceof Float32BufferAttribute&&attr.array.length===end-offset){
        attr.array.set(this.uv.slice(offset,end));attr.needsUpdate=true;
      }else mesh.geometry.setAttribute('uv1',new Float32BufferAttribute(this.uv.slice(offset,end),2));
      offset=end;
      const m=mesh.material;
      const alreadyLit=m.lightMap===this.map;
      m.lightMap=this.map;
      // Three divides diffuse irradiance by PI. The light map already includes that factor.
      m.lightMapIntensity=Math.PI*.93;
      if(!alreadyLit)m.needsUpdate=true;
      this.materials.add(m);
    }
    this.sky.visible=false;
    if(this.hybrid)return;
    // Native WebGPU probe rendering competes with the light-map device for GPU memory.
    // The environment map still supplies reflections in baked mode.
    if(!('device' in this.renderer.backend))this.details.capture(plan,this.renderer);
    for(const mesh of meshes)this.details.apply(mesh);
    for(const mesh of plan.children){
      if(mesh instanceof Mesh && mesh.material instanceof MeshStandardNodeMaterial && mesh.material.transparent)
        this.details.apply(mesh);
    }
  }

  // Keep the previous light map on unchanged surfaces until replacement UVs arrive.
  async start(getPlan:()=>Group|undefined,refresh=false){
    const replacing=refresh&&this.hybrid&&!!this.map;
    if(replacing){
      window.clearTimeout(this.watchdog);
      this.revision++;
      this.controller?.abort();
      this.uv=[];
    }else this.clear();
    const plan=getPlan();
    if(!plan || !surfaces(plan).length)return this.report({label:'Önce bir sahne açın.'});
    const id=this.revision;
    this.report({label:'WebGPU · Işık hesaplanıyor',busy:true});
    try{
      const input=bakeInput(plan,this.sun);
      const bind=(map:DataTexture,uv:number[])=>{
        const current=getPlan();
        if(id!==this.revision || !current){map.dispose();return;}
        map.channel=1;
        map.colorSpace=NoColorSpace;
        map.minFilter=map.magFilter=LinearFilter;
        map.generateMipmaps=false;
        const previous=this.map;
        this.map=map;
        this.uv=uv;
        this.apply(current);
        previous?.dispose();
        this.draw();
      };
      const {signal}=this.controller=new AbortController();
      let last='';
      const progress=(stage:string)=>{
        if(id!==this.revision)return;
        window.clearTimeout(this.watchdog);
        this.watchdog=window.setTimeout(()=>{
          if(id!==this.revision)return;
          if('device' in this.renderer.backend)this.recover();
          else this.clear('WebGPU yanıt vermedi. Yeniden deneyin.');
          this.draw();
        },15000);
        if(stage!==last)this.report({label:'WebGPU · '+stage,busy:true});
        last=stage;
      };
      progress('Işık hesaplanıyor');
      const {webGpuBake}=await import('./WebGpuBake');
      const update=({pixels,size,uv}:Awaited<ReturnType<typeof webGpuBake>>)=>{
        if(id!==this.revision)return;
        if(replacing&&this.map?.image.width===size){
          this.map.image.data=pixels;
          this.map.needsUpdate=true;
          const current=getPlan();
          if(current){this.uv=uv;this.apply(current);this.draw();}
        }else if(this.map&&!replacing){
          this.map.image.data=pixels;
          this.map.needsUpdate=true;
          this.draw();
        }else{
          const texture=new DataTexture(pixels,size,size);
          texture.needsUpdate=true;
          bind(texture,uv);
        }
      };
      // Publish a complete atlas once; partial atlas updates can expose incomplete geometry.
      update(await webGpuBake(input,signal,undefined,progress));
      // Material pipelines and shadow passes are submitted asynchronously.
      // A bound map alone does not mean that the first frame has finished.
      if(id===this.revision && this.map){
        const backend=this.renderer.backend as unknown as {device?:GPUDevice};
        await backend.device?.queue.onSubmittedWorkDone();
      }
      if(id===this.revision && this.map)this.report({label:'WebGPU Bake · Gezinmeye hazır',ready:true});
    }catch(error){
      if(id!==this.revision)return;
      const message=error instanceof Error?error.message:String(error);
      if(/external instance|device.*lost|bağlantısı kesildi|GPUDevice|GPU process/i.test(message)){
        this.recover();
      }else{
        this.clear(errorText(error,'Işık hesaplanamadı. Yeniden deneyin.'));
      }
      this.draw();
    }finally{
      if(id===this.revision){
        window.clearTimeout(this.watchdog);
      }
    }
  }
}
