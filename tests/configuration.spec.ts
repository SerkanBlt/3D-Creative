import {expect,test} from '@playwright/test';

test('model aktarımı, parça değişimi, kural düzenleme ve yeniden açma',async({page})=>{
  const errors:string[]=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.addInitScript(()=>{
    localStorage.setItem('daire-planner-welcome-tour-v1','dismissed');
    Object.defineProperty(window,'showSaveFilePicker',{value:undefined,configurable:true});
  });
  await page.goto('/');
  const button=(name:string)=>page.getByRole('button',{name,exact:true});
  await button('Yeni Malzeme').click();
  const data='o Base\nv 0 0 0\nv 1 0 0\nv 0 1 1\nf 1 2 3\no Top\nv 1 1 0\nf 1 2 4\n';
  await page.getByLabel('3D model dosyası').setInputFiles({name:'Masa.obj',mimeType:'text/plain',buffer:Buffer.from(data)});
  await button('Material Studio').click();
  const part=page.getByLabel('Parça biçimi');
  await part.selectOption('cylinder');
  await page.getByLabel('En çok (m)').fill('2');
  await button('Kural ekle').click();
  await expect(button('Kuralı düzenle 1')).toBeVisible();
  await page.getByLabel('Kural türü').selectOption('exclude');
  await page.getByLabel('Biçim 1').selectOption('cylinder');
  await button('Kural ekle').click();
  await expect(page.getByText(/birlikte kullanılamaz/)).toBeVisible();
  await page.getByLabel('Biçim 2').selectOption('rounded');
  await button('Kural ekle').click();
  await expect(button('Kuralı sil 2')).toBeVisible();
  await button('Sahneye uygula').click();
  await button('Farklı Kaydet').click();
  const download=page.waitForEvent('download');
  await button('İndir').click();
  const path=await (await download).path();
  const {readFile}=await import('node:fs/promises');
  const json=JSON.parse(await readFile(path,'utf8'));
  expect(json.objects[0].components[0].kind).toBe('cylinder');
  expect(json.objects[0].rules).toHaveLength(2);
  json.labels=[[0,0,'x'.repeat(530000)]];
  await page.getByLabel('Proje dosyası').setInputFiles({name:'yeniden.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(json))});
  await expect(page.getByText('Proje açıldı.',{exact:true})).toBeVisible();
  expect(errors).toEqual([]);
});

function glb(){
  const binary=Buffer.from(new Float32Array([0,0,0,1,0,0,0,1,1]).buffer);
  const model={asset:{version:'2.0'},scenes:[{nodes:[0]}],scene:0,nodes:[{mesh:0,name:'Panel'}],
    meshes:[{primitives:[{attributes:{POSITION:0}}]}],buffers:[{byteLength:binary.length}],
    bufferViews:[{buffer:0,byteLength:binary.length}],
    accessors:[{bufferView:0,type:'VEC3',componentType:5126,count:3,min:[0,0,0],max:[1,1,1]}]};
  const json=JSON.stringify(model),chunk=Buffer.from(json.padEnd(Math.ceil(json.length/4)*4));
  const header=Buffer.alloc(20),tail=Buffer.alloc(8);
  header.write('glTF');header.writeUInt32LE(2,4);header.writeUInt32LE(28+binary.length+chunk.length,8);
  header.writeUInt32LE(chunk.length,12);header.write('JSON',16);
  tail.writeUInt32LE(binary.length);tail.write('BIN',4);
  return Buffer.concat([header,chunk,tail,binary]);
}
test('GLB ve STL dosyalarını isteğe bağlı yükler',async({page})=>{
  const errors:string[]=[],requests:string[]=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('request',r=>{if(r.url().includes('model-loaders-'))requests.push(r.url());});
  await page.addInitScript(()=>localStorage.setItem('daire-planner-welcome-tour-v1','dismissed'));
  await page.goto('/');
  const add=page.getByRole('button',{name:'Yeni Malzeme',exact:true});
  await add.click();
  expect(requests).toHaveLength(0);
  const input=page.getByLabel('3D model dosyası');
  await input.setInputFiles({name:'Panel.glb',mimeType:'model/gltf-binary',buffer:glb()});
  await expect(page.getByRole('button',{name:'Panel · Adı düzenle'})).toBeVisible();
  await add.click();
  const stl='solid test\nfacet normal 0 0 1\nouter loop\nvertex 0 0 0\nvertex 1 0 0\nvertex 0 1 1\nendloop\nendfacet\nendsolid test';
  await input.setInputFiles({name:'Test.stl',mimeType:'model/stl',buffer:Buffer.from(stl)});
  await expect(page.getByRole('button',{name:'Test · Adı düzenle'})).toBeVisible();
  expect(errors).toEqual([]);
});

test('Material Studio bağımsız katalog ve parça kaydı',async({page})=>{
  const errors:string[]=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.addInitScript(()=>localStorage.setItem('daire-planner-welcome-tour-v1','dismissed'));
  await page.goto('/');
  const button=(name:string)=>page.getByRole('button',{name,exact:true});
  await button('Yeni Malzeme').click();
  await button('Yeni Material Studio tasarımı').click();
  const studio=page.getByRole('dialog',{name:'Material Studio'});
  await studio.getByLabel('Malzeme adı').fill('Özel sehpa');
  await studio.getByLabel('Genişlik',{exact:true}).fill('1.25');
  await studio.getByLabel('Parça rengi').fill('#da9e31');
  await button('Malzemeyi kataloğa kaydet').click();
  await expect(studio.getByRole('status')).toContainText('kataloğa kaydedildi');
  page.once('dialog',d=>d.accept('Tabla'));
  await button('Seçili parçayı kataloğa kaydet').click();
  await expect(studio.getByRole('status')).toContainText('Tabla kataloğa kaydedildi');
  await page.reload();
  await button('Yeni Malzeme').click();
  await expect(button('Tabla')).toBeVisible();
  await button('Özel sehpa').click();
  await button('Material Studio').click();
  await expect(studio.getByLabel('Genişlik',{exact:true})).toHaveValue('1.25');
  await expect(studio.getByLabel('Parça rengi')).toHaveValue('#da9e31');
  await button('Sahneye uygula').click();
  expect(errors).toEqual([]);
});

test('Material Studio tutamaç, gruplama, çoğaltma ve silme',async({page})=>{
  const errors:string[]=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.setViewportSize({width:1150,height:740});
  await page.addInitScript(()=>localStorage.setItem('daire-planner-welcome-tour-v1','dismissed'));
  await page.goto('/');
  const b=(name:string)=>page.getByRole('button',{name,exact:true});
  await b('Yeni Malzeme').click();
  await b('Yeni Material Studio tasarımı').click();
  const studio=page.getByRole('dialog',{name:'Material Studio'});
  const list=studio.getByLabel('Ürün parçası');
  const canvas=studio.locator('canvas');
  await expect(canvas).toBeVisible();
  await page.waitForFunction(()=>document.querySelector<HTMLCanvasElement>('.studio-stage canvas')!.width>300);
  const rect=(await canvas.boundingBox())!;
  const x=rect.x+rect.width/2,y=rect.y+rect.height/2;
  await page.mouse.move(x,y-50);
  await page.mouse.down();
  await page.mouse.move(x,y-90,{steps:6});
  await page.mouse.up();
  await expect(studio.locator('.studio-triple').nth(1).locator('input').last()).not.toHaveValue('0');
  await b('Kutu parça ekle').click();
  await b('Silindir parça ekle').click();
  await b('Çoklu seçim').click();
  await list.selectOption('1');
  await b('Parçaları grupla').click();
  await b('Parçaları çoğalt').click();
  await expect(list.locator('option')).toHaveCount(5);
  await b('Parçaları sil').click();
  await expect(list.locator('option')).toHaveCount(3);
  await b('Malzemeyi kataloğa kaydet').click();
  await expect(studio.getByRole('status')).toContainText('kataloğa kaydedildi');
  await page.reload();
  await b('Yeni Malzeme').click();
  await b('Yeni malzeme düzenle').click();
  await list.selectOption('1');
  await expect(studio.getByText(/2 parça seçili/)).toBeVisible();
  await b('Grubu çöz').click();
  await b('Parçaları sil').click();
  await expect(list.locator('option')).toHaveCount(2);
  expect(errors).toEqual([]);
});

test('Stüdyo hizalama, bağımsız geçmiş, tam ekran ve sahneye dönüş',async({page})=>{
  const errors:string[]=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.addInitScript(()=>localStorage.setItem('daire-planner-welcome-tour-v1','dismissed'));
  await page.goto('/');
  const b=(name:string)=>page.getByRole('button',{name,exact:true});
  await b('Yeni Malzeme').click();
  await page.locator('#new-material-panel summary').filter({hasText:'Şekiller'}).click();
  await b('Kutu ekle').click();
  await b('Material Studio').click();
  const studio=page.getByRole('dialog',{name:'Material Studio'});
  const list=studio.getByLabel('Ürün parçası').locator('option');
  await studio.getByRole('button',{name:'Tam ekran',exact:true}).click();
  await expect(b('Tam ekrandan çık')).toBeVisible();
  await b('Cling').click();
  await expect(b('Cling')).toHaveAttribute('aria-pressed','true');
  await b('Snap · 5 cm').click();
  await b('Silindir parça ekle').click();
  await studio.getByRole('button',{name:'Geri al',exact:true}).click();
  await expect(list).toHaveCount(1);
  await studio.getByRole('button',{name:'Yinele',exact:true}).click();
  await expect(list).toHaveCount(2);
  await page.keyboard.press('Control+z');
  await expect(list).toHaveCount(1);
  await page.keyboard.press('Control+y');
  await expect(list).toHaveCount(2);
  await b('Sahneye uygula').click();
  await expect(studio).toHaveCount(0);
  await expect.poll(()=>page.evaluate(()=>document.fullscreenElement===null)).toBe(true);
  await b('Material Studio').click();
  await expect(list).toHaveCount(2);
  await b('Stüdyoyu kapat').click();
  await b('Yeni Malzeme').click();
  expect(errors).toEqual([]);
});

test('Stüdyo görünüşleri, kenar ayarı, boş seçim ve Cling çizgileri',async({page})=>{
  const errors:string[]=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.setViewportSize({width:1150,height:740});
  await page.addInitScript(()=>localStorage.setItem('daire-planner-welcome-tour-v1','dismissed'));
  await page.goto('/');
  const b=(name:string)=>page.getByRole('button',{name,exact:true});
  await b('Yeni Malzeme').click();
  await b('Yeni Material Studio tasarımı').click();
  const studio=page.getByRole('dialog',{name:'Material Studio'});
  const canvas=studio.locator('canvas');
  await b('Kenarları ovalleştir').click();
  await expect(studio.getByLabel('Yuvarlatma',{exact:true})).toHaveValue('0.18');
  await b('Kenarları keskinleştir').click();
  await expect(studio.getByLabel('Yuvarlatma',{exact:true})).toHaveValue('0');
  await canvas.click({position:{x:15,y:50}});
  await expect(b('Parçaları çoğalt')).toBeDisabled();
  await studio.getByLabel('Ürün parçası').selectOption('0');
  await b('Kutu parça ekle').click();
  for(const name of ['Üst görünüş','Sağ yan görünüş','Perspektif görünüş','Ön görünüş']){
    await b(name).click();
    await expect(b(name)).toHaveAttribute('aria-pressed','true');
  }
  await b('Cling').click();
  const rect=(await canvas.boundingBox())!;
  const x=rect.x+rect.width/2,y=rect.y+rect.height/2-.375*rect.height/(.95*1.36);
  await page.mouse.move(x+42,y);
  await page.mouse.down();
  await page.mouse.move(x+49,y,{steps:4});
  await expect(studio.locator('.studio-guides line').first()).toBeAttached({timeout:2000});
  await page.mouse.up();
  await expect(studio.locator('.studio-guides line')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('Studio paneli içinde büyütme, yüz ve kenar modelleme',async({page})=>{
  const errors:string[]=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.addInitScript(()=>localStorage.setItem('daire-planner-welcome-tour-v1','dismissed'));
  await page.goto('/');
  const button=(name:string)=>page.getByRole('button',{name,exact:true});
  await button('Yeni Malzeme').click();
  await button('Yeni Material Studio tasarımı').click();
  const studio=page.getByRole('dialog',{name:'Material Studio'});
  await studio.getByRole('button',{name:'Tam ekran'}).click();
  expect(await page.evaluate(()=>document.fullscreenElement)).toBeNull();
  await button('Ön görünüş').click();
  const canvas=studio.locator('canvas');
  const rect=(await canvas.boundingBox())!;
  for(const tool of ['Extrude Region','Inset Faces','Bevel','Loop Cut','Kenar keskinleştir']){
    await button(tool).click();
    await expect(studio.locator('.mesh-overlay')).toHaveAttribute('data-ready','true');
    await canvas.click({position:{x:rect.width/2+32,y:rect.height/2+10}});
    await expect(button('İşlemi uygula')).toBeEnabled();
    await button('İşlemi uygula').click();
    await expect(button('İşlemi uygula')).toBeDisabled();
    if(tool==='bevel'){
      await button('Kenar keskinleştir').click();
      await button('Son pahı kaldır').click();
    }else await studio.getByRole('button',{name:'Geri al',exact:true}).click();
  }
  await button('Modelleme aracını kapat').click();
  await button('Tam ekrandan çık').click();
  page.once('dialog',d=>d.accept());
  await button('Stüdyoyu kapat').click();
  expect(errors).toEqual([]);
});

test('Modelleme sürüklemesi anlık çizilir, Esc ile iptal edilir ve tek adımda geri alınır',async({page})=>{
  const errors:string[]=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.addInitScript(()=>localStorage.setItem('daire-planner-welcome-tour-v1','dismissed'));
  await page.goto('/');
  const button=(name:string)=>page.getByRole('button',{name,exact:true});
  await button('Yeni Malzeme').click();
  await button('Yeni Material Studio tasarımı').click();
  const studio=page.getByRole('dialog',{name:'Material Studio'});
  const undo=studio.getByRole('button',{name:'Geri al',exact:true});
  const canvas=studio.locator('canvas'),badge=studio.locator('.drag-value');
  await button('Ön görünüş').click();
  const rect=(await canvas.boundingBox())!;
  const x=rect.x+rect.width/2+60,y=rect.y+rect.height/2;
  for(const name of ['Extrude Region','Inset Faces','Bevel','Loop Cut']){
    await button(name).click();
    await expect(studio.locator('.mesh-overlay')).toHaveAttribute('data-ready','true');
    await page.mouse.move(x,y);
    const initial=await canvas.screenshot();
    await page.mouse.down();
    await page.mouse.move(x,y-18,{steps:6});
    await expect(badge).toBeVisible();
    await expect(undo).toBeDisabled();
    await page.mouse.move(x,y-38,{steps:4});
    if(name==='Loop Cut'||name==='Bevel'){
      await page.mouse.wheel(0,-100);
      await expect(badge).toContainText(name==='Loop Cut'?'2 kesit':'5 segment');
    }
    expect((await canvas.screenshot()).equals(initial)).toBe(false);
    await page.keyboard.press('Escape');
    await page.mouse.up();
    await expect(badge).toBeHidden();
    await expect(undo).toBeDisabled();
    await expect(studio).toBeVisible();
    await page.mouse.move(x,y);
    await page.mouse.down();
    await page.mouse.move(x,y-25,{steps:6});
    await expect(badge).toBeVisible();
    await page.mouse.up();
    await expect(undo).toBeEnabled();
    await undo.click();
    await expect(undo).toBeDisabled();
  }
  expect(errors).toEqual([]);
});

test('Vertex, Edge ve Face vurgusu, seçim, taşıma ve çoklu seçim',async({page})=>{
  const errors:string[]=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.setViewportSize({width:1150,height:740});
  await page.addInitScript(()=>localStorage.setItem('daire-planner-welcome-tour-v1','dismissed'));
  await page.goto('/');
  const b=(name:string)=>page.getByRole('button',{name,exact:true});
  await b('Yeni Malzeme').click();
  await b('Yeni Material Studio tasarımı').click();
  const studio=page.getByRole('dialog',{name:'Material Studio'});
  const canvas=studio.locator('canvas'),hover=studio.locator('.hover-element');
  await b('Ön görünüş').click();
  const r=(await canvas.boundingBox())!,x=r.x+r.width/2,y=r.y+r.height/2;
  const factor=r.height/(.75*1.36);
  for(const name of ['Vertex','Edge','Face']){
    await b(name).click();
    const px=x+(name==='Face'?0:factor/2),py=y-(name==='Vertex'?factor*.375:0);
    const tx=px-(name==='Face'?0:9),ty=py+(name==='Vertex'?9:0);
    await page.mouse.move(tx,ty);
    await expect(hover).toBeAttached();
    await page.mouse.click(tx,ty);
    await expect(studio.getByText(name+' · 1 seçili')).toBeVisible();
    await page.mouse.move(px+44,py);
    await page.mouse.down();
    await page.mouse.move(px+78,py,{steps:6});
    await page.mouse.up();
    const undo=studio.getByRole('button',{name:'Geri al',exact:true});
    await expect(undo).toBeEnabled();
    await expect(studio.getByText(name+' · 1 seçili')).toBeVisible();
    await undo.click();
    await expect(undo).toBeDisabled();
  }
  await b('Vertex').click();
  await page.mouse.click(x+factor*.48,y-factor*.35);
  await page.keyboard.down('Shift');
  await page.mouse.click(x-factor*.48,y-factor*.35);
  await page.keyboard.up('Shift');
  await expect(studio.locator('.selected-vertex')).toHaveCount(2);
  await b('Parçaları döndür').click();
  await b('Parçaları ölçekle').click();
  await expect(studio.locator('.selected-vertex')).toHaveCount(2);
  expect(errors).toEqual([]);
});

test('Kutu seçimi ve 1/2/3 kısayolları',async({page})=>{
  await page.setViewportSize({width:1150,height:740});
  await page.addInitScript(()=>localStorage.setItem('daire-planner-welcome-tour-v1','dismissed'));
  await page.goto('/');
  const b=(name:string)=>page.getByRole('button',{name,exact:true});
  await b('Yeni Malzeme').click();
  await b('Yeni Material Studio tasarımı').click();
  const studio=page.getByRole('dialog',{name:'Material Studio'});
  await b('Ön görünüş').click();
  const r=(await studio.locator('canvas').boundingBox())!,x=r.x+r.width/2,y=r.y+r.height/2;
  const factor=r.height/(.75*1.36),left=x-factor/2-18,right=x+factor/2+18;
  const top=y-factor*.375-14,bottom=y+factor*.375+14;
  async function drag(a:number,b:number,c:number,d:number,key?:string){
    if(key)await page.keyboard.down(key);
    await page.mouse.move(a,b);
    await page.mouse.down();
    await page.mouse.move(c,d,{steps:4});
    await expect(studio.locator('.studio-marquee')).toBeVisible();
    await page.mouse.up();
    if(key)await page.keyboard.up(key);
  }
  await page.keyboard.press('1');
  await drag(left,top,right,top+50);
  const vertices=studio.locator('.selected-vertex');
  await expect(vertices).toHaveCount(2);
  await drag(right,bottom,left,bottom-50,'Shift');
  await expect(vertices).toHaveCount(4);
  await drag(left,top,right,top+50,'Control');
  await expect(vertices).toHaveCount(2);
  await page.keyboard.press('2');
  await drag(left,top,right,bottom);
  await expect(studio.getByText('Edge · 4 seçili')).toBeVisible();
  await page.keyboard.press('3');
  await drag(left,top,right,bottom);
  await expect(studio.getByText('Face · 1 seçili')).toBeVisible();
  await page.mouse.move(left,top);
  await page.mouse.down();
  await page.mouse.move(left+20,top+10);
  await page.keyboard.press('Escape');
  await page.mouse.up();
  await expect(studio.locator('.studio-marquee')).toBeHidden();
  await expect(studio.getByText('Face · 1 seçili')).toBeVisible();
  await b('Perspektif görünüş').click();
  await drag(left,top,right,bottom);
  await expect(studio.getByText('Face · 3 seçili')).toBeVisible();
  const input=studio.getByLabel('Malzeme adı',{exact:true});
  await input.fill('');
  await input.pressSequentially('123');
  await expect(input).toHaveValue('123');
  await expect(b('Face')).toHaveAttribute('aria-pressed','true');
});

test('Yüzü renklendirir, ayırır ve katalogdan geri yükler',async({page})=>{
  await page.addInitScript(()=>localStorage.setItem('daire-planner-welcome-tour-v1','dismissed'));
  await page.goto('/');
  const b=(name:string)=>page.getByRole('button',{name,exact:true});
  await b('Yeni Malzeme').click();
  await b('Yeni Material Studio tasarımı').click();
  const studio=page.getByRole('dialog',{name:'Material Studio'});
  await studio.getByLabel('Malzeme adı').fill('Renkli kutu');
  await b('Ön görünüş').click();
  await b('Face').click();
  await studio.locator('canvas').click();
  await studio.getByLabel('Yüz rengi',{exact:true}).fill('#ee1122');
  await expect(b('Yüz rengini sıfırla')).toBeEnabled();
  await b('Seçili yüzleri ayır').click();
  await expect(studio.getByLabel('Ürün parçası').locator('option')).toHaveCount(2);
  await b('Malzemeyi kataloğa kaydet').click();
  await expect(studio.getByRole('status')).toContainText('kataloğa kaydedildi');
  await page.reload();
  await b('Yeni Malzeme').click();
  await b('Renkli kutu düzenle').click();
  await studio.getByLabel('Ürün parçası').selectOption({index:1});
  await b('Ön görünüş').click();
  await b('Face').click();
  await studio.locator('canvas').click();
  await expect(studio.getByLabel('Yüz rengi',{exact:true})).toHaveValue('#ee1122');
});

test('Menteşeli kapı açılma yönünü değiştirir',async({page})=>{
  await page.addInitScript(()=>localStorage.setItem('daire-planner-welcome-tour-v1','dismissed'));
  await page.goto('/');
  await page.getByRole('button',{name:'Yeni Malzeme',exact:true}).click();
  await page.getByRole('button',{name:'Kapı ekle',exact:true}).click();
  await page.getByLabel('Açılma biçimi').selectOption('hinged');
  await page.getByLabel('Açılma yönü').selectOption('out');
  await page.getByRole('button',{name:'Kapıyı aç',exact:true}).click();
  await expect(page.getByLabel('Açılma yönü')).toHaveValue('out');
});

test('Yüz kaplamasının ölçeği, yönü ve konumu katalogda korunur',async({page})=>{
  const errors:string[]=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',m=>{if(/GPUValidationError|while validating|error while parsing/i.test(m.text())||m.type()==='error'&&/shader|texture|WebGL|TSL/i.test(m.text()))errors.push(m.text().slice(0,500));});
  await page.addInitScript(()=>localStorage.setItem('daire-planner-welcome-tour-v1','dismissed'));
  await page.goto('/');
  const b=(name:string)=>page.getByRole('button',{name,exact:true});
  const studio=page.getByRole('dialog',{name:'Material Studio'});
  const field=(name:string)=>studio.getByLabel(name,{exact:true});
  await b('Yeni Malzeme').click();
  await b('Yeni Material Studio tasarımı').click();
  await field('Malzeme adı').fill('Kaplamalı panel');
  const front=async()=>{
    await b('Ön görünüş').click();
    await b('Face').click();
    await studio.locator('canvas').click();
  };
  await front();
  await field('Yüz kaplaması').selectOption('brick');
  const values={'Genişlik (cm)':'65','Yükseklik (cm)':'85','Yatay (cm)':'-8','Dikey (cm)':'7'};
  for(const [k,v] of Object.entries(values))await field(k).fill(v);
  const shot=async()=>{
    await page.mouse.move(0,0);
    await page.evaluate(()=>new Promise<void>(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));
    return studio.locator('canvas').screenshot();
  };
  const first=await shot();
  await field('Dönüş (°)').fill('45');
  expect((await shot()).equals(first)).toBe(false);
  await b('Malzemeyi kataloğa kaydet').click();
  await expect(studio.getByRole('status')).toContainText('kataloğa kaydedildi');
  await page.reload();
  await b('Yeni Malzeme').click();
  await b('Kaplamalı panel').click();
  await b('3D Orbit').click();
  await page.locator('.viewport canvas').screenshot();
  await b('Material Studio').click();
  await front();
  await expect(field('Yüz kaplaması')).toHaveValue('brick');
  for(const [k,v] of Object.entries(values))await expect(field(k)).toHaveValue(v);
  await expect(field('Dönüş (°)')).toHaveValue('45');
  await b('Kaplama yerleşimini sıfırla').click();
  await expect(field('Dönüş (°)')).toHaveValue('0');
  await field('Yüz kaplaması').selectOption('');
  await expect(field('Dönüş (°)')).toHaveCount(0);
  expect(errors).toEqual([]);
});
