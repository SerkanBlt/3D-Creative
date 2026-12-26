import {MeshoptSimplifier} from 'meshoptimizer/simplifier';
import {identify,weld,type ModelMesh} from '../project/modelMesh';

// Common GPUs draw this many triangles smoothly, so only heavier models change.
export const triangleBudget=1000000;
// Largest allowed deviation, relative to the size of each part.
const maxError=.01;

// Flat shaded scans and STL files share no corners. Smooth them across soft
// edges first, otherwise every triangle edge would block the simplifier.
export function smoothNormals({data,index,colors}:ModelMesh,angle=40):ModelMesh{
  const {ids,first}=identify(data,3),faces=index.length/3,limit=Math.cos(angle*Math.PI/180);
  const normals=new Float32Array(index.length),lengths=new Float32Array(faces);
  const starts=new Uint32Array(first.length+1);
  for(let f=0;f<faces;f++){
    const [a,b,c]=[index[f*3]*8,index[f*3+1]*8,index[f*3+2]*8];
    const ux=data[b]-data[a],uy=data[b+1]-data[a+1],uz=data[b+2]-data[a+2];
    const vx=data[c]-data[a],vy=data[c+1]-data[a+1],vz=data[c+2]-data[a+2];
    normals.set([uy*vz-uz*vy,uz*vx-ux*vz,ux*vy-uy*vx],f*3);
    lengths[f]=Math.hypot(normals[f*3],normals[f*3+1],normals[f*3+2]);
    for(let i=0;i<3;i++)starts[ids[index[f*3+i]]+1]++;
  }
  for(let i=0;i<first.length;i++)starts[i+1]+=starts[i];
  const around=new Uint32Array(index.length),next=starts.slice();
  for(let i=0;i<index.length;i++)around[next[ids[index[i]]]++]=Math.floor(i/3);
  const out=new Float32Array(index.length*8);
  for(let i=0;i<index.length;i++){
    const f=Math.floor(i/3),id=ids[index[i]],[nx,ny,nz]=normals.subarray(f*3,f*3+3);
    out.set(data.subarray(index[i]*8,index[i]*8+8),i*8);
    if(!lengths[f])continue;
    let x=0,y=0,z=0;
    for(let k=starts[id];k<starts[id+1];k++){
      const g=around[k],gx=normals[g*3],gy=normals[g*3+1],gz=normals[g*3+2];
      if(gx*nx+gy*ny+gz*nz<limit*lengths[f]*lengths[g])continue;
      x+=gx;y+=gy;z+=gz;
    }
    const length=Math.hypot(x,y,z)||1;
    out.set([x/length,y/length,z/length],i*8+3);
  }
  return weld({data:out,index:index.map((_,i)=>i),colors:colors&&index.map(i=>colors[i])});
}

function reduce(mesh:ModelMesh,target:number,textured:boolean):ModelMesh{
  const source=mesh.data.length/8>mesh.index.length/2?smoothNormals(mesh):mesh;
  const {data,index,colors}=source;
  // Repeating textures use large UVs. Scale them so they do not outweigh the shape.
  let range=1;
  for(let i=0;i<data.length;i+=8)range=Math.max(range,Math.abs(data[i+6]),Math.abs(data[i+7]));
  const uv=textured?.5/range:0;
  const size=colors?8:5,attributes=new Float32Array(data.length/8*size);
  for(let i=0,j=0;i<data.length;i+=8,j+=size){
    attributes.set(data.subarray(i+3,i+8),j);
    if(colors){
      const c=colors[i/8];
      attributes.set([(c>>16)/255,(c>>8&255)/255,(c&255)/255],j+5);
    }
  }
  const run=(flags?:['Permissive'])=>MeshoptSimplifier.simplifyWithAttributes(index,data,8,attributes,size,
    [.5,.5,.5,uv,uv,.5,.5,.5].slice(0,size),null,target*3,maxError,flags)[0];
  let result=run();
  // Dense seams can stop the first pass far from the target.
  if(result.length>target*4.5)result=run(['Permissive']);
  if(!result.length||result.length>=mesh.index.length)return mesh;
  const [compact,count]=MeshoptSimplifier.compactMesh(result);
  const kept=new Float32Array(count*8),tints=colors&&new Uint32Array(count);
  compact.forEach((to,from)=>{
    if(to>=count)return;
    kept.set(data.subarray(from*8,from*8+8),to*8);
    if(tints)tints[to]=colors[from];
  });
  return {data:kept,index:result,colors:tints};
}

// Bring dense models near the budget. The error limit wins over the budget.
export async function simplifyModel(parts:{mesh:ModelMesh;textured:boolean}[],budget=triangleBudget):Promise<ModelMesh[]>{
  const triangles=(m:ModelMesh)=>m.index.length/3;
  const total=parts.reduce((n,p)=>n+triangles(p.mesh),0);
  if(total<=budget)return parts.map(p=>p.mesh);
  await MeshoptSimplifier.ready;
  // Models with thousands of parts need a lower threshold to reach the budget.
  const smallPart=Math.min(500,Math.max(20,Math.floor(budget/parts.length)));
  const small=parts.reduce((n,p)=>n+(triangles(p.mesh)<=smallPart?triangles(p.mesh):0),0);
  const ratio=Math.max(.02,(budget-small)/(total-small));
  const result:ModelMesh[]=[];
  let resumed=performance.now();
  for(const {mesh,textured} of parts){
    const count=triangles(mesh);
    result.push(count<=smallPart?mesh:reduce(mesh,Math.max(smallPart,Math.floor(count*ratio)),textured));
    // Let the progress indicator move.
    if(performance.now()-resumed<30)continue;
    await new Promise(resolve=>setTimeout(resolve));
    resumed=performance.now();
  }
  return result;
}
