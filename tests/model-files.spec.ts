import {expect,test,type Page} from '@playwright/test';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {join} from 'node:path';

const button=(page:Page,name:string)=>page.getByRole('button',{name,exact:true});
// A solid 1 × 1 px red PNG.
const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGP4z8AAAAMBAQDJ/pLvAAAAAElFTkSuQmCC','base64');
const triangle=Buffer.from(new Float32Array([0,0,0,1,0,0,0,1,1]).buffer);
const gltf={asset:{version:'2.0'},scene:0,scenes:[{nodes:[0]}],nodes:[{mesh:0,name:'Panel'}],
  meshes:[{primitives:[{attributes:{POSITION:0},material:0}]}],
  // The normal map is not imported, so its absence must not matter.
  materials:[{pbrMetallicRoughness:{baseColorTexture:{index:0}},normalTexture:{index:1}}],
  textures:[{source:0},{source:1}],images:[{uri:'textures/K%C4%B1rm%C4%B1z%C4%B1%20renk.png'},{uri:'textures/normal.png'}],
  accessors:[{bufferView:0,type:'VEC3',componentType:5126,count:3,min:[0,0,0],max:[1,1,1]}],
  bufferViews:[{buffer:0,byteLength:36}],buffers:[{uri:'scene.bin',byteLength:36}]};

async function start(page:Page){
  const errors:string[]=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.addInitScript(()=>{
    localStorage.setItem('daire-planner-welcome-tour-v1','dismissed');
    Object.defineProperty(window,'showSaveFilePicker',{value:undefined,configurable:true});
  });
  await page.goto('/');
  await button(page,'Yeni Malzeme').click();
  return errors;
}
async function saved(page:Page){
  await button(page,'Farklı Kaydet').click();
  const download=page.waitForEvent('download');
  await button(page,'İndir').click();
  return JSON.parse(await readFile((await (await download).path())!,'utf8'));
}
const main={name:'scene.gltf',mimeType:'model/gltf+json',buffer:Buffer.from(JSON.stringify(gltf))};
const bin={name:'scene.bin',mimeType:'application/octet-stream',buffer:triangle};
const image={name:'Kırmızı renk.png',mimeType:'image/png',buffer:png};

test('birlikte seçilen glTF, bin ve doku dosyalarını açar',async({page})=>{
  const errors=await start(page),input=page.getByLabel('3D model dosyası');
  await input.setInputFiles([image,bin]);
  await expect(page.getByRole('alert')).toHaveText('GLB, glTF, OBJ veya STL seçin.');
  await input.setInputFiles([main,{...main,name:'other.gltf'}]);
  await expect(page.getByRole('alert')).toHaveText('Tek seferde bir model seçin.');
  await input.setInputFiles([image,bin,main]);
  await expect(button(page,'scene · Adı düzenle')).toBeVisible();
  await expect(page.getByRole('alert')).toHaveCount(0);
  const project=await saved(page);
  expect(project.objects[0]).toMatchObject({w:1,h:1,d:1});
  expect(project.textures).toHaveLength(1);
  expect(errors).toEqual([]);
});

test('eksik dosyaları bildirir ve model klasöründen tamamlar',async({page},info)=>{
  const root=info.outputPath('Paket');
  await mkdir(join(root,'textures'),{recursive:true});
  await Promise.all([writeFile(join(root,main.name),main.buffer),writeFile(join(root,bin.name),bin.buffer),
    writeFile(join(root,'textures',image.name),png)]);
  const errors=await start(page),input=page.getByLabel('3D model dosyası');
  await input.setInputFiles(main);
  const alert=page.getByRole('alert');
  await expect(alert).toContainText('Eksik dosyalar: scene.bin, textures/Kırmızı renk.png.');
  await button(page,'3D model içe aktar').click({trial:true});
  await input.setInputFiles(bin);
  await expect(alert).toContainText('Eksik dosyalar: textures/Kırmızı renk.png.');
  const chooser=page.waitForEvent('filechooser');
  await button(page,'Model klasörünü seç').click();
  await (await chooser).setFiles(root);
  await expect(button(page,'scene · Adı düzenle')).toBeVisible();
  expect((await saved(page)).textures).toHaveLength(1);
  expect(errors).toEqual([]);
});

test('EXT_mesh_gpu_instancing kopyalarını tek parçada açar',async({page})=>{
  const errors=await start(page);
  const offsets=Buffer.from(new Float32Array([0,0,0,2,0,0,4,0,0]).buffer),data=Buffer.concat([triangle,offsets]);
  const model={asset:{version:'2.0'},extensionsUsed:['EXT_mesh_gpu_instancing'],extensionsRequired:['EXT_mesh_gpu_instancing'],
    scene:0,scenes:[{nodes:[0]}],nodes:[{mesh:0,name:'Dizi',extensions:{EXT_mesh_gpu_instancing:{attributes:{TRANSLATION:1}}}}],
    meshes:[{primitives:[{attributes:{POSITION:0}}]}],
    accessors:[gltf.accessors[0],{bufferView:1,type:'VEC3',componentType:5126,count:3}],
    bufferViews:[{buffer:0,byteLength:36},{buffer:0,byteOffset:36,byteLength:36}],
    buffers:[{byteLength:72,uri:'data:application/octet-stream;base64,'+data.toString('base64')}]};
  await page.getByLabel('3D model dosyası').setInputFiles({name:'Dizi.gltf',mimeType:'model/gltf+json',buffer:Buffer.from(JSON.stringify(model))});
  await expect(button(page,'Dizi · Adı düzenle')).toBeVisible();
  const [item]=(await saved(page)).objects;
  expect(item).toMatchObject({w:5,h:1,d:1});
  expect(item.asset.parts).toHaveLength(1);
  expect(Buffer.from(item.asset.parts[0].data,'base64').length).toBe(9*32);
  expect(errors).toEqual([]);
});
