import {test,expect} from '@playwright/test';
import {readFile} from 'node:fs/promises';

test('WebGPU hareket bittiğinde tam çözünürlükte birikir ve ayrı görüntü katmanları verir',async({page})=>{
  test.setTimeout(90000);
  page.setDefaultTimeout(15000);
  await page.addInitScript(()=>localStorage.setItem('daire-planner-welcome-tour-v1','dismissed'));
  const errors:string[]=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',m=>{
    if(/GPUValidationError|invalid bindgroup|invalid commandbuffer|destroyed texture|error while parsing|while validating/i.test(m.text()))errors.push(m.text());
  });
  await page.goto('/');
  test.skip(!await page.evaluate(async()=>!!await navigator.gpu?.requestAdapter()),'WebGPU adaptörü yok');
  const button=(name:string)=>page.getByRole('button',{name,exact:true});
  await page.getByLabel('Proje dosyası').setInputFiles('tests/fixtures/sentetik-plan.json');
  await button('3D Orbit').click();
  await button('Photorealistic').click();
  await button('Photorealistic').click();
  const panel=page.locator('.photo-panel');
  await panel.getByLabel('Örnek sayısı').selectOption('1');
  await panel.getByLabel('PNG · uzun kenar').selectOption('1024');
  const canvas=page.locator('.viewport canvas');
  await expect(canvas).toHaveAttribute('data-samples','1',{timeout:20000});
  // The left margin of the fixture contains only the reference grid.
  await expect(canvas).toHaveAttribute('data-reprojected','false');
  const still=await canvas.screenshot({style:'.toolbar-stack,.render-tools,.stage-messages,.photo-panel{visibility:hidden}'});
  const shades=await page.evaluate(async png=>{
    const image=new Image();
    image.src='data:image/png;base64,'+png;
    await image.decode();
    const sample=document.createElement('canvas');
    const ctx=sample.getContext('2d')!;
    ctx.drawImage(image,-10,-Math.floor(image.height/2));
    const pixels=ctx.getImageData(0,0,24,80).data;
    return new Set(pixels.filter((_,i)=>i%4===1)).size;
  },still.toString('base64'));
  expect(shades).toBeGreaterThan(5);
  const width=await canvas.evaluate(c=>(c as HTMLCanvasElement).width);
  await canvas.focus();
  await page.keyboard.down('ArrowRight');
  await expect.poll(()=>canvas.evaluate(c=>(c as HTMLCanvasElement).width)).toBe(Math.floor(width/2));
  await page.keyboard.up('ArrowRight');
  await expect(canvas).toHaveAttribute('data-samples','1',{timeout:15000});
  await expect(canvas).toHaveAttribute('data-reprojected','true');
  expect(await canvas.evaluate(c=>(c as HTMLCanvasElement).width)).toBe(width);
  for(const pass of ['PNG','Albedo','Normal','Depth','AO','Beauty']){
    await panel.getByRole('combobox',{name:'Çıktı'}).selectOption(pass);
    const download=page.waitForEvent('download');
    await button(pass+' oluştur').click();
    const data=await readFile(await (await download).path());
    expect(data.length).toBeGreaterThan(1024);
    expect(data.readUInt32LE()).toBe(pass==='PNG'?0x474e5089:20000630);
  }
  expect(errors).toEqual([]);
});
