import {expect,it} from 'vitest';
import {Mesh,type DataTexture,type MeshStandardNodeMaterial} from 'three/webgpu';
import {createPlan,disposePlan} from '../scene/geometry';
import {copyItems} from './clipboard';
import {pack,validateAsset,type ModelImage,type ModelPart} from './modelAsset';
import {textureSide} from './modelTextures';
import {newProject,parseProject,serializeProject} from './project';
import type {Furniture} from './schema';

const data=pack(new Uint8Array(new Float32Array([0,0,0,0,0,1,0,0, 1,0,0,0,0,1,1,0, 0,1,0,0,0,1,0,1]).buffer));
const part=(image?:ModelImage):ModelPart=>({name:'Yüz',data,color:'#ffffff',roughness:.5,metalness:0,opacity:1,image});
const project=(...parts:ModelPart[])=>({...newProject(),objects:[
  {id:1,name:'Model',x:0,y:0,z:0,a:0,w:1,h:1,d:1,color:'#ffffff',asset:{parts}} as Furniture]});
const raw=():ModelImage=>({w:1,h:1,rgba:'/wAA/w=='});
const packed=():ModelImage=>({w:2,h:2,src:'data:image/webp;base64,AAAA'});

it('aynı dokuyu dosyaya bir kez yazar ve açılışta parçalar arasında paylaşır',()=>{
  const text=serializeProject(project(part(packed()),part(packed()),part(),part(raw())));
  const file=JSON.parse(text);
  expect(file.textures).toEqual([packed(),raw()]);
  expect(file.objects[0].asset.parts.map((p:{image?:number})=>p.image)).toEqual([0,0,undefined,1]);
  const loaded=parseProject(text),parts=loaded.objects[0].asset!.parts;
  expect(loaded).not.toHaveProperty('textures');
  expect(parts[0].image).toEqual(packed());
  expect(parts[1].image).toBe(parts[0].image);
  expect(JSON.parse(serializeProject(loaded))).toMatchObject({textures:file.textures,objects:file.objects});
  expect(JSON.parse(serializeProject(newProject()))).not.toHaveProperty('textures');
});

it('kaynak parçanın dokusunu da listeden geri yükler',()=>{
  const p=project(part(raw()));
  p.objects[0].components={0:{kind:'custom',source:part(raw())}};
  const loaded=parseProject(serializeProject(p)).objects[0];
  expect(loaded.components![0].source!.image).toBe(loaded.asset!.parts[0].image);
});

it('parça içine gömülü ham dokulu eski projeyi açar ve tek GPU dokusu kullanır',()=>{
  const image=raw();
  const old=parseProject(JSON.stringify(project(part(raw()))));
  expect(old.objects[0].asset!.parts[0].image).toEqual(image);
  const plan=createPlan(project(part(image),part(image)));
  const [a,b]=plan.children.map(m=>((m as Mesh).material as MeshStandardNodeMaterial).map as DataTexture);
  expect(a.image.data).toEqual(new Uint8Array([255,0,0,255]));
  expect(b).toBe(a);
  disposePlan(plan);
});

it('geçersiz doku kaydını reddeder',()=>{
  const file=JSON.parse(serializeProject(project(part(raw()))));
  for(const textures of [undefined,[],[null],[{w:1,h:1,src:'https://example.com/a.png'}],[{w:4096,h:1,src:packed().w}]])
    expect(()=>parseProject(JSON.stringify({...file,textures}))).toThrow('dokusu');
});

it('ortak dokuyu 192 MB sınırında bir kez sayar',()=>{
  const image:ModelImage={w:2,h:2,src:'data:image/webp;base64,'+'A'.repeat(100*1024*1024)};
  expect(()=>validateAsset({parts:[part(image),part(image),part(image)]})).not.toThrow();
  expect(()=>validateAsset({parts:[part(image),part({...image})]})).toThrow('192 MB');
});

it('doku sayısı arttıkça kenar sınırını düşürür',()=>{
  const size={width:4096,height:4096};
  expect(textureSide([size])).toBe(2048);
  expect(textureSide(Array(16).fill(size))).toBe(2048);
  expect(textureSide(Array(17).fill(size))).toBe(1024);
  expect(textureSide(Array(500).fill({width:512,height:512}))).toBe(256);
});

it('kopyalanan modelin çözülmüş dokusunu korur',()=>{
  const p=project(part(packed()));
  const copy=copyItems(p,[1]).objects[0];
  expect(copy.asset).toBe(p.objects[0].asset);
  expect(copy).not.toBe(p.objects[0]);
});
