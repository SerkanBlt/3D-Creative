import {pack} from './modelAsset';

// Eight floats per vertex: position, normal and UV. Three indices per triangle.
// Vertex colours are packed as 0xRRGGBB in sRGB.
export type ModelMesh={data:Float32Array;index:Uint32Array;colors?:Uint32Array};

// Number vertices whose first words and colours are bitwise equal, in order of appearance.
export function identify(data:Float32Array,words:number,colors?:Uint32Array){
  const bits=new Uint32Array(data.buffer,data.byteOffset,data.length),count=data.length/8;
  let size=16;
  while(size<count*1.5)size*=2;
  const table=new Int32Array(size).fill(-1),first=new Uint32Array(count),ids=new Uint32Array(count);
  let unique=0;
  for(let i=0;i<count;i++){
    let hash=colors?.[i]??0;
    for(let j=0;j<words;j++){
      hash=Math.imul(hash^bits[i*8+j],0x5bd1e995);
      hash^=hash>>>15;
    }
    let slot=hash&(size-1);
    for(;;slot=(slot+1)&(size-1)){
      const id=table[slot];
      if(id<0){table[slot]=unique;first[unique]=i;ids[i]=unique++;break;}
      let j=0;
      while(j<words&&bits[first[id]*8+j]===bits[i*8+j])j++;
      if(j===words&&colors?.[first[id]]===colors?.[i]){ids[i]=id;break;}
    }
  }
  return {ids,first:first.subarray(0,unique)};
}

// Share equal corners without moving a vertex or changing the triangle order.
export function weld({data,index,colors}:ModelMesh):ModelMesh{
  const {ids,first}=identify(data,8,colors);
  if(first.length===data.length/8)return {data,index,colors};
  const shared=new Float32Array(first.length*8);
  first.forEach((from,i)=>shared.set(data.subarray(from*8,from*8+8),i*8));
  return {data:shared,index:index.map(i=>ids[i]),colors:colors&&first.map(i=>colors[i])};
}

export function packMesh({data,index,colors}:ModelMesh):{data:string;index?:string;colors?:string}{
  const bytes=(a:Float32Array|Uint16Array|Uint32Array)=>new Uint8Array(a.buffer,a.byteOffset,a.byteLength);
  const paint=(count:number,at:(i:number)=>number)=>{
    if(!colors)return;
    const rgb=new Uint8Array(count*3);
    for(let i=0;i<count;i++){
      const c=colors[at(i)];
      rgb[i*3]=c>>16;rgb[i*3+1]=c>>8;rgb[i*3+2]=c;
    }
    return {colors:pack(rgb)};
  };
  const count=data.length/8,small=count<=65536?new Uint16Array(index):index;
  if(data.byteLength+small.byteLength<index.length*32)return {data:pack(bytes(data)),index:pack(bytes(small)),...paint(count,i=>i)};
  const flat=new Float32Array(index.length*8);
  index.forEach((from,i)=>flat.set(data.subarray(from*8,from*8+8),i*8));
  return {data:pack(bytes(flat)),...paint(index.length,i=>index[i])};
}
