import { Box3, Vector3 } from 'three';
import type { bakeInput } from './CyclesBake';

export type BakeInput=ReturnType<typeof bakeInput>;

// Each face has its own padded tile. Keep original triangle order for uv1,
// independently of the atlas packing and spatial traversal orders.
export function bakeAtlas(input:BakeInput){
  const count=input.parts.reduce((n,p)=>n+p.vertices.length/9,0);
  if(!count || count>65536)throw new Error('WebGPU Bake için sahneyi sadeleştirin.');
  const faces=new Float32Array(count*16);
  const bounds:Box3[]=[];
  const tiles:{id:number;size:number;x:number;y:number}[]=[];
  for(const {vertices,color,wall} of input.parts){
    for(let i=0;i<vertices.length;i+=9){
      const id=tiles.length;
      const a=new Vector3().fromArray(vertices,i);
      const b=new Vector3().fromArray(vertices,i+3);
      const c=new Vector3().fromArray(vertices,i+6);
      bounds.push(new Box3().setFromPoints([a,b,c]).expandByScalar(.0001));
      b.sub(a);
      c.sub(a);
      const area=b.clone().cross(c).length()*.5;
      const size=Math.min(64,8*Math.ceil(4*Math.sqrt(area)));
      tiles.push({id,size:Math.max(8,size),x:0,y:0});
      faces.set([...a,0,...b,0,...c,0,...color,Number(wall)],id*16);
    }
  }

  const size=count<1000?512:count<6000?1024:2048;
  tiles.sort((a,b)=>b.size-a.size);
  for(;;){
    let x=0,y=0,height=0;
    for(const tile of tiles){
      if(x+tile.size>size){y+=height;x=height=0;}
      tile.x=x;tile.y=y;
      x+=tile.size;
      height=Math.max(height,tile.size);
    }
    if(y+height<=size)break;
    for(const tile of tiles)tile.size=Math.max(8,tile.size-8);
  }
  const uv=new Array<number>(count*6);
  const blocks:number[]=[];
  for(const {id,x,y,size:n} of tiles){
    faces[id*16+3]=x;faces[id*16+7]=y;faces[id*16+11]=n;
    const u=(x+1.5)/size,v=(y+1.5)/size,d=(n-3)/size;
    [u,v,u+d,v,u,v+d].forEach((value,i)=>uv[6*id+i]=value);
    for(let j=0;j<n;j+=8)for(let i=0;i<n;i+=8)blocks.push(id,i,j,0);
  }

  // Depth-first BVH. A miss jumps past the entire subtree without a GPU stack.
  const nodes:number[]=[];
  function build(ids:number[]){
    const box=new Box3();
    for(const i of ids)box.union(bounds[i]);
    const offset=nodes.length;
    nodes.push(...box.min,0,...box.max,ids.length===1?ids[0]:-1);
    if(ids.length>1){
      const extent=box.getSize(new Vector3());
      const axis=extent.x>extent.y && extent.x>extent.z?'x':extent.y>extent.z?'y':'z';
      const center=(i:number)=>bounds[i].min[axis]+bounds[i].max[axis];
      ids.sort((a,b)=>center(a)-center(b));
      const mid=ids.length>>1;
      build(ids.slice(0,mid));
      build(ids.slice(mid));
    }
    nodes[offset+3]=nodes.length/8;
  }
  build(bounds.map((_,i)=>i));
  return {size,uv,tiles,faces,nodes:new Float32Array(nodes),blocks:new Uint32Array(blocks)};
}
