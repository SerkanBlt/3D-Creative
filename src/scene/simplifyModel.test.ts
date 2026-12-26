import {expect,it} from 'vitest';
import {BoxGeometry,Mesh,MeshStandardMaterial,SphereGeometry,TorusKnotGeometry,Vector3,type BufferGeometry} from 'three';
import {pack,partGeometry,validateAsset,type ModelPart} from '../project/modelAsset';
import {packMesh,weld,type ModelMesh} from '../project/modelMesh';
import {newProject,parseProject,serializeProject} from '../project/project';
import {extractModel} from './importModel';
import {simplifyModel,smoothNormals} from './simplifyModel';

function mesh(g:BufferGeometry):ModelMesh{
  const flat=g.index?g.toNonIndexed():g,{position:p,normal:n,uv}=flat.attributes;
  const data=new Float32Array(p.count*8);
  for(let i=0;i<p.count;i++)data.set([p.getX(i),p.getY(i),p.getZ(i),n.getX(i),n.getY(i),n.getZ(i),uv.getX(i),uv.getY(i)],i*8);
  return {data,index:new Uint32Array(p.count).map((_,i)=>i)};
}
const part=(m:ModelMesh):ModelPart=>({name:'Parça',...packMesh(m),color:'#ffffff',roughness:.5,metalness:0,opacity:1});
const triangles=(m:ModelMesh)=>m.index.length/3;
function flatSphere(detail:number){
  const g=new SphereGeometry(1,detail,detail/2).toNonIndexed();
  g.computeVertexNormals();
  return mesh(g);
}

it('ortak köşeleri birleştirirken üçgenleri ve sırasını değiştirmez',()=>{
  const source=mesh(new BoxGeometry()),shared=weld(source);
  expect(shared.data.length/8).toBe(24);
  shared.index.forEach((from,i)=>expect([...shared.data.subarray(from*8,from*8+8)]).toEqual([...source.data.subarray(i*8,i*8+8)]));
  const packed=part(shared),{vertices,index}=partGeometry(packed);
  expect(vertices).toEqual(shared.data);
  expect(index).toBeInstanceOf(Uint16Array);
  expect(packed.data.length+packed.index!.length).toBeLessThan(pack(new Uint8Array(source.data.buffer)).length*.75);
});

it('65536 köşeden sonra 32 bit dizin kullanır',()=>{
  const {index,vertices}=partGeometry(part(weld(mesh(new SphereGeometry(1,400,200)))));
  expect(vertices.length/8).toBeGreaterThan(65536);
  expect(index).toBeInstanceOf(Uint32Array);
});

it('dizinli modeli projede saklar, bozuk dizini reddeder ve eski biçimi okur',async()=>{
  const {asset}=await extractModel(new Mesh(new BoxGeometry(),new MeshStandardMaterial()),'Kutu');
  const item={id:1,name:'Kutu',x:0,y:0,z:0,a:0,w:1,d:1,h:1,color:'#ffffff',asset};
  const loaded=parseProject(serializeProject({...newProject(),objects:[item]})).objects[0].asset!.parts[0];
  expect(partGeometry(loaded)).toEqual(partGeometry(asset.parts[0]));
  const bad=(index:number[])=>()=>validateAsset({parts:[{...loaded,index:pack(new Uint8Array(new Uint16Array(index).buffer))}]});
  expect(bad([0,1,24])).toThrow('Geçersiz model geometrisi.');
  expect(bad([0,1])).toThrow('Geçersiz model geometrisi.');
  const old={...loaded,index:undefined,data:pack(new Uint8Array(mesh(new BoxGeometry()).data.buffer))};
  validateAsset({parts:[old]});
  expect(partGeometry(old).index).toBeUndefined();
});

it('bütçenin altındaki modele dokunmaz',async()=>{
  const m=weld(mesh(new TorusKnotGeometry()));
  expect((await simplifyModel([{mesh:m,textured:true}]))[0]).toBe(m);
});

it.each([['yumuşak',()=>weld(mesh(new SphereGeometry(1,300,150)))],['düz yüzeyli',()=>weld(flatSphere(300))]] as const)(
  '%s küreyi hedefe indirir ve biçimini korur',async(_,make)=>{
    const source=make(),[result]=await simplifyModel([{mesh:source,textured:false}],9000);
    expect(triangles(source)).toBeGreaterThan(80000);
    expect(triangles(result)).toBeLessThan(10000);
    const at=(i:number,offset=0)=>new Vector3().fromArray(result.data,result.index[i]*8+offset);
    let area=0,flipped=0;
    for(let i=0;i<result.index.length;i+=3){
      const [a,b,c]=[at(i),at(i+1),at(i+2)],center=a.clone().add(b).add(c).divideScalar(3);
      expect(center.length()).toBeGreaterThan(.99);
      const facing=b.clone().sub(a).cross(c.clone().sub(a)).dot(center);
      area+=Math.abs(facing);
      if(facing<0)flipped-=facing;
      expect(at(i,3).dot(a)).toBeGreaterThan(.98);
    }
    // Collapses may turn a few slivers, but no visible area.
    expect(flipped/area).toBeLessThan(.0005);
  });

it('küçük parçaları korur, ağır parçaları sadeleştirir',async()=>{
  const box=weld(mesh(new BoxGeometry())),ball=weld(mesh(new SphereGeometry(1,200,100)));
  const [a,b]=await simplifyModel([{mesh:box,textured:false},{mesh:ball,textured:true}],5000);
  expect(a).toBe(box);
  expect(triangles(b)).toBeLessThan(6000);
});

it('normalleri yumuşatırken keskin kenarları korur',()=>{
  const box=smoothNormals(mesh(new BoxGeometry()));
  for(let i=0;i<box.data.length;i+=8)expect(Math.max(...box.data.subarray(i+3,i+6).map(Math.abs))).toBeCloseTo(1);
});
