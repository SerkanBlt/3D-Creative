import {expect,test} from '@playwright/test';

test.beforeEach(async({page})=>{
  await page.addInitScript(()=>localStorage.setItem('daire-planner-welcome-tour-v1','dismissed'));
});

test('WebGPU bağlantı hatası Solid görünümünde projeyi korur',async({page})=>{
  await page.addInitScript(()=>Object.defineProperty(navigator,'gpu',{value:{
    requestAdapter:async()=>({requestDevice:async()=>{throw new Error('A valid external instance reference no longer exists.');}})
  }}));
  await page.goto('/');
  await page.getByLabel('Proje dosyası').setInputFiles('tests/fixtures/sentetik-plan.json');
  await page.getByRole('button',{name:'3D Orbit'}).click();
  const canvas=page.locator('.viewport canvas');
  const image=()=>canvas.screenshot({style:'.toolbar-stack,.render-tools,.stage-messages,.bake-status{visibility:hidden}'});
  const before=await image();
  await page.getByRole('button',{name:'WebGPU Bake'}).click();
  await expect(page.locator('.stage-notice')).toContainText('Solid görünümüne geçildi');
  await expect(page.getByRole('button',{name:'Solid'})).toHaveAttribute('aria-pressed','true');
  await expect.poll(async()=>before.equals(await image())).toBe(true);
});

test('WebGL geri geldiğinde WebGPU önizlemesi yerine sahneyi yeniden çizer',async({page})=>{
  await page.addInitScript(()=>Object.defineProperty(navigator,'gpu',{value:{requestAdapter:()=>new Promise(()=>{})}}));
  await page.goto('/');
  await page.getByLabel('Proje dosyası').setInputFiles('tests/fixtures/sentetik-plan.json');
  await page.getByRole('button',{name:'3D Orbit'}).click();
  const canvas=page.locator('.viewport canvas');
  const image=()=>canvas.screenshot({style:'.toolbar-stack,.render-tools,.stage-messages,.bake-status{visibility:hidden}'});
  const before=await image();
  await page.getByRole('button',{name:'WebGPU Bake'}).click();
  await expect(page.locator('.bake-status')).toContainText('GPU aranıyor');
  await canvas.evaluate(el=>new Promise<void>(resolve=>{
    const ext=(el as HTMLCanvasElement).getContext('webgl2')!.getExtension('WEBGL_lose_context')!;
    el.addEventListener('webglcontextlost',()=>setTimeout(()=>ext.restoreContext(),100),{once:true});
    el.addEventListener('webglcontextrestored',()=>resolve(),{once:true});
    ext.loseContext();
  }));
  await expect(page.getByRole('button',{name:'Solid'})).toHaveAttribute('aria-pressed','true');
  // A newly created WebGL backend may round the same linear light to
  // adjacent 8-bit values. Check every channel and require identical dimensions.
  await expect.poll(async()=>page.evaluate(async sources=>{
    const [a,b]=await Promise.all(sources.map(async source=>{
      const img=new Image();
      img.src='data:image/png;base64,'+source;
      await img.decode();
      const canvas=document.createElement('canvas');
      canvas.width=img.width;canvas.height=img.height;
      const ctx=canvas.getContext('2d')!;
      ctx.drawImage(img,0,0);
      return ctx.getImageData(0,0,img.width,img.height);
    }));
    if(a.width!==b.width||a.height!==b.height)return Infinity;
    return a.data.reduce((max,v,i)=>Math.max(max,Math.abs(v-b.data[i])),0);
  },[before.toString('base64'),(await image()).toString('base64')])).toBeLessThanOrEqual(2);
});

test('GPU cevap vermezse dönen simge durur ve yeniden denenebilir',async({page})=>{
  await page.addInitScript(()=>Object.defineProperty(navigator,'gpu',{value:{requestAdapter:()=>new Promise(()=>{})}}));
  await page.clock.install();
  await page.goto('/');
  await page.getByLabel('Proje dosyası').setInputFiles('tests/fixtures/sentetik-plan.json');
  await page.getByRole('button',{name:'WebGPU Bake'}).click();
  await expect(page.locator('.bake-status')).toContainText('GPU aranıyor');
  await page.clock.fastForward(16000);
  await expect(page.locator('.bake-status')).toContainText('yanıt vermedi');
  await expect(page.locator('.bake-status .icon-spinner')).toHaveCount(0);
  await page.getByRole('button',{name:'Işığı yeniden hesapla'}).click();
  await expect(page.locator('.bake-status')).toContainText('GPU aranıyor');
});

test('WebGPU Bake ışığı gezinirken korur, son sonucu yeniden kullanır',async({page})=>{
  await page.goto('/');
  test.skip(!await page.evaluate(async()=>!!await navigator.gpu?.requestAdapter()),'WebGPU adaptörü yok');
  const button=(name:string)=>page.getByRole('button',{name,exact:true});
  await page.getByLabel('Proje dosyası').setInputFiles('tests/fixtures/sentetik-plan.json');
  await button('3D Orbit').click();
  await expect(button('Cycles Bake')).toHaveCount(0);
  await button('WebGPU Bake').click();
  const ready=page.getByText('WebGPU Bake · Gezinmeye hazır',{exact:true});
  await expect(ready).toBeVisible({timeout:30000});
  await page.evaluate(()=>Object.defineProperty(navigator,'gpu',{value:undefined}));
  const canvas=page.locator('.viewport canvas');
  await canvas.hover();
  await page.mouse.wheel(0,-100);
  await canvas.focus();
  await page.keyboard.press('ArrowUp');
  await expect(page.locator('.bake-status')).toHaveCount(0);
  await button('Solid').click();
  await button('WebGPU Bake').click();
  await expect(ready).toBeVisible();
  await button('Yeni Malzeme').click();
  await button('Kapı ekle').click();
  await expect(page.locator('.bake-status')).toContainText('Sahne değişti');
  await button('Işığı yeniden hesapla').click();
  await expect(page.locator('.bake-status')).toContainText('WebGPU kullanılamıyor');
  await button('Solid').click();
  await expect(page.locator('.bake-status')).toHaveCount(0);
});

test('WebGPU hesaplaması iptal edilince gecikmiş sonuç sahneye uygulanmaz',async({page})=>{
  await page.addInitScript(()=>Object.defineProperty(navigator,'gpu',{value:{
    requestAdapter:()=>new Promise(resolve=>Object.assign(window,{finish:()=>resolve(null)}))
  }}));
  await page.goto('/');
  await page.getByLabel('Proje dosyası').setInputFiles('tests/fixtures/sentetik-plan.json');
  await page.getByRole('button',{name:'WebGPU Bake'}).click();
  await page.waitForFunction(()=>'finish' in window);
  const spinner=page.locator('.bake-status .icon-spinner');
  await expect(spinner).toHaveCSS('animation-name','button-spin');
  await expect(page.locator('.bake-status')).toHaveCSS('opacity','0.55');
  await page.getByRole('button',{name:'Hesaplamayı iptal et'}).click();
  await page.evaluate(()=> (window as unknown as {finish():void}).finish());
  await expect(page.locator('.bake-status')).toContainText('iptal edildi');
});
