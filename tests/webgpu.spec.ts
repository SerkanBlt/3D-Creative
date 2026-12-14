import {expect,test} from '@playwright/test';

test.beforeEach(async({page})=>{
  await page.addInitScript(()=>localStorage.setItem('daire-planner-welcome-tour-v1','dismissed'));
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
  await page.getByRole('button',{name:'Hesaplamayı iptal et'}).click();
  await page.evaluate(()=> (window as unknown as {finish():void}).finish());
  await expect(page.locator('.bake-status')).toContainText('iptal edildi');
});
