import {expect,it} from 'vitest';
import {BoxGeometry,Color,InstancedMesh,Matrix4,Mesh,MeshStandardMaterial,Vector3} from 'three';
import {partGeometry,type ModelPart} from '../project/modelAsset';
import {extractModel,importModel} from './importModel';
import {findResource,MissingFiles} from './modelFiles';

// Expand shared vertices back into one corner per triangle point.
function vertices(part:ModelPart){
  const {vertices:v,index}=partGeometry(part);
  return index?new Float32Array([...index].flatMap(i=>[...v.subarray(i*8,i*8+8)])):v;
}

it('tekrarlanan kopyaları konum, ölçek ve aynalamayla tek parçaya açar',async()=>{
  const mesh=new InstancedMesh(new BoxGeometry(),new MeshStandardMaterial({color:'#336699'}),3);
  mesh.name='Sandalye';mesh.position.set(0,1,0);
  mesh.setMatrixAt(0,new Matrix4().makeTranslation(-2,0,0));
  mesh.setMatrixAt(1,new Matrix4().makeTranslation(2,0,0));
  mesh.setMatrixAt(2,new Matrix4().makeScale(-1,2,.5));
  const {asset,w,h,d}=await extractModel(mesh,'Takım');
  expect([w,h,d]).toEqual([5,2,1]);
  expect(asset.parts).toHaveLength(1);
  expect(asset.parts[0]).toMatchObject({name:'Sandalye',color:'#336699'});
  const v=vertices(asset.parts[0]);
  expect(v.length).toBe(3*36*8);
  const at=(i:number)=>new Vector3().fromArray(v,i*8);
  for(let copy=0;copy<3;copy++){
    const center=new Vector3([-2,2,0][copy],1,0);
    for(let i=copy*36;i<(copy+1)*36;i+=3){
      const [a,b,c]=[at(i),at(i+1),at(i+2)],normal=new Vector3().fromArray(v,i*8+3);
      expect(normal.length()).toBeCloseTo(1);
      // Winding and stored normals must both point away from the box centre.
      expect(b.clone().sub(a).cross(c.clone().sub(a)).dot(normal)).toBeGreaterThan(0);
      expect(a.sub(center).dot(normal)).toBeGreaterThan(0);
    }
  }
});

it('farklı renkli kopyaları renge göre ayırır ve toplam boyutu sınırlar',async()=>{
  const make=(count:number)=>new InstancedMesh(new BoxGeometry(),new MeshStandardMaterial(),count);
  const mesh=make(4);
  for(let i=0;i<4;i++){mesh.setMatrixAt(i,new Matrix4().makeTranslation(i,0,0));mesh.setColorAt(i,new Color(i%2?'#ff0000':'#0000ff'));}
  const {asset}=await extractModel(mesh,'Renkli');
  expect(asset.parts.map(p=>[p.color,vertices(p).length/8])).toEqual([['#0000ff',72],['#ff0000',72]]);
  await expect(extractModel(make(400000),'Çok')).rejects.toThrow('çok büyük');
});

it('aynalanmış ve normalsiz modelin yüzlerini dışa bakar tutar',async()=>{
  const g=new BoxGeometry();g.deleteAttribute('normal');
  const mesh=new Mesh(g,new MeshStandardMaterial());mesh.scale.x=-1;
  const v=vertices((await extractModel(mesh,'Ayna')).asset.parts[0]);
  for(let i=0;i<v.length;i+=8)expect(new Vector3().fromArray(v,i).dot(new Vector3().fromArray(v,i+3))).toBeGreaterThan(0);
});

const file=(path:string,folder=true)=>{
  const f=new File(['x'],path.split('/').pop()!);
  Object.defineProperty(f,'webkitRelativePath',{value:folder?path:''});
  return f;
};
it('glTF kaynaklarını klasör yoluna, yoksa benzersiz dosya adına göre bulur',()=>{
  const main=file('scene.gltf',false);
  const files=[file('Paket/eski/scene.bin'),file('Paket/model/scene.gltf'),file('Paket/model/scene.bin'),
    file('Paket/model/textures/Ahşap 1.PNG'),file('Paket/ortak/a.png'),file('Paket/eski/a.png')];
  expect(findResource('scene.bin',main,files)).toBe(files[2]);
  expect(findResource('./textures/Ah%C5%9Fap%201.png?v=2',main,files)).toBe(files[3]);
  expect(findResource('../ortak/a.png',main,files)).toBe(files[4]);
  expect(findResource('C:\\proje\\Ahşap 1.png',main,files)).toBe(files[3]);
  expect(findResource('yok/a.png',main,files)).toBeUndefined();
  expect(findResource('yok.png',main,files)).toBeUndefined();
  const loose=[main,file('a.png',false)];
  expect(findResource('textures/a.png',main,loose)).toBe(loose[1]);
  expect(findResource('https://example.com/x/a.png',main,loose)).toBe(loose[1]);
  expect(new MissingFiles(['a','b','c','d']).message).toBe('Eksik dosyalar: a, b, c ve 1 dosya daha.');
});

it('sıfır yüzey normalli STL dosyasında normalleri üçgenlerden hesaplar',async()=>{
  const bytes=new DataView(new ArrayBuffer(84+50));
  bytes.setUint32(80,1,true);
  [0,0,0,1,0,0,0,1,0].forEach((x,i)=>bytes.setFloat32(84+12+i*4,x,true));
  const {model}=await importModel(new File([bytes.buffer],'yüz.stl'));
  // STL files use Z as the vertical axis.
  const v=vertices(model.asset.parts[0]);
  for(let i=0;i<3;i++)expect(new Vector3().fromArray(v,i*8+3).distanceTo(new Vector3(0,1,0))).toBeLessThan(1e-6);
});
