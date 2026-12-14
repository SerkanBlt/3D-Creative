import { expect,test } from '@playwright/test';

test('render modları tam ekranın solunda, sahne ve animasyon zamanı sabit kalır',async({page})=>{
  const errors:string[]=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',m=>{if(m.type()==='error' && /WebGL|shader/i.test(m.text()))errors.push(m.text());});
  await page.addInitScript(()=>localStorage.setItem('daire-planner-welcome-tour-v1','dismissed'));
  await page.goto('/');
  const button=(name:string)=>page.getByRole('button',{name,exact:true});
  await expect(button('Solid')).toHaveAttribute('aria-pressed','true');
  for(const width of [390,800,1280]){
    await page.setViewportSize({width,height:800});
    const buttons=await Promise.all(['Wireframe','Solid','Realistic','Photorealistic','WebGPU Bake','Tam ekran'].map(name=>button(name).boundingBox()));
    for(let i=1;i<buttons.length;i++){
      expect(buttons[i]!.x).toBeGreaterThan(buttons[i-1]!.x+buttons[i-1]!.width);
      expect(Math.abs(buttons[i]!.y-buttons[0]!.y)).toBeLessThan(1);
    }
  }
  await page.getByLabel('Proje dosyası').setInputFiles('tests/fixtures/sentetik-plan.json');
  await button('3D Orbit').click();
  await button('Animasyon').click();
  const time=page.getByLabel('Zaman (sn)');
  await time.fill('1.5');
  await time.press('Enter');
  const canvas=page.locator('.viewport canvas');
  const image=()=>canvas.screenshot({style:'.render-tools,.toolbar-stack,.motion,.stage-notice { visibility:hidden }'});
  const solid=await image();
  const shadows=page.getByRole('checkbox',{name:'Gölgeleri göster'});
  await shadows.uncheck();
  expect((await image()).equals(solid)).toBe(false);
  await shadows.check();
  await button('Wireframe').click();
  await expect(shadows).toBeDisabled();
  const wire=await image();
  expect(wire.equals(solid)).toBe(false);
  await button('Realistic').click();
  await expect(shadows).toBeEnabled();
  const real=await image();
  expect(real.equals(wire)||real.equals(solid)).toBe(false);
  await button('Solid').click();
  expect((await image()).equals(solid)).toBe(true);
  await expect(time).toHaveValue('1.5');
  await button('Wireframe').click();
  await page.reload();
  await expect(button('Wireframe')).toHaveAttribute('aria-pressed','true');
  expect(errors).toEqual([]);
});
