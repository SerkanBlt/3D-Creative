// Recreates the welcome tour pictures from the built app and a project file.
// npm run build
// node scripts/tour-images.mjs "C:/path/project.json" [step ...]
import {spawn} from 'node:child_process';
import {readFile,writeFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import {chromium} from '@playwright/test';

const [source,...only]=process.argv.slice(2);
const folder=new URL('../src/ui/tour/',import.meta.url);
const project=JSON.parse(await readFile(source,'utf8'));
Object.assign(project.view,{yaw:.7,pitch:.85,is2D:false,backgroundColor:'#1b2229',lightColor:'#ffe2b8',sunAzimuth:-60,sunElevation:46});
const targets=JSON.parse(await readFile(new URL('targets.json',folder),'utf8'));
const size={width:1200,height:750},port=4199;
const server=spawn(process.execPath,['node_modules/vite/bin/vite.js','preview','--host','127.0.0.1','--port',String(port),'--strictPort'],{stdio:'ignore'});
await new Promise(resolve=>setTimeout(resolve,2000));
const browser=await chromium.launch({channel:'chrome',args:['--enable-unsafe-webgpu','--ignore-gpu-blocklist']});

async function open(){
  const page=await browser.newPage({viewport:size,deviceScaleFactor:1.25});
  page.setDefaultTimeout(20000);
  await page.addInitScript(()=>localStorage.setItem('frexi-welcome-tour-v1','dismissed'));
  await page.goto('http://127.0.0.1:'+port);
  await page.getByLabel('Proje dosyası').setInputFiles({name:'Örnek daire.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(project))});
  const button=name=>page.getByRole('button',{name,exact:true});
  await page.waitForTimeout(2500);
  await button('Ortala').click();
  await page.waitForTimeout(1000);
  const canvas=page.locator('.viewport canvas');
  const zoom=async ticks=>{
    const {x,y,width,height}=await canvas.boundingBox();
    await page.mouse.move(x+width/2,y+height/2);
    for(let i=0;i<Math.abs(ticks);i++){await page.mouse.wheel(0,Math.sign(ticks)*100);await page.waitForTimeout(80);}
    await page.waitForTimeout(700);
  };
  const select=async name=>{
    await button('Sahne İçeriği').click();
    await page.locator('#scene-content-panel').getByText(name,{exact:true}).first().click();
    await page.waitForTimeout(1600);
  };
  const shot=async(name,marks={})=>{
    // Status messages fade out after five seconds.
    await page.addStyleTag({content:'.stage-notice{display:none!important}'});
    for(const [key,locator] of Object.entries(marks)){
      const {x,y,width,height}=await locator.boundingBox();
      targets[key]=[x/size.width,y/size.height,width/size.width,height/size.height].map(v=>+(v*100).toFixed(2));
    }
    await page.screenshot({path:fileURLToPath(new URL(name+'.jpg',folder)),type:'jpeg',quality:82});
  };
  return {page,button,canvas,zoom,select,shot};
}

const steps={
  async hero({page,button,canvas,zoom}){
    await button('Sağ paneli gizle').click();
    await button('Ortala').click();
    await zoom(1);
    // Pan so that the nearest corner stays inside the picture.
    const box=await canvas.boundingBox(),x=box.x+box.width/2,y=box.y+box.height/2;
    await page.mouse.move(x,y);
    await page.mouse.down({button:'right'});
    await page.mouse.move(x-10,y-55,{steps:6});
    await page.mouse.up({button:'right'});
    await page.waitForTimeout(700);
    await button('Photorealistic').click();
    if(await button('Photorealistic').getAttribute('aria-expanded')!=='true')await button('Photorealistic').click();
    await page.getByLabel('Örnek sayısı').selectOption('128');
    await page.getByLabel(/^Pozlama/).fill('1.1');
    const start=button('PNG oluştur');
    while(!await start.isEnabled())await page.waitForTimeout(200);
    const download=page.waitForEvent('download',{timeout:90000});
    await start.click();
    const png=await readFile(await (await download).path());
    // Reduce the 2K export to the tour size.
    const jpeg=await page.evaluate(async data=>{
      const bitmap=await createImageBitmap(await (await fetch(data)).blob()),canvas=document.createElement('canvas');
      canvas.width=1500;canvas.height=Math.round(1500*bitmap.height/bitmap.width);
      const context=canvas.getContext('2d');context.imageSmoothingQuality='high';
      context.drawImage(bitmap,0,0,canvas.width,canvas.height);
      return canvas.toDataURL('image/jpeg',.86).split(',')[1];
    },'data:image/png;base64,'+png.toString('base64'));
    await writeFile(new URL('hero.jpg',folder),Buffer.from(jpeg,'base64'));
  },
  async workspace({page,shot}){
    await shot('workspace',{files:page.locator('header > .actions'),views:page.getByRole('group',{name:'Görünüm araçları'})});
  },
  async catalog({page,button,shot}){
    await button('Yeni Malzeme').click();
    await page.locator('#new-material-panel summary').first().click();
    await page.waitForTimeout(400);
    await shot('catalog',{catalog:page.locator('#new-material-panel'),import:page.locator('.quick-add')});
  },
  async editing({page,button,select,zoom,shot}){
    await select('Koltuk');
    await zoom(-5);
    await button('Dönüştür').click();
    await page.waitForTimeout(700);
    await shot('editing',{editing:page.locator('#project-panel')});
  },
  async measure({page,button,canvas,shot}){
    await button('Ölçüm').click();
    const box=await canvas.boundingBox();
    for(const [x,y] of [[.52,.66],[.72,.52]]){
      await page.mouse.click(box.x+box.width*x,box.y+box.height*y);
      await page.waitForTimeout(500);
    }
    await shot('measure',{measure:button('Ölçüm')});
  },
  async contents({page,button,shot}){
    await button('Sahne İçeriği').click();
    await page.waitForTimeout(400);
    await shot('contents',{contents:page.locator('#scene-content-panel')});
  },
  async studio({page,button,select,shot}){
    await select('Masa');
    await button('Material Studio').click();
    await page.waitForTimeout(2500);
    await shot('studio');
  },
  async motion({page,button,select,zoom,shot}){
    await select('Sandalye');
    await zoom(-4);
    await button('Animasyon').click();
    await page.waitForTimeout(500);
    await button('Animasyon ekle').click();
    await page.waitForTimeout(500);
    const time=page.getByLabel('Zaman (sn)');
    await time.fill('3');
    await time.press('Enter');
    const x=page.getByLabel('X konumu (m)');
    await x.fill(String(Number(await x.inputValue())-1.4));
    await x.press('Enter');
    await page.waitForTimeout(900);
    await shot('motion',{motion:page.getByRole('region',{name:'Animasyon zaman çizelgesi'})});
  },
  async flight({page,button,shot}){
    // Eye-level view of the living room. Change the pose for another project.
    const pose={x:4.6,y:1.6,z:12,yaw:-.6,pitch:-.2};
    await button('Uçuş').click();
    await page.waitForTimeout(800);
    await page.getByLabel('Uçuş kayıt dosyası').setInputFiles({name:'route.json',mimeType:'application/json',
      buffer:Buffer.from(JSON.stringify({format:'daire-camera-route',version:1,frames:[{...pose,time:0},{...pose,time:8000}]}))});
    await page.waitForTimeout(300);
    await page.locator('.flight-timeline input[type=range]').fill('3000');
    await page.waitForTimeout(800);
    await shot('flight',{flight:page.getByRole('region',{name:'Uçuş zaman çizelgesi'}),fly:button('Uçuş')});
  },
  async realistic({page,button,shot}){
    await button('Realistic').click();
    await page.waitForTimeout(3500);
    await shot('realistic',{levels:page.getByRole('group',{name:'Render modu'})});
  },
  async bake({page,button,zoom,shot}){
    await zoom(-4);
    await button('WebGPU Bake').click();
    await page.getByText('Gezinmeye hazır').waitFor({timeout:60000});
    await page.waitForTimeout(1500);
    await shot('bake',{bake:button('WebGPU Bake')});
  },
  async photo({page,button,zoom,shot}){
    await zoom(-4);
    await button('Photorealistic').click();
    if(await button('Photorealistic').getAttribute('aria-expanded')!=='true')await button('Photorealistic').click();
    const start=button('PNG oluştur');
    while(!await start.isEnabled())await page.waitForTimeout(200);
    await page.waitForTimeout(1500);
    await shot('photo',{photo:page.locator('details.photo-panel')});
  },
};
try{
  for(const [name,capture] of Object.entries(steps)){
    if(only.length&&!only.includes(name))continue;
    const tools=await open();
    try{await capture(tools);console.log(name);}
    catch(error){console.error(name,error.message);process.exitCode=1;}
    await tools.page.close();
  }
  await writeFile(new URL('targets.json',folder),JSON.stringify(targets,null,2).replace(/\[\s+([^\]]+?)\s+\]/g,(_,v)=>'['+v.replace(/\s+/g,' ')+']')+'\n');
}finally{await browser.close();server.kill();}
