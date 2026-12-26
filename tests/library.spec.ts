import {expect,test,type Page} from '@playwright/test';
import {readFile} from 'node:fs/promises';

const button=(page:Page,name:string)=>page.getByRole('button',{name,exact:true});
const model='tests/fixtures/meshopt.glb';
const picture=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==','base64');

// Every request that leaves the test server is answered here, so the tests never reach Hugging Face.
async function openLibrary(page:Page,answer?:(url:string)=>{status:number;headers?:Record<string,string>}|'abort'|undefined){
  const models:string[]=[],outside:string[]=[],glb=await readFile(model);
  await page.route(url=>!['127.0.0.1','localhost'].includes(url.hostname),async route=>{
    const url=route.request().url();
    const cors={'access-control-allow-origin':'*','access-control-expose-headers':'*'};
    if(!url.startsWith('https://huggingface.co/datasets/codepawl/')){outside.push(url);return route.abort();}
    if(url.endsWith('.webp'))return route.fulfill({headers:cors,contentType:'image/png',body:picture});
    models.push(url);
    const special=answer?.(url);
    if(special==='abort')return route.abort('internetdisconnected');
    if(special)return route.fulfill({status:special.status,headers:{...cors,...special.headers},body:''});
    return route.fulfill({headers:cors,contentType:'model/gltf-binary',body:glb});
  });
  await page.addInitScript(()=>{
    localStorage.setItem('frexi-welcome-tour-v1','dismissed');
    Object.defineProperty(window,'showSaveFilePicker',{value:undefined,configurable:true});
    Object.defineProperty(window,'showOpenFilePicker',{value:undefined,configurable:true});
  });
  await page.goto('/');
  await showLibrary(page);
  return {models,outside};
}
async function showLibrary(page:Page){
  await button(page,'Yeni Malzeme').click();
  await button(page,'Model Kütüphanesi').click();
  await expect(page.getByText(/^[\d.]+ model$/)).toBeVisible();
}
async function save(page:Page){
  await button(page,'Farklı Kaydet').click();
  const download=page.waitForEvent('download');
  await button(page,'İndir').click();
  return readFile((await (await download).path())!,'utf8');
}
const open=(page:Page,text:string)=>page.getByLabel('Proje dosyası').setInputFiles({name:'kayit.json',mimeType:'application/json',buffer:Buffer.from(text)});
const rows=(page:Page)=>page.locator('.library-item');
const thumbs=(page:Page)=>page.locator('.library-thumb');

test('kütüphanede arar, modeli tek adımda ekler ve referans olarak kaydeder',async({page},info)=>{
  const errors:string[]=[];
  page.on('pageerror',e=>errors.push(e.message));
  const {models,outside}=await openLibrary(page);
  // Only the visible part of more than ten thousand rows exists.
  expect(await rows(page).count()).toBeLessThan(25);
  await page.getByLabel('Kütüphanede ara').fill('adidas');
  await expect(page.getByText('0 model',{exact:true})).toBeVisible();
  await page.getByLabel('Markalı ürünleri göster').check();
  await expect(rows(page).first()).toBeVisible();
  await page.getByLabel('Markalı ürünleri göster').uncheck();
  await page.getByLabel('Kütüphanede ara').fill('rack composition');
  await page.getByLabel('Kütüphane kaynağı').selectOption('simready');
  await expect(thumbs(page).first().locator('img')).toBeVisible();
  await page.screenshot({path:info.outputPath('panel.png')});
  const title=(await rows(page).first().getAttribute('aria-label'))!.replace(/ ekle$/,'');
  await rows(page).first().click();
  await expect(button(page,title+' · Adı düzenle')).toBeVisible();
  expect(models).toHaveLength(1);
  expect(models[0]).toMatch(/simready-glb\/resolve\/[0-9a-f]{40}\/glb\/\w+\.glb$/);

  const saved=JSON.parse(await save(page));
  expect(saved.objects).toHaveLength(1);
  expect(saved.objects[0].asset).toBeUndefined();
  expect(saved.objects[0].library).toMatchObject({source:'simready',title});
  expect(saved.attributions[0]).toMatchObject({title,author:'NVIDIA',license:'CC BY 4.0'});

  await button(page,'Hakkında').click();
  const about=page.getByRole('dialog',{name:'Hakkında'});
  await expect(about).toContainText('Amazon Berkeley Objects');
  await expect(about).toContainText('Google Research');
  await expect(about).toContainText('CodePawl tarafından yeniden kodlandı');
  await expect(about.getByRole('link',{name:'CC BY 4.0'})).toHaveAttribute('href','https://creativecommons.org/licenses/by/4.0/');
  await page.screenshot({path:info.outputPath('about.png')});
  const list=page.waitForEvent('download');
  await about.getByRole('button',{name:'Atıf listesini indir'}).click();
  expect(await readFile((await (await list).path())!,'utf8')).toContain('"'+title+'" · NVIDIA (SimReady)');
  await about.getByRole('button',{name:'Hakkında penceresini kapat'}).click();
  await button(page,'Geri al').click();
  await expect(button(page,'Geri al')).toBeDisabled();
  expect(outside).toEqual([]);
  expect(errors).toEqual([]);
});

test('modeli sahneye sürükler ve ikinci kez önbellekten açar',async({page})=>{
  const {models}=await openLibrary(page);
  await page.getByLabel('Kütüphanede ara').fill('sofa');
  await expect(rows(page).first()).toBeVisible();
  const box=(await page.locator('.viewport').boundingBox())!;
  await rows(page).first().dragTo(page.locator('.viewport'),{targetPosition:{x:box.width*.7,y:box.height*.6}});
  await expect(page.locator('.property-name-label')).toBeVisible();
  const text=await save(page);
  expect(Math.hypot(JSON.parse(text).objects[0].x,JSON.parse(text).objects[0].y)).toBeGreaterThan(.1);
  expect(models).toHaveLength(1);

  await page.reload();
  await open(page,text);
  await expect(page.getByText('Proje açıldı.')).toBeVisible();
  await expect(page.getByText('kütüphane modeli yükleniyor')).toHaveCount(0);
  await showLibrary(page);
  await page.getByLabel('Modelleri projeye göm').check();
  await expect.poll(async()=>!!JSON.parse(await save(page)).objects[0].asset).toBe(true);
  expect(models).toHaveLength(1);
});

test('model yoksa yer tutucu gösterir ve yeniden dener',async({page},info)=>{
  let offline=false;
  const {models}=await openLibrary(page,()=>offline?'abort':undefined);
  await page.getByLabel('Kütüphanede ara').fill('sofa');
  await rows(page).first().click();
  await expect(page.locator('.property-name-label')).toBeVisible();
  const text=await save(page);
  await button(page,'Yeni Malzeme').click();
  await page.getByText('Önbellek',{exact:true}).click();
  await button(page,'Önbelleği temizle').click();
  await button(page,'Temizle').click();
  await expect(page.getByText('Kullanılan: 0 MB')).toBeVisible();

  offline=true;
  await page.reload();
  await open(page,text);
  await expect(page.getByText('1 kütüphane modeli yüklenemedi')).toBeVisible();
  await button(page,'Ortala').click();
  await page.waitForTimeout(500);
  await page.screenshot({path:info.outputPath('placeholder.png')});
  expect(JSON.parse(await save(page)).objects).toEqual(JSON.parse(text).objects);
  offline=false;
  const before=models.length;
  await button(page,'Yeniden dene').click();
  await expect(page.getByText('kütüphane modeli')).toHaveCount(0);
  expect(models.length).toBe(before+1);
  await expect(button(page,'Geri al')).toBeDisabled();
  await page.waitForTimeout(500);
  await page.screenshot({path:info.outputPath('loaded.png')});
});

test('429 yanıtında bekleyip yeniden dener, hatayı gösterir ve iptal eder',async({page})=>{
  let answers:({status:number;headers?:Record<string,string>}|undefined)[]=[{status:429,headers:{'retry-after':'2'}}];
  const {models}=await openLibrary(page,()=>answers.shift());
  await page.getByLabel('Kütüphanede ara').fill('sofa');
  await rows(page).first().click();
  await expect(page.getByText(/Sunucu yoğun\. \d sn sonra/)).toBeVisible();
  await expect(page.locator('.property-name-label')).toBeVisible({timeout:8000});
  expect(models).toHaveLength(2);

  answers=[{status:404}];
  await rows(page).nth(1).click();
  await expect(page.getByText('Model sunucuda bulunamadı.')).toBeVisible();
  await button(page,'Yeniden dene').click();
  await expect(page.locator('.library-status')).toHaveCount(0);
  expect(models).toHaveLength(4);

  answers=[{status:429,headers:{'retry-after':'30'}}];
  await rows(page).nth(2).click();
  await expect(page.getByText(/Sunucu yoğun/)).toBeVisible();
  await page.getByRole('button',{name:/İndirmeyi iptal et$/}).click();
  await expect(page.locator('.library-status')).toHaveCount(0);
  expect(JSON.parse(await save(page)).objects).toHaveLength(2);
});

test('metal ve pürüzlülük dokusunun ortalamasını kullanır',async({page})=>{
  await openLibrary(page);
  await button(page,'Katalog').click();
  // Half of the texture is metal. The factor alone would make the whole model metallic.
  const image=await page.evaluate(()=>{
    const canvas=document.createElement('canvas');
    canvas.width=canvas.height=64;
    const ctx=canvas.getContext('2d')!;
    ctx.fillStyle='rgb(0,204,0)';ctx.fillRect(0,0,64,64);
    ctx.fillStyle='rgb(0,102,255)';ctx.fillRect(0,0,32,64);
    return canvas.toDataURL('image/png');
  });
  const values=new Float32Array([0,0,0,1,0,0,1,1,0,0,0,0,1,1,0,0,1,0, ...Array(6).fill([0,0,1]).flat(), .25,.5,.75,.5,.75,.5,.25,.5,.75,.5,.25,.5]);
  const gltf=(metal:object)=>({asset:{version:'2.0'},scene:0,scenes:[{nodes:[0]}],nodes:[{mesh:0}],
    meshes:[{primitives:[{attributes:{POSITION:0,NORMAL:1,TEXCOORD_0:2},material:0}]}],
    materials:[{pbrMetallicRoughness:metal}],textures:[{source:0}],images:[{uri:image}],
    accessors:[{bufferView:0,componentType:5126,count:6,type:'VEC3',min:[0,0,0],max:[1,1,0]},{bufferView:0,byteOffset:72,componentType:5126,count:6,type:'VEC3'},
      {bufferView:0,byteOffset:144,componentType:5126,count:6,type:'VEC2'}],bufferViews:[{buffer:0,byteLength:values.byteLength}],
    buffers:[{byteLength:values.byteLength,uri:'data:application/octet-stream;base64,'+Buffer.from(values.buffer).toString('base64')}]});
  await page.getByLabel('3D model dosyası').setInputFiles({name:'Yarı metal.gltf',mimeType:'model/gltf+json',
    buffer:Buffer.from(JSON.stringify(gltf({metallicRoughnessTexture:{index:0}})))});
  await expect(button(page,'Yarı metal · Adı düzenle')).toBeVisible();
  const [part]=JSON.parse(await save(page)).objects[0].asset.parts;
  expect(part.metalness).toBeCloseTo(.5,1);
  expect(part.roughness).toBeCloseTo(.6,1);
});

for(const touch of [false,true])test.describe(touch?'dokunmatik':'fare',()=>{
  test.use(touch?{hasTouch:true,viewport:{width:420,height:850}}:{});
  test('resim büyük hâlini açar, metin modeli ekler',async({page},info)=>{
    const {models}=await openLibrary(page);
    await page.getByLabel('Kütüphanede ara').fill('sofa');
    const thumb=thumbs(page).first(),preview=page.locator('.library-preview');
    await expect(thumb.locator('img')).toBeVisible();
    if(touch)await thumb.tap();
    else await thumb.hover();
    await expect(preview).toBeVisible();
    const box=(await preview.boundingBox())!,size=page.viewportSize()!;
    expect(box.width).toBeGreaterThan(250);
    expect(box.x>=0&&box.y>=0&&box.x+box.width<=size.width&&box.y+box.height<=size.height).toBe(true);
    await page.screenshot({path:info.outputPath('preview.png')});
    if(touch){
      await thumb.tap();
      await expect(preview).toHaveCount(0);
      await thumb.tap();
    }else{
      await thumb.click();
      await expect(preview).toBeVisible();
    }
    expect(models).toHaveLength(0);
    if(touch)await rows(page).first().tap();
    else await rows(page).first().click();
    await expect(preview).toHaveCount(0);
    await expect(page.locator('.property-name-label')).toBeVisible();
    expect(models).toHaveLength(1);
    if(touch)return;
    await thumb.focus();
    await page.keyboard.press('Enter');
    await expect(preview).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(preview).toHaveCount(0);
    await expect(rows(page).first()).toBeVisible();
    await page.mouse.move(size.width-5,size.height-5);
    // The picture can be dragged into the scene as well.
    await thumb.dragTo(page.locator('.viewport'),{targetPosition:{x:600,y:400}});
    await expect.poll(async()=>JSON.parse(await save(page)).objects.length).toBe(2);
  });
});
