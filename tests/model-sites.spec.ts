import {expect,test,type Page} from '@playwright/test';
import {readFile} from 'node:fs/promises';
import {strToU8,zipSync} from 'three/examples/jsm/libs/fflate.module.js';

const button=(page:Page,name:string)=>page.getByRole('button',{name,exact:true});
const glb=()=>readFile('tests/fixtures/meshopt.glb');
const zip=(files:Record<string,Uint8Array>,name='paket.zip')=>({name,mimeType:'application/zip',buffer:Buffer.from(zipSync(files))});
const input=(page:Page)=>page.getByLabel('3D model dosyası');
const selected=(page:Page)=>page.locator('.scene-picker-trigger .item-title');

async function openSites(page:Page){
  await page.addInitScript(()=>{
    localStorage.setItem('frexi-welcome-tour-v1','dismissed');
    Object.defineProperty(window,'showSaveFilePicker',{value:undefined,configurable:true});
    Object.defineProperty(window,'showOpenFilePicker',{value:undefined,configurable:true});
  });
  await page.goto('/');
  await button(page,'Yeni Malzeme').click();
  await button(page,'Model Siteleri').click();
}
async function saved(page:Page){
  await button(page,'Farklı Kaydet').click();
  const download=page.waitForEvent('download');
  await button(page,'İndir').click();
  return JSON.parse(await readFile((await (await download).path())!,'utf8'));
}

test('links to model sites and records the page of an imported model',async({page})=>{
  await openSites(page);
  const links=page.locator('.model-sites a');
  await expect(links).toHaveCount(4);
  for(const link of await links.all()){
    await expect(link).toHaveAttribute('target','_blank');
    await expect(link).toHaveAttribute('rel','noreferrer');
  }
  const address=page.getByLabel('Modelin sayfa adresi');
  await address.fill('poly.pizza/m/a');
  await expect(page.getByRole('alert')).toHaveText('Sayfa adresi https:// ile başlamalı.');
  await expect(button(page,'3D model içe aktar')).toBeDisabled();
  await address.fill('https://poly.pizza/m/a?arama=koltuk');
  await input(page).setInputFiles(zip({'source/scene.glb':await glb()},'Kırmızı koltuk.gltf.zip'));
  await expect(selected(page)).toHaveText('Kırmızı koltuk');
  await expect(page.locator('.stage-notice')).toContainText('Kırmızı koltuk eklendi · Poly Pizza');

  const file=await saved(page);
  expect(file.objects[0].origins).toEqual([{url:'https://poly.pizza/m/a',title:'Kırmızı koltuk'}]);
  expect(file.attributions[0]).toMatchObject({dataset:'Poly Pizza',source:'https://poly.pizza/m/a'});
  await button(page,'Hakkında').click();
  await expect(page.locator('.about-models a')).toHaveAttribute('href','https://poly.pizza/m/a');
});

test('keeps the sites that the user adds',async({page})=>{
  await openSites(page);
  const mine=page.getByRole('region',{name:'Sitelerim'});
  const fill=async(address:string,name='')=>{
    await mine.getByLabel('Site adresi').fill(address);
    await mine.getByLabel('Site adı').fill(name);
    await mine.locator('form .primary').click();
  };
  await mine.getByRole('button',{name:'Site ekle'}).click();
  await fill('http://ornek.com');
  await expect(mine.getByRole('alert')).toHaveText('Geçerli bir https:// adresi girin.');
  await fill('https://poly.pizza/');
  await expect(mine.getByRole('alert')).toHaveText('Bu site listede var.');
  await fill('www.ornek.com/modeller?tur=koltuk');
  await expect(mine.locator('a')).toHaveAttribute('href','https://www.ornek.com/modeller?tur=koltuk');
  await expect(mine.locator('a')).toHaveAttribute('rel','noreferrer');
  await expect(mine.locator('a b')).toHaveText('ornek.com');

  await mine.getByRole('button',{name:'ornek.com sitesini düzenle'}).click();
  await mine.getByLabel('Site adı').fill('Örnek modeller');
  await mine.getByLabel('Site adı').press('Enter');
  await expect(mine.locator('a b')).toHaveText('Örnek modeller');
  await page.reload();
  await button(page,'Yeni Malzeme').click();
  await button(page,'Model Siteleri').click();
  await expect(mine.locator('a b')).toHaveText('Örnek modeller');
  await page.locator('#new-material-panel').evaluate(panel=>panel.scrollTo(0,panel.scrollHeight));
  await page.screenshot({path:test.info().outputPath('sitelerim.png')});
  await mine.getByRole('button',{name:'Örnek modeller sitesini sil'}).click();
  await page.getByRole('dialog').getByRole('button',{name:'Sil',exact:true}).click();
  await expect(mine.locator('a')).toHaveCount(0);
  expect(await page.evaluate(()=>localStorage.getItem('frexi-model-sites'))).toBe('[]');
});

test('adds several models from one ZIP',async({page})=>{
  await openSites(page);
  const data=await glb();
  await input(page).setInputFiles(zip({'GLTF/masa.glb':data,'GLTF/kitaplik.glb':data,'GLTF/lamba.glb':data,'OBJ/masa.obj':strToU8('v 0 0 0')}));
  const pack=page.getByRole('dialog',{name:'Paketten model seç'});
  await expect(pack.locator('.pack-list button')).toHaveText(['kitaplik','lamba','masa']);
  await pack.getByLabel('Pakette ara').fill('mas');
  await pack.getByRole('button',{name:'masa',exact:true}).click();
  await expect(pack.getByRole('status')).toHaveText('masa sahneye eklendi.');
  await pack.getByLabel('Pakette ara').fill('');
  await pack.getByRole('button',{name:'lamba',exact:true}).click();
  await expect(pack.getByRole('status')).toHaveText('lamba sahneye eklendi.');
  await pack.getByRole('button',{name:'Paketi kapat'}).click();
  await expect(pack).toHaveCount(0);
  expect((await saved(page)).objects.map((o:{name:string})=>o.name)).toEqual(['masa','lamba']);
});

test('imports a file dropped on the scene and explains an unusable one',async({page})=>{
  await openSites(page);
  const drop=async(name:string,data:Buffer,target='.viewport')=>{
    const box=(await page.locator('.viewport').boundingBox())!;
    return page.evaluate(({name,data,target,x,y})=>{
      const transfer=new DataTransfer();
      transfer.items.add(new File([Uint8Array.from(atob(data),c=>c.charCodeAt(0))],name));
      const send=(type:string)=>{
        const event=new DragEvent(type,{bubbles:true,cancelable:true,dataTransfer:transfer,clientX:x,clientY:y});
        document.querySelector(target)!.dispatchEvent(event);
        return event.defaultPrevented;
      };
      return [send('dragover'),send('drop')];
    },{name,data:data.toString('base64'),target,x:box.x+box.width*.7,y:box.y+box.height*.7});
  };
  expect(await drop('blend.zip',Buffer.from(zipSync({'koltuk.blend':strToU8('x')})))).toEqual([true,true]);
  await expect(page.locator('.model-sites .scene-error')).toContainText('Sitede GLB veya glTF biçimini seçin.');
  // Outside the scene the file is ignored, and the browser must not open it.
  expect(await drop('Koltuk.glb',await glb(),'header')).toEqual([true,true]);
  expect(await drop('Lamba.glb',await glb())).toEqual([true,true]);
  await expect(selected(page)).toHaveText('Lamba');
  const {objects}=await saved(page);
  expect(objects).toHaveLength(1);
  expect(Math.hypot(objects[0].x,objects[0].y)).toBeGreaterThan(.1);
});

test('adds models downloaded in the desktop panel',async({page})=>{
  await page.addInitScript(()=>{
    const channel=new EventTarget(),opened:string[]=[];
    const webview=Object.assign(channel,{
      postMessage({requestId,command,url}:{requestId:number;command:string;url:string}){
        if(command==='open_model_site')opened.push(url);
        queueMicrotask(()=>channel.dispatchEvent(new MessageEvent('message',{data:{requestId,result:null}})));
      },
      releaseBuffer(){Object.assign(window,{released:true});},
    });
    const chrome=(window as Window&{chrome?:object}).chrome??{};
    Object.assign(chrome,{webview});
    Object.assign(window,{daireDesktop:true,opened,chrome});
  });
  await openSites(page);
  await expect(page.locator('.model-sites a')).toHaveCount(0);
  await page.locator('.model-sites li button').filter({hasText:'Kenney'}).click();
  expect(await page.evaluate(()=>(window as unknown as {opened:string[]}).opened)).toEqual(['https://kenney.nl/assets/furniture-kit']);
  await page.getByRole('button',{name:'Site ekle'}).click();
  await page.getByLabel('Site adresi').fill('ornek.com');
  await page.getByLabel('Site adresi').press('Enter');
  await page.locator('.user-sites li button').filter({hasText:'ornek.com'}).click();
  expect(await page.evaluate(()=>(window as unknown as {opened:string[]}).opened.at(-1))).toBe('https://ornek.com/');
  // Two downloads that finish together are both added.
  await page.evaluate(data=>{
    const bytes=Uint8Array.from(atob(data),c=>c.charCodeAt(0));
    const {webview}=(window as unknown as {chrome:{webview:EventTarget}}).chrome;
    for(const name of ['Koltuk.glb','Lamba.glb'])webview.dispatchEvent(Object.assign(new Event('sharedbufferreceived'),
      {getBuffer:()=>bytes.slice().buffer,additionalData:{name,page:'https://sketchfab.com/3d-models/x?oturum=1'}}));
  },(await glb()).toString('base64'));
  await expect(selected(page)).toHaveText('Lamba');
  expect(await page.evaluate(()=>(window as unknown as {released:boolean}).released)).toBe(true);
});
