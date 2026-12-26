import {expect,test} from '@playwright/test';

test('onay, uyarı ve hata mesajları tarayıcı penceresi açmadan uygulamada görünür',async({page},info)=>{
  const native:string[]=[];
  page.on('dialog',d=>{native.push(d.message());void d.dismiss();});
  await page.addInitScript(()=>{
    localStorage.setItem('daire-planner-welcome-tour-v1','dismissed');
    Object.defineProperty(window,'showSaveFilePicker',{value:undefined,configurable:true});
  });
  await page.goto('/');
  const button=(name:string)=>page.getByRole('button',{name,exact:true});
  await button('Yeni Malzeme').click();
  await page.getByLabel('3D model dosyası').setInputFiles({name:'bozuk.glb',mimeType:'model/gltf-binary',buffer:Buffer.from('glTF bozuk dosya içeriği')});
  await expect(page.getByRole('alert')).toHaveText('Model okunamadı. Dosya bozuk veya desteklenmiyor.');
  await page.getByText('Şekiller',{exact:true}).last().click();
  await button('Kutu ekle').click();
  await button('Farklı Kaydet').click();
  const name=page.getByRole('textbox',{name:'Dosya adı'});
  await name.fill('');
  await button('İndir').click();
  const note=page.locator('.field-message');
  await expect(note).toHaveText('Bu alanı doldurun.');
  const [a,b]=[(await name.boundingBox())!,(await note.boundingBox())!];
  expect(Math.abs(b.y-a.y-a.height)).toBeLessThan(12);
  await page.screenshot({path:info.outputPath('field.png')});
  expect(Math.abs(b.x-a.x)).toBeLessThan(3);
  await name.fill('Plan');
  await expect(note).toHaveCount(0);
  await button('İptal').click();
  const fresh=page.locator('.workspace > header').getByRole('button',{name:'Yeni sahne'}),dialog=page.locator('.app-dialog');
  await fresh.click();
  await expect(dialog).toContainText('Kaydedilmemiş değişiklikler kaybolacak.');
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(page.getByLabel('Genişlik (m)')).toBeVisible();
  expect(native).toEqual([]);
});
