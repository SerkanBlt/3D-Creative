import {expect,it} from 'vitest';
import {BoxGeometry,Color,Group,InstancedMesh,Matrix4,Mesh,MeshStandardMaterial} from 'three';
import {partGeometry,type ModelImage} from '../project/modelAsset';
import {extractModel} from './importModel';
import {mergeParts,type MeshPart} from './mergeParts';
import {simplifyModel} from './simplifyModel';

const part=(name:string,triangles=1,rest:Partial<MeshPart>={}):MeshPart=>({name,color:'#808080',roughness:.5,metalness:0,opacity:1,
  mesh:{data:new Float32Array(triangles*24).fill(triangles),index:new Uint32Array(triangles*3).map((_,i)=>i)},...rest});

it('sınıra uyan modele dokunmaz',()=>{
  const parts=[part('a'),part('b')];
  expect(mergeParts(parts,2)).toBe(parts);
});

it('yalnızca en küçük parçaları gerektiği kadar birleştirir',()=>{
  const parts=[part('büyük',9),part('vida',1),part('orta',5),part('somun',2),part('pul',3,{color:'#ff0000'})];
  const merged=mergeParts(parts,4);
  expect(merged.map(p=>p.name)).toEqual(['büyük','somun +1','orta','pul']);
  expect(merged[0]).toBe(parts[0]);
  expect([...merged[1].mesh.index]).toEqual([0,1,2,3,4,5,6,7,8]);
  expect([merged[1].mesh.data[0],merged[1].mesh.data[24]]).toEqual([1,2]);
});

it('farklı doku ve saydamlığı karıştırmaz, benzer renkleri son çare olarak birleştirir',()=>{
  const image={w:1,h:1,src:'x'} as ModelImage;
  const merged=mergeParts([part('doku',1,{image}),part('cam',1,{opacity:.99}),part('a',2,{color:'#808080'}),part('b',1,{color:'#818080'}),part('siyah',1,{color:'#000000'})],4);
  expect(merged.map(p=>p.name)).toEqual(['doku','cam','a +1','siyah']);
  const all=Array.from({length:3000},(_,i)=>part('p'+i,1,{color:'#'+(i*5591).toString(16).padStart(6,'0'),roughness:i%7/6,metalness:i%5/4}));
  expect(mergeParts(all)).toHaveLength(500);
  expect(()=>mergeParts([1,2,3].map(i=>part('t'+i,1,{image:{...image}})),2)).toThrow('farklı doku');
});

it('500 parçayı aşan modelin tüm üçgenlerini ve ölçüsünü korur',async()=>{
  const root=new Group(),g=new BoxGeometry(.1,.1,.1);
  for(let i=0;i<1200;i++){
    const mesh=new Mesh(g,new MeshStandardMaterial({color:i%2?'#ff0000':'#0000ff'}));
    mesh.position.x=i%40/10;mesh.position.z=Math.floor(i/40)/10;
    root.add(mesh);
  }
  const {asset,w,d,pieces,triangles}=await extractModel(root,'Montaj',true);
  expect([w,d]).toEqual([4,3]);
  expect(pieces).toEqual({before:1200,after:500});
  expect(triangles).toEqual({before:14400,after:14400});
  expect(asset.parts.reduce((n,p)=>{const {vertices,index}=partGeometry(p);return n+(index?.length??vertices.length/8)/3;},0)).toBe(14400);
});

it('500 renkten fazla kopyayı açar',async()=>{
  const mesh=new InstancedMesh(new BoxGeometry(),new MeshStandardMaterial(),700);
  for(let i=0;i<700;i++){mesh.setMatrixAt(i,new Matrix4().makeTranslation(i/100,0,0));mesh.setColorAt(i,new Color(i*20011));}
  expect((await extractModel(mesh,'Renkli')).asset.parts).toHaveLength(500);
});

it('binlerce orta boy parçayı üçgen bütçesine yaklaştırır',async()=>{
  const g=new BoxGeometry(1,1,1,6,6,6),{position:p,normal:n,uv}=g.attributes;
  const data=new Float32Array(p.count*8);
  for(let i=0;i<p.count;i++)data.set([p.getX(i),p.getY(i),p.getZ(i),n.getX(i),n.getY(i),n.getZ(i),uv.getX(i),uv.getY(i)],i*8);
  const mesh={data,index:new Uint32Array(g.index!.array)},parts=Array(300).fill({mesh,textured:false});
  const total=(await simplifyModel(parts,300*200)).reduce((sum,m)=>sum+m.index.length/3,0);
  expect(mesh.index.length/3).toBe(432);
  expect(total).toBeLessThan(300*220);
});
