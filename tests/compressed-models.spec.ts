import {expect,test,type Page} from '@playwright/test';
import {readFile} from 'node:fs/promises';

const button=(page:Page,name:string)=>page.getByRole('button',{name,exact:true});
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

for(const [name,decoder] of [['draco','draco_decoder.wasm'],['meshopt','basis_transcoder.wasm']]){
  test(name+' geometrisini ve KTX2 dokusunu içe aktarır',async({page})=>{
    const errors=await start(page);
    const wasm=page.waitForResponse(r=>r.url().endsWith(decoder)&&r.ok());
    await page.getByLabel('3D model dosyası').setInputFiles('tests/fixtures/'+name+'.glb');
    await wasm;
    await expect(button(page,name+' · Adı düzenle')).toBeVisible();
    await button(page,'Farklı Kaydet').click();
    const download=page.waitForEvent('download');
    await button(page,'İndir').click();
    const saved=JSON.parse(await readFile((await (await download).path())!,'utf8')),[item]=saved.objects;
    expect(item).toMatchObject({w:2,h:.5,d:1});

    const [part]=item.asset.parts,bytes=Buffer.from(part.data,'base64');
    const values=new Float32Array(new Uint8Array(bytes).buffer);
    // Neighbouring triangles share the 17 × 17 grid vertices.
    expect(values.length/8).toBe(17*17);
    expect(Buffer.from(part.index,'base64').length/2).toBe(16*16*6);
    const center=name==='meshopt'?[3,1,-2]:[0,0,0];
    for(let i=0;i<values.length;i+=8){
      const [x,y,z,nx,ny,nz,u,v]=values.subarray(i,i+8);
      expect(Math.abs(x-center[0]-(u*2-1))).toBeLessThan(.002);
      expect(Math.abs(y-center[1]-Math.sin(u*2*Math.PI)*.25)).toBeLessThan(.002);
      expect(Math.abs(z-center[2]-(v-.5))).toBeLessThan(.002);
      expect(Math.abs(Math.hypot(nx,ny,nz)-1)).toBeLessThan(.02);
      expect(ny).toBeGreaterThan(.7);
    }

    expect(saved.textures).toHaveLength(1);
    expect(saved.textures[0]).toMatchObject({w:128,h:128});
    const {average,difference}=await page.evaluate(async src=>{
      const img=new Image();img.src=src;await img.decode();
      const canvas=document.createElement('canvas');canvas.width=canvas.height=128;
      const ctx=canvas.getContext('2d')!;ctx.drawImage(img,0,0);
      const data=ctx.getImageData(0,0,128,128).data,average=[0,0,0,0];
      let low=255,high=0;
      for(let i=0;i<data.length;i++){
        average[i%4]+=data[i]/(128*128);
        if(i%4===0){low=Math.min(low,data[i]);high=Math.max(high,data[i]);}
      }
      return {average,difference:high-low};
    },saved.textures[0].src);
    for(const channel of average.slice(0,3))expect(Math.abs(channel-200)).toBeLessThan(5); // light neutral brick pattern
    expect(average[3]).toBe(255);
    expect(difference).toBeGreaterThan(20);
    expect(errors).toEqual([]);
  });
}

test('bozuk KTX2 dokusunu sessizce atlamaz',async({page})=>{
  const errors=await start(page);
  const data=await readFile('tests/fixtures/draco.glb');
  data.fill(0,data.indexOf('KTX 20')-1,data.indexOf('KTX 20')+11);
  await page.getByLabel('3D model dosyası').setInputFiles({name:'bozuk.glb',mimeType:'model/gltf-binary',buffer:data});
  await expect(page.getByRole('alert')).toHaveText('Model dokusu okunamadı.');
  expect(errors).toEqual([]);
});
