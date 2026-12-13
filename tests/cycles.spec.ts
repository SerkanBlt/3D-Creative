import {expect,test} from '@playwright/test';

test('Cycles Bake yalnızca masaüstünde çalışır ve gezinirken yeniden başlamaz',async({page})=>{
  await page.addInitScript(()=>localStorage.setItem('daire-planner-welcome-tour-v1','dismissed'));
  await page.goto('/');
  const button=(name:string)=>page.getByRole('button',{name,exact:true});
  await expect(button('Cycles Bake')).toHaveCount(0);
  await page.addInitScript(()=>{
    const channel=new EventTarget();
    const calls:string[]=[];
    const webview=Object.assign(channel,{
      postMessage({requestId,command,contents}:{requestId:number;command:string;contents:string}){
        calls.push(command);
        let result:unknown;
        if(command==='cycles_bake'){
          const parts=JSON.parse(contents).parts as {vertices:number[]}[];
          const uv=parts.flatMap(p=>Array(p.vertices.length/3*2).fill(.5));
          const image=document.createElement('canvas').toDataURL().split(',')[1];
          result={image,uv};
        }
        setTimeout(()=>channel.dispatchEvent(new MessageEvent('message',{data:{requestId,result}})),calls.filter(c=>c==='cycles_bake').length===2?1200:150);
      },
    });
    const chrome=(window as unknown as Window & {chrome:object}).chrome;
    Object.assign(chrome,{webview});
    Object.assign(window,{daireDesktop:true,calls});
  });
  await page.reload();
  await page.getByLabel('Proje dosyası').setInputFiles('tests/fixtures/sentetik-plan.json');
  await button('3D Orbit').click();
  await button('Cycles Bake').click();
  const status=page.locator('.bake-status');
  await expect(status).toContainText('Gezinmeye hazır');
  const shadows=page.getByRole('checkbox',{name:'Gölgeleri göster'});
  await shadows.uncheck();
  await shadows.check();
  await expect(status).toContainText('Gezinmeye hazır');
  await page.locator('.stage canvas').first().hover();
  await page.mouse.wheel(0,-120);
  await button('2D Plan').click();
  await button('3D Orbit').click();
  await expect(status).toContainText('Gezinmeye hazır');
  const calls=()=>page.evaluate(()=>(window as unknown as {calls:string[]}).calls);
  expect(await calls()).toEqual(['cycles_bake']);
  await button('Solid').click();
  await button('Cycles Bake').click();
  await button('Hesaplamayı iptal et').click();
  await expect(status).toContainText('iptal edildi');
  expect(await calls()).toContain('cycles_cancel');
  await button('Işığı yeniden hesapla').click();
  await expect(status).toContainText('Gezinmeye hazır');
  await button('Yeni Malzeme').click();
  await button('Kapı ekle').click();
  await expect(status).toContainText('Sahne değişti');
  await button('Işığı yeniden hesapla').click();
  await expect(status).toContainText('Gezinmeye hazır');
  const before=await calls();
  await button('Kapıyı aç').click();
  await expect(status).toContainText('Gezinmeye hazır');
  await button('Kapıyı kapat').click();
  await expect(status).toContainText('Gezinmeye hazır');
  expect(await calls()).toEqual(before);
});
