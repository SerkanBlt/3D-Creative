import {expect,it} from 'vitest';
import {bakeAtlas,bakeFaceMask} from './bakeAtlas';

const light={direction:[0,1,0] as [number,number,number],energy:1,sun:[1,1,1]};
const part=(s:number)=>({vertices:[0,0,0,s,0,0,0,0,s],color:[1,1,1],wall:false});

it('ışın arama ağacında tüm yüzeyleri bir kez içerir ve dal sonuna atlar',()=>{
  const parts=Array.from({length:80},(_,i)=>{
    const p=part(i%9===0?8:.15);
    p.vertices=p.vertices.map((v,k)=>v+(k%3===0?i%5:k%3===1?i%3:0));
    return p;
  });
  const {nodes}=bakeAtlas({...light,parts});
  const seen:number[]=[];
  function visit(index:number):number{
    const end=nodes[index*8+3],face=nodes[index*8+7];
    expect(end).toBeGreaterThan(index);
    if(face<0)expect(visit(visit(index+1))).toBe(end);
    else{
      expect(end).toBe(index+1);
      seen.push(face);
    }
    return end;
  }
  expect(visit(0)).toBe(nodes.length/8);
  expect(seen.sort((a,b)=>a-b)).toEqual(parts.map((_,i)=>i));
});

it('farklı boyuttaki ışık alanlarını çakıştırmadan asıl yüzey sırasına bağlar',()=>{
  const atlas=bakeAtlas({...light,parts:[part(.1),part(4),part(0),part(2)]});
  const used=new Set<number>();
  for(const {id,x,y,size,detail} of atlas.tiles){
    const uv=atlas.uv.slice(id*6,id*6+6).map(t=>t*atlas.size);
    if(detail)expect(uv).toEqual([x+.5,y+.5,x+.5,y+.5,x+.5,y+.5]);
    else expect(uv).toEqual([x+1.5,y+1.5,x+size-1.5,y+1.5,x+1.5,y+size-1.5]);
    for(let j=y;j<y+size;j+=8)for(let i=x;i<x+size;i+=8){
      const key=j*atlas.size+i;
      expect(used.has(key)).toBe(false);
      used.add(key);
    }
  }
  expect(atlas.groupCount).toBeLessThan(used.size);
  expect(atlas.nodes[3]).toBe(atlas.nodes.length/8);
});

it('ince detayları 64 yüzeylik gruplara ayırır ve son eksik grubu korur',()=>{
  const atlas=bakeAtlas({...light,parts:Array(129).fill(part(.02))});
  expect(atlas.groupCount).toBe(3);
  expect([...atlas.blocks.slice(0,12)]).toEqual([0,0,64,12,0,0,64,76,0,0,1,140]);
  expect([...atlas.blocks.slice(12)]).toEqual(Array.from({length:129},(_,i)=>i));
});

it('yoğun sahnede ışık alanlarını doku sınırında tutar',()=>{
  const atlas=bakeAtlas({...light,parts:Array(1300).fill(part(5))});
  expect(atlas.tiles.every(t=>t.x+t.size<=atlas.size && t.y+t.size<=atlas.size)).toBe(true);
});

it('65536 üçgeni aşan sahneyi küçük yüzeyleri tek piksele indirerek sığdırır',()=>{
  const parts=[part(5),...Array(400000).fill(part(.12)),...Array(200000).fill(part(.02))];
  const atlas=bakeAtlas({...light,parts});
  const used=new Uint8Array(atlas.size**2);
  let clash=0;
  for(const {x,y,size} of atlas.tiles){
    if(x+size>atlas.size||y+size>atlas.size)clash++;
    for(let j=y;j<y+size;j++)for(let i=x;i<x+size;i++)clash+=used[j*atlas.size+i]++;
  }
  expect(clash).toBe(0);
  // The large surface keeps its resolution. Medium ones do as far as they fit.
  expect(atlas.tiles.find(t=>t.id===0)!.size).toBe(64);
  expect(atlas.tiles.filter(t=>!t.detail).length).toBeGreaterThan(200000);
  const faces=new Uint8Array(parts.length);
  for(let i=7;i<atlas.nodes.length;i+=8)if(atlas.nodes[i]>=0)faces[atlas.nodes[i]]++;
  expect(faces.subarray(0,400001).every(n=>n===1)).toBe(true);
},20000);

it('yuvarlak kenarların boş piksellerini ışık filtresinin dışında tutar',()=>{
  const atlas=bakeAtlas({...light,parts:[part(.02),part(4),part(.01)]});
  const mask=bakeFaceMask(atlas);
  for(const {id,x,y,detail,size} of atlas.tiles){
    const start=y*atlas.size+x;
    expect(mask[start]).toBe(id+1);
    expect(mask[start+1]).toBe(detail?0:id+1);
    expect(mask[start+atlas.size]).toBe(detail?0:id+1);
    expect(mask[start+(size-1)*(atlas.size+1)]).toBe(0);
  }
});
