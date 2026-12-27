import {expect,test} from 'vitest';
import {strToU8,zipSync} from 'three/examples/jsm/libs/fflate.module.js';
import {findResource} from './modelFiles';
import {readZip} from './modelZip';

const zip=(files:Record<string,Uint8Array>)=>readZip(new File([zipSync(files) as Uint8Array<ArrayBuffer>],'paket.zip'));

test('offers the best format in a ZIP',async()=>{
  const data=strToU8('x');
  const pack=await zip({'GLB/masa10.glb':data,'GLB/masa2.GLB':data,'OBJ/masa.obj':data,'__MACOSX/GLB/._masa2.glb':data,'._gizli.glb':data,'Lisans.txt':data});
  expect(pack.models).toEqual(['GLB/masa2.GLB','GLB/masa10.glb']);
  const {main,files}=pack.open('GLB/masa10.glb');
  expect([main.name,await main.text(),files.length]).toEqual(['masa10.glb','x',0]);
});
test('unpacks only the files that a glTF names',async()=>{
  const gltf=strToU8(JSON.stringify({buffers:[{uri:'scene.bin'},{uri:'data:,'}],images:[{uri:'textures/ah%C5%9Fap%20a.png'}]}));
  const pack=await zip({'scene.gltf':gltf,'scene.bin':strToU8('b'),'textures/ahşap a.png':strToU8('t'),'textures/başka.png':strToU8('t')});
  const {main,files}=pack.open('scene.gltf');
  expect(files.map(file=>file.name).sort()).toEqual(['ahşap a.png','scene.bin']);
  expect(findResource('textures/ah%C5%9Fap%20a.png',main,files)?.name).toBe('ahşap a.png');
});
test('explains a ZIP without a usable model',async()=>{
  await expect(zip({'koltuk.blend':strToU8('x')})).rejects.toThrow('ZIP içinde GLB, glTF, OBJ veya STL yok');
  await expect(readZip(new File(['bozuk'],'a.zip'))).rejects.toThrow('ZIP dosyası okunamadı');
});
test('refuses a model that would unpack to too much',async()=>{
  const data=zipSync({'a.glb':strToU8('x')});
  // The unpacked size in the central directory.
  const at=data.findIndex((_,i)=>data[i]===0x50&&data[i+1]===0x4b&&data[i+2]===1&&data[i+3]===2);
  new DataView(data.buffer,data.byteOffset).setUint32(at+24,600*1024*1024,true);
  const pack=await readZip(new File([data as Uint8Array<ArrayBuffer>],'a.zip'));
  expect(()=>pack.open('a.glb')).toThrow('en fazla 512 MB');
});
