import {expect,test,type Page} from '@playwright/test';
import {readFile} from 'node:fs/promises';
import {crc32,deflateSync} from 'node:zlib';

function png(w:number,h:number){
  const rows=Buffer.alloc((w*3+1)*h);
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const i=y*(w*3+1)+1+x*3;
    rows[i]=230;rows[i+1]=30+(x*7+y*13)%24;rows[i+2]=40;
  }
  const chunk=(type:string,data:Buffer)=>{
    const body=Buffer.concat([Buffer.from(type),data]),size=Buffer.alloc(4),crc=Buffer.alloc(4);
    size.writeUInt32BE(data.length);crc.writeUInt32BE(crc32(body));
    return Buffer.concat([size,body,crc]);
  };
  const head=Buffer.alloc(13);
  head.writeUInt32BE(w);head.writeUInt32BE(h,4);head.set([8,2,0,0,0],8);
  return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk('IHDR',head),chunk('IDAT',deflateSync(rows)),chunk('IEND',Buffer.alloc(0))]);
}
// Ten parts with separate materials use one 4096 × 2048 image. As raw pixels they would need 427 MB.
function glb(){
  const quad=Buffer.from(new Float32Array([0,0,0,1,0,0,1,0,1,0,0,0,1,0,1,0,0,1, 0,0,1,0,1,1,0,0,1,1,0,1]).buffer);
  const image=png(4096,2048),pad=Buffer.alloc((4-image.length%4)%4);
  const binary=Buffer.concat([quad,image,pad]),ids=[...Array(10).keys()];
  const json=JSON.stringify({asset:{version:'2.0'},scene:0,scenes:[{nodes:ids}],
    nodes:ids.map(i=>({mesh:i,name:'Panel '+i,translation:[i%5,0,Math.floor(i/5)]})),
    meshes:ids.map(i=>({primitives:[{attributes:{POSITION:0,TEXCOORD_0:1},material:i}]})),
    materials:ids.map(()=>({doubleSided:true,pbrMetallicRoughness:{baseColorTexture:{index:0},metallicFactor:0}})),
    textures:[{source:0}],images:[{bufferView:2,mimeType:'image/png'}],
    accessors:[{bufferView:0,componentType:5126,type:'VEC3',count:6,min:[0,0,0],max:[1,0,1]},{bufferView:1,componentType:5126,type:'VEC2',count:6}],
    bufferViews:[{buffer:0,byteLength:72},{buffer:0,byteOffset:72,byteLength:48},{buffer:0,byteOffset:120,byteLength:image.length}],
    buffers:[{byteLength:binary.length}]});
  const text=Buffer.from(json.padEnd(Math.ceil(Buffer.byteLength(json)/4)*4)),head=Buffer.alloc(20),tail=Buffer.alloc(8);
  head.write('glTF');head.writeUInt32LE(2,4);head.writeUInt32LE(28+text.length+binary.length,8);
  head.writeUInt32LE(text.length,12);head.write('JSON',16);
  tail.writeUInt32LE(binary.length);tail.write('BIN',4);
  return Buffer.concat([head,text,tail,binary]);
}
async function redPixels(page:Page){
  const shot=await page.locator('.viewport canvas').screenshot({style:'.toolbar-stack,.render-tools,.stage-messages{visibility:hidden}'});
  return page.evaluate(async bytes=>{
    const img=new Image();img.src='data:image/png;base64,'+bytes;await img.decode();
    const canvas=document.createElement('canvas');canvas.width=img.width;canvas.height=img.height;
    const ctx=canvas.getContext('2d')!;ctx.drawImage(img,0,0);
    const data=ctx.getImageData(0,0,img.width,img.height).data;
    let count=0;
    for(let i=0;i<data.length;i+=4)if(data[i]>110&&data[i]>data[i+1]*2.5&&data[i]>data[i+2]*2.5)count++;
    return count;
  },shot.toString('base64'));
}

test('büyük ortak dokuyu küçültür, bir kez kaydeder ve yeniden açınca gösterir',async({page})=>{
  const errors:string[]=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.addInitScript(()=>{
    localStorage.setItem('daire-planner-welcome-tour-v1','dismissed');
    Object.defineProperty(window,'showSaveFilePicker',{value:undefined,configurable:true});
  });
  await page.goto('/');
  const button=(name:string)=>page.getByRole('button',{name,exact:true});
  await button('Yeni Malzeme').click();
  await page.getByLabel('3D model dosyası').setInputFiles({name:'Pano.glb',mimeType:'model/gltf-binary',buffer:glb()});
  await expect(button('Pano · Adı düzenle')).toBeVisible();
  await expect(page.getByRole('alert')).toHaveCount(0);
  await button('2D Plan').click();
  await button('Ortala').click();
  await expect.poll(()=>redPixels(page)).toBeGreaterThan(5000);

  await button('Farklı Kaydet').click();
  const download=page.waitForEvent('download');
  await button('İndir').click();
  const text=await readFile((await (await download).path())!,'utf8'),saved=JSON.parse(text);
  expect(saved.textures).toHaveLength(1);
  expect(saved.textures[0]).toMatchObject({w:2048,h:1024,src:expect.stringMatching(/^data:image\/webp;base64,/)});
  expect(saved.objects[0].asset.parts.map((p:{image:number})=>p.image)).toEqual(Array(10).fill(0));
  expect(text.length).toBeLessThan(4*1024*1024);

  await page.reload();
  await page.getByLabel('Proje dosyası').setInputFiles({name:'pano.json',mimeType:'application/json',buffer:Buffer.from(text)});
  await expect(page.getByText('Proje açıldı.',{exact:true})).toBeVisible();
  await button('Ortala').click();
  await expect.poll(()=>redPixels(page)).toBeGreaterThan(5000);

  saved.textures[0].src='data:image/webp;base64,AAAA';
  await page.getByLabel('Proje dosyası').setInputFiles({name:'bozuk.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(saved))});
  await expect(page.getByText(/Proje açılamadı.*dokusu okunamadı/)).toBeVisible();
  expect(errors).toEqual([]);
});
