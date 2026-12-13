import {expect,test} from '@playwright/test';
import {readFile} from 'node:fs/promises';

test.beforeEach(async({page})=>{
  await page.addInitScript(()=>localStorage.setItem('daire-planner-welcome-tour-v1','dismissed'));
  await page.goto('/');
  await page.getByLabel('Proje dosyası').setInputFiles('tests/fixtures/sentetik-plan.json');
});

test('sağ araçlar ve tam ekran birlikte saydamlaşır, 2D ve 3D klavyeden gezilir',async({page})=>{
  const tools=page.locator('.render-tools');
  const canvas=page.locator('.viewport canvas');
  await expect(tools).toHaveCSS('opacity','0.55');
  await page.getByRole('button',{name:'Tam ekran',exact:true}).hover();
  await expect(tools).toHaveCSS('opacity','1');
  await canvas.hover();
  await expect(tools).toHaveCSS('opacity','0.55');
  const image=()=>canvas.screenshot({style:'.toolbar-stack,.render-tools,.stage-message{visibility:hidden}'});
  for(const name of ['2D Plan','3D Orbit']){
    await page.getByRole('button',{name,exact:true}).click();
    await canvas.focus();
    for(const key of ['ArrowUp','ArrowRight','w','a','s','d','q','e']){
      const before=await image();
      await page.keyboard.press(key);
      expect((await image()).equals(before),name+' '+key).toBe(false);
    }
  }
});

test('uçuşta W ve S yer değiştirmeden bakış yüksekliğini değiştirir',async({page})=>{
  await page.getByRole('button',{name:'Uçuş',exact:true}).click();
  const timeline=page.getByRole('slider',{name:'Uçuş zaman çizelgesi'});
  await page.getByRole('button',{name:'Kaydı başlat'}).click();
  for(const key of ['w','s']){
    const start=Number(await timeline.inputValue());
    await page.keyboard.down(key);
    await expect.poll(async()=>Number(await timeline.inputValue())).toBeGreaterThan(start+350);
    await page.keyboard.up(key);
  }
  await page.getByRole('button',{name:'Kaydı durdur'}).click();
  const download=page.waitForEvent('download');
  await page.getByRole('button',{name:'Uçuş kaydını indir'}).click();
  const {frames}=JSON.parse(await readFile(await (await download).path(),'utf8'));
  const peak=Math.max(...frames.map((f:{pitch:number})=>f.pitch));
  expect(peak).toBeGreaterThan(frames[0].pitch+.1);
  expect(frames.at(-1).pitch).toBeLessThan(peak-.1);
  const {x,y,z}=frames[0];
  for(const frame of frames)expect(frame).toMatchObject({x,y,z});
});
