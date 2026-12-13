import {expect,test} from '@playwright/test';

test('Photorealistic ışığı gezinirken yeniden hazırlamaz ve PNG motorunu yüklemez',async({page})=>{
  await page.addInitScript(()=>localStorage.setItem('daire-planner-welcome-tour-v1','dismissed'));
  const errors:string[]=[];
  const exportRequests:string[]=[];
  page.on('request',r=>{if(r.url().includes('PhotoExport-'))exportRequests.push(r.url());});
  page.on('pageerror',e=>errors.push(e.message));
  await page.goto('/');
  const button=(name:string)=>page.getByRole('button',{name,exact:true});
  await button('Photorealistic').click();
  const panel=page.locator('.photo-panel');
  await expect(panel).toContainText('Sahneye bir öğe ekleyin');
  await page.reload();
  await expect(panel).toContainText('Sahneye bir öğe ekleyin');
  await panel.locator('summary').click();
  await panel.getByLabel('Örnek sayısı').selectOption('4');
  await panel.getByLabel('Işık sekmesi').selectOption('2');
  await panel.getByLabel('Yansıma kalitesi').selectOption('0.5');
  await panel.getByLabel('Gürültü azaltma').uncheck();
  await panel.getByLabel('PNG · uzun kenar').selectOption('3840');
  await expect(button('PNG oluştur')).toBeDisabled();
  await panel.getByLabel('HDRI dosyası').setInputFiles({name:'empty.hdr',mimeType:'application/octet-stream',buffer:Buffer.from('empty')});
  await page.getByLabel('Proje dosyası').setInputFiles('tests/fixtures/sentetik-plan.json');
  await expect(panel).toContainText('Geçerli bir HDR');
  await panel.getByLabel('Ortam').selectOption('studio');
  await expect(panel).toContainText('Gezinmeye hazır');
  await expect(button('PNG oluştur')).toBeEnabled();
  await panel.locator('summary').click();
  const status=panel.getByRole('status');
  await status.evaluate(node=>{
    new MutationObserver(()=>node.setAttribute('data-restarted','true'))
      .observe(node,{childList:true,characterData:true,subtree:true});
  });
  const canvas=page.locator('.viewport canvas');
  const before=await canvas.screenshot();
  await canvas.hover();
  await page.mouse.wheel(0,-180);
  await expect.poll(async()=>!(await canvas.screenshot()).equals(before)).toBe(true);
  await button('2D Plan').click();
  await button('3D Orbit').click();
  await page.setViewportSize({width:1150,height:800});
  await expect(status).toHaveText('Gezinmeye hazır');
  expect(await status.getAttribute('data-restarted')).toBeNull();
  expect(exportRequests).toEqual([]);
  await button('Solid').click();
  await expect(panel).toHaveCount(0);
  expect(errors).toEqual([]);
});
