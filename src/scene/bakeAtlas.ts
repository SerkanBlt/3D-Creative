import { Box3, Vector3 } from 'three';
import type { bakeInput } from './SceneBake';

type Tile={id:number;size:number;x:number;y:number;detail:boolean;area:number};

export type BakeInput=ReturnType<typeof bakeInput>;

// Each face has its own padded tile. Keep original triangle order for uv1,
// independently of the atlas packing and spatial traversal orders.
export function bakeAtlas(input:BakeInput){
  const count=input.parts.reduce((n,p)=>n+p.vertices.length/9,0);
  if(!count)throw new Error('Işık hesaplanacak yüzey yok.');
  // Beyond this count, small triangles share the atlas as single texels.
  const dense=count>65536;
  const faces=new Float32Array(count*16);
  const bounds:Box3[]=[];
  const tiles:Tile[]=[];
  const occluders:number[]=[];
  for(const {vertices,color,wall,triangleColors} of input.parts){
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
      const detail=!wall && area<.004;
      if(!detail || area>=.001)occluders.push(id);
      tiles.push({id,size:dense&&detail?1:Math.max(8,size),x:0,y:0,detail,area});
      const tint=triangleColors?triangleColors.slice(i/3,i/3+3):color;
      faces.set([...a,0,...b,0,...c,0,...tint,Number(wall)],id*16);
    }
  }

  const size=dense?fitDense(tiles):count<1000?512:count<6000?1024:2048;
  tiles.sort((a,b)=>b.size-a.size);
  while(!dense){
    if(place(tiles,size))break;
    for(const tile of tiles)tile.size=Math.max(8,tile.size-8);
  }
  const uv=new Array<number>(count*6);
  const blocks:number[]=[];
  const details:number[]=[];
  for(const {id,x,y,size:n,detail} of tiles){
    faces[id*16+3]=x;faces[id*16+7]=y;faces[id*16+11]=n;
    if(detail){
      // Hardware, bevels and curved edges need one irradiance value per
      // triangle. Sample the centre of a texel and keep all geometry intact.
      details.push(id);
      for(let i=0;i<3;i++){
        uv[id*6+i*2]=(x+.5)/size;
        uv[id*6+i*2+1]=(y+.5)/size;
      }
      continue;
    }
    const u=(x+1.5)/size,v=(y+1.5)/size,d=(n-3)/size;
    [u,v,u+d,v,u,v+d].forEach((value,i)=>uv[6*id+i]=value);
    for(let j=0;j<n;j+=8)for(let i=0;i<n && i+j<=n+4;i+=8)blocks.push(id,i,j,0);
  }
  const groupCount=blocks.length/4+Math.ceil(details.length/64);
  for(let i=0;i<details.length;i+=64)blocks.push(0,0,Math.min(64,details.length-i),groupCount*4+i);
  const jobs=new Uint32Array(blocks.length+details.length);
  jobs.set(blocks);
  jobs.set(details,blocks.length);

  const nodes=buildBvh(bounds,occluders);
  return {size,uv,tiles,faces,nodes,blocks:jobs,groupCount};
}

function place(tiles:Tile[],size:number){
  let x=0,y=0,height=0;
  for(const tile of tiles){
    if(x+tile.size>size){y+=height;x=height=0;}
    tile.x=x;tile.y=y;
    x+=tile.size;
    height=Math.max(height,tile.size);
  }
  return y+height<=size;
}

// Lower the resolution of the largest tiles if they need over half the atlas. After that,
// the smallest triangles receive one light value each. Every scene fits.
function fitDense(tiles:Tile[]){
  const wanted=tiles.map(t=>t.size);
  const order=tiles.map((_,i)=>i).sort((a,b)=>tiles[b].area-tiles[a].area);
  const total=wanted.reduce((n,s)=>n+s*s,0);
  const large=(cap:number)=>wanted.reduce((n,s)=>s>8?n+Math.min(s,cap)**2:n,0);
  const size=total<=2048*2048*.9?2048:4096;
  for(let budget=size*size*.95;;budget*=.95){
    const cap=[64,48,32,24].find(c=>large(c)<=budget/2)??16;
    let left=budget-tiles.length;
    for(const i of order){
      const tile=tiles[i],side=Math.min(wanted[i],cap);
      if(tile.detail&&wanted[i]===1)continue;
      tile.detail=left<side*side;
      tile.size=tile.detail?1:side;
      if(!tile.detail)left-=side*side;
    }
    if(place([...tiles].sort((a,b)=>b.size-a.size),size))return size;
  }
}

// The shader writes one texel per detail triangle, and only scheduled
// 8x8 blocks for larger triangles. Unwritten padding is not black light.
export function bakeFaceMask({size,faces,blocks,groupCount}:ReturnType<typeof bakeAtlas>){
  const ids=new Uint32Array(size*size);
  const origin=(id:number)=>faces[id*16+7]*size+faces[id*16+3];
  for(let i=0;i<groupCount*4;i+=4){
    const details=blocks[i+3];
    if(details){
      for(let j=0;j<blocks[i+2];j++){
        const id=blocks[details+j];
        ids[origin(id)]=id+1;
      }
    }else{
      const id=blocks[i];
      let start=origin(id)+blocks[i+1]+blocks[i+2]*size;
      for(let row=0;row<8;row++,start+=size)ids.fill(id+1,start,start+8);
    }
  }
  return ids;
}

export function buildBvh(bounds:Box3[],occluders:number[]){
  // Depth-first BVH. A miss jumps past the entire subtree without a GPU stack.
  const nodes:number[]=[];
  // A median split can put a long wall in the same branch as tiny fittings.
  // Minimise the expected number of ray tests using surface area times count.
  const costs=new Float64Array(occluders.length);
  const scratch=new Box3();
  const extent=new Vector3();
  function area(){
    const {x,y,z}=scratch.getSize(extent);
    return x*y+y*z+z*x;
  }
  const bins=Array.from({length:32},()=>({box:new Box3(),count:0}));
  // Exact sorting is slow for large groups. Compare evenly spaced planes instead.
  function divide(ids:number[]){
    const n=ids.length,min=Math.ceil(n/16);
    let best=Infinity,split:{key:'x'|'y'|'z';lo:number;scale:number;bin:number}|undefined;
    const bin=(i:number,key:'x'|'y'|'z',lo:number,scale:number)=>Math.min(31,Math.floor((bounds[i].min[key]+bounds[i].max[key]-lo)*scale));
    for(const key of ['x','y','z'] as const){
      let lo=Infinity,hi=-Infinity;
      for(const i of ids){
        const c=bounds[i].min[key]+bounds[i].max[key];
        if(c<lo)lo=c;
        if(c>hi)hi=c;
      }
      if(!(hi>lo))continue;
      const scale=32/(hi-lo);
      for(const b of bins){b.box.makeEmpty();b.count=0;}
      for(const i of ids){
        const b=bins[bin(i,key,lo,scale)];
        b.box.union(bounds[i]);b.count++;
      }
      const left:number[]=[];
      scratch.makeEmpty();
      for(let i=0,count=0;i<31;i++){
        if(bins[i].count)scratch.union(bins[i].box);
        count+=bins[i].count;
        left[i]=count<min?Infinity:count*area();
      }
      scratch.makeEmpty();
      for(let i=30,count=0;i>=0;i--){
        if(bins[i+1].count)scratch.union(bins[i+1].box);
        count+=bins[i+1].count;
        const cost=count<min?Infinity:left[i]+count*area();
        if(cost<best){best=cost;split={key,lo,scale,bin:i};}
      }
    }
    if(!split)return;
    const {key,lo,scale,bin:last}=split;
    const near:number[]=[],far:number[]=[];
    for(const i of ids)(bin(i,key,lo,scale)<=last?near:far).push(i);
    return [near,far];
  }
  function partition(ids:number[],box:Box3){
    const n=ids.length;
    const {x,y,z}=box.getSize(extent);
    let axis:'x'|'y'|'z'=x>y && x>z?'x':y>z?'y':'z';
    let mid=n>>1,best=Infinity;
    const sort=(key:'x'|'y'|'z')=>{
      const center=(i:number)=>bounds[i].min[key]+bounds[i].max[key];
      ids.sort((a,b)=>center(a)-center(b) || a-b);
    };
    if(n>6){
      for(const key of ['x','y','z'] as const){
        sort(key);
        scratch.makeEmpty();
        for(let i=0;i<n-1;i++){
          scratch.union(bounds[ids[i]]);
          costs[i+1]=(i+1)*area();
        }
        scratch.makeEmpty();
        const min=Math.ceil(n/16);
        for(let i=n-1;i>=min;i--){
          scratch.union(bounds[ids[i]]);
          if(n-i<min)continue;
          const cost=costs[i]+(n-i)*area();
          if(cost<best){best=cost;axis=key;mid=i;}
        }
      }
    }
    sort(axis);
    return mid;
  }
  function build(ids:number[]){
    const box=new Box3();
    for(const i of ids)box.union(bounds[i]);
    const offset=nodes.length;
    nodes.push(...box.min,0,...box.max,ids.length===1?ids[0]:-1);
    if(ids.length>1){
      const halves=ids.length>4096?divide(ids):undefined;
      if(halves){build(halves[0]);build(halves[1]);}
      else{
        const mid=partition(ids,box);
        build(ids.slice(0,mid));
        build(ids.slice(mid));
      }
    }
    nodes[offset+3]=nodes.length/8;
  }
  // Sub-centimetre features still cast live shadows, but cannot materially
  // affect diffuse bounce lighting at this atlas resolution.
  build(occluders.length?occluders:[0]);
  return new Float32Array(nodes);
}
