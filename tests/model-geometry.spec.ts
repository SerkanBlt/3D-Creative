import {expect,test,type Page} from '@playwright/test';
import {readFile} from 'node:fs/promises';

const button=(page:Page,name:string)=>page.getByRole('button',{name,exact:true});
// A smooth sphere of 720 × 720 quads in one binary glTF.
function denseSphere(){
  const n=720,vertices=new Float32Array((n+1)*(n+1)*6),index=new Uint32Array(n*n*6);
  for(let y=0,k=0;y<=n;y++)for(let x=0;x<=n;x++,k+=6){
    const a=x/n*2*Math.PI,b=y/n*Math.PI,p=[Math.sin(b)*Math.cos(a),Math.cos(b),-Math.sin(b)*Math.sin(a)];
    vertices.set([...p,...p],k);
  }
  for(let y=0,k=0;y<n;y++)for(let x=0;x<n;x++,k+=6){
    const a=y*(n+1)+x,b=a+n+1;
    index.set([a,b,a+1,b,b+1,a+1],k);
  }
  const bin=Buffer.concat([Buffer.from(vertices.buffer),Buffer.from(index.buffer)]),count=(n+1)**2;
  const text=JSON.stringify({asset:{version:'2.0'},scene:0,scenes:[{nodes:[0]}],nodes:[{mesh:0,name:'Küre'}],
    meshes:[{primitives:[{attributes:{POSITION:0,NORMAL:1},indices:2,material:0}]}],
    materials:[{pbrMetallicRoughness:{baseColorFactor:[.2,.45,.8,1],metallicFactor:0,roughnessFactor:.35}}],
    accessors:[{bufferView:0,type:'VEC3',componentType:5126,count,min:[-1,-1,-1],max:[1,1,1]},
      {bufferView:0,byteOffset:12,type:'VEC3',componentType:5126,count},{bufferView:1,type:'SCALAR',componentType:5125,count:index.length}],
    bufferViews:[{buffer:0,byteLength:vertices.byteLength,byteStride:24},{buffer:0,byteOffset:vertices.byteLength,byteLength:index.byteLength}],
    buffers:[{byteLength:bin.length}]});
  const json=Buffer.from(text),padded=Buffer.concat([json,Buffer.alloc((4-json.length%4)%4,32)]),head=Buffer.alloc(20),chunk=Buffer.alloc(8);
  head.write('glTF');head.writeUInt32LE(2,4);head.writeUInt32LE(28+padded.length+bin.length,8);
  head.writeUInt32LE(padded.length,12);head.write('JSON',16);
  chunk.writeUInt32LE(bin.length);chunk.write('BIN\0',4);
  return {name:'Küre.glb',mimeType:'model/gltf-binary',buffer:Buffer.concat([head,padded,chunk,bin])};
}

for(const simplify of [true,false])test(simplify?'ağır modeli sadeleştirir ve bildirir':'ayar kapalıyken tüm üçgenleri korur',async({page},info)=>{
  const errors:string[]=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.addInitScript(()=>{
    localStorage.setItem('daire-planner-welcome-tour-v1','dismissed');
    Object.defineProperty(window,'showSaveFilePicker',{value:undefined,configurable:true});
  });
  await page.goto('/');
  await button(page,'Yeni Malzeme').click();
  const option=page.getByLabel('Ağır modelleri sadeleştir');
  await expect(option).toBeChecked();
  if(!simplify){
    await option.uncheck();
    await page.reload();
    await button(page,'Yeni Malzeme').click();
    await expect(option).not.toBeChecked();
  }
  await page.getByLabel('3D model dosyası').setInputFiles(denseSphere());
  await expect(button(page,'Küre · Adı düzenle')).toBeVisible({timeout:20000});
  const notice=page.getByText(/^Model sadeleştirildi: 1\.036\.800 → (99\d\.\d{3}|1\.000\.000) üçgen$/);
  if(simplify)await expect(notice).toBeVisible();
  else await expect(notice).toHaveCount(0);
  await button(page,'Ortala').click();
  await page.waitForTimeout(700);
  await page.screenshot({path:info.outputPath('sphere.png')});
  await button(page,'Farklı Kaydet').click();
  const download=page.waitForEvent('download');
  await button(page,'İndir').click();
  const text=await readFile((await (await download).path())!,'utf8');
  const [part]=JSON.parse(text).objects[0].asset.parts;
  const triangles=Buffer.from(part.index,'base64').length/12;
  if(simplify){expect(triangles).toBeLessThanOrEqual(1000000);expect(triangles).toBeGreaterThan(980000);}
  else expect(triangles).toBe(1036800);
  expect(text.length).toBeLessThan(42*1024*1024);
  expect(errors).toEqual([]);
});
