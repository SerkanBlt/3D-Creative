import {expect,test} from '@playwright/test';

test.beforeEach(async({page})=>{
  await page.addInitScript(()=>localStorage.setItem('daire-planner-welcome-tour-v1','dismissed'));
});

test('iki nokta arasında ölçüm yapar ve Escape ile temizler',async({page})=>{
  await page.goto('/');
  await page.getByLabel('Proje dosyası').setInputFiles('tests/fixtures/sentetik-plan.json');
  await page.getByRole('button',{name:'2D Plan'}).click();
  await page.getByRole('button',{name:'Ölçüm',exact:true}).click();
  const canvas=page.locator('.viewport canvas');
  const box=(await canvas.boundingBox())!;
  const x=box.width*.4,y=box.height*.54;
  await canvas.click({position:{x,y}});
  await expect(page.locator('.measure-point')).toHaveCount(1);
  await canvas.click({position:{x:x+50,y}});
  const label=page.locator('.measure-distance');
  await expect(label).toHaveText(/^\d+\.\d{2} m$/);
  const first=parseFloat((await label.textContent())!);
  expect(first).toBeGreaterThan(0);
  await canvas.click({position:{x,y}});
  await canvas.click({position:{x:x+100,y}});
  expect(parseFloat((await label.textContent())!)).toBeCloseTo(first*2,1);
  await page.keyboard.press('Escape');
  await expect(label).toHaveCount(0);
  await expect(page.locator('.measure-point')).toHaveCount(0);
  await page.getByRole('button',{name:'3D Orbit'}).click();
  await canvas.click({position:{x,y}});
  await canvas.click({position:{x:x+50,y}});
  await expect(label).toHaveText(/^\d+\.\d{2} m$/);
  await page.getByRole('button',{name:'Ölçüm',exact:true}).click();
  await expect(label).toHaveCount(0);
});

test('native WebGPU cihazı kaybolursa WebGL2 ile sahneyi ve ölçümü korur',async({page})=>{
  await page.addInitScript(()=>{
    if(typeof GPUAdapter==='undefined')return;
    const request=GPUAdapter.prototype.requestDevice;
    GPUAdapter.prototype.requestDevice=async function(...args){
      const device=await request.apply(this,args);
      const host=window as unknown as {viewportDevice?:GPUDevice};
      host.viewportDevice??=device;
      return device;
    };
  });
  await page.goto('/');
  const canvas=page.locator('.viewport canvas');
  await expect(canvas).toBeVisible();
  test.skip(await canvas.getAttribute('data-renderer')!=='webgpu','Native WebGPU cihazı yok');
  await page.getByLabel('Proje dosyası').setInputFiles('tests/fixtures/sentetik-plan.json');
  await page.getByRole('button',{name:'3D Orbit'}).click();
  await page.getByRole('button',{name:'Ölçüm',exact:true}).click();
  const before=(await canvas.boundingBox())!;
  await canvas.click({position:{x:before.width*.4,y:before.height*.54}});
  await canvas.click({position:{x:before.width*.5,y:before.height*.54}});
  const distance=await page.locator('.measure-distance').textContent();
  await page.evaluate(()=>(window as unknown as {viewportDevice:GPUDevice}).viewportDevice.destroy());
  await expect(canvas).toHaveAttribute('data-renderer','webgl2',{timeout:30000});
  await expect(page.getByRole('button',{name:'Solid',exact:true})).toHaveAttribute('aria-pressed','true');
  await expect(page.locator('.stage-notice')).toContainText('WebGL2');
  await expect.poll(()=>canvas.evaluate(el=>!!(el as HTMLCanvasElement).getContext('webgl2'))).toBe(true);
  await expect(page.locator('.measure-distance')).toHaveText(distance!);
  const screenshot=await canvas.screenshot({style:'.toolbar-stack,.render-tools,.stage-messages,.scene-measurement{visibility:hidden}'});
  const bright=await page.evaluate(async bytes=>{
    const img=new Image();
    img.src='data:image/png;base64,'+bytes;
    await img.decode();
    const sample=document.createElement('canvas');
    sample.width=img.width;sample.height=img.height;
    const ctx=sample.getContext('2d')!;
    ctx.drawImage(img,0,0);
    const data=ctx.getImageData(0,0,img.width,img.height).data;
    let total=0;
    for(let i=0;i<data.length;i+=4)if(Math.min(data[i],data[i+1],data[i+2])>110)total++;
    return total;
  },screenshot.toString('base64'));
  expect(bright).toBeGreaterThan(1000);
  await page.getByRole('button',{name:'2D Plan'}).click();
  await page.keyboard.press('Escape');
  const box=(await canvas.boundingBox())!;
  await canvas.click({position:{x:box.width*.4,y:box.height*.54}});
  await canvas.click({position:{x:box.width*.5,y:box.height*.54}});
  await expect(page.locator('.measure-distance')).toHaveText(/^\d+\.\d{2} m$/);
});
