import {expect,test} from '@playwright/test';
import fixture from './fixtures/sentetik-plan.json' with {type:'json'};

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
  const key={x:0,y:0,z:0,rx:0,ry:0,rz:0,time:0,wait:0,curve:false,ease:'linear'};
  const motionTrack={keys:[key,{...key,x:1,rz:35,time:4}],repeat:'once'};
  const data={...fixture,objects:fixture.objects.map(o=>({...o,motionTrack})),
    walls:fixture.walls.map(o=>({...o,motionTrack}))};
  await page.getByLabel('Proje dosyası').setInputFiles({name:'cycles.json',mimeType:'application/json',
    buffer:Buffer.from(JSON.stringify(data))});
  await button('3D Orbit').click();
  await button('Cycles Bake').click();
  const notice=page.locator('.stage-messages .stage-notice').filter({hasText:'Gezinmeye hazır'});
  const status=page.locator('.bake-status').or(notice);
  await expect(notice).toContainText('Gezinmeye hazır');
  await expect(page.locator('.bake-status')).toHaveCount(0);
  await expect(notice).toHaveCSS('opacity','1');
  await expect(notice).toHaveCSS('opacity','0.55');
  await expect(status).toContainText('Gezinmeye hazır');
  await expect(status).toBeHidden({timeout:6500});
  const shadows=page.getByRole('checkbox',{name:'Gölgeleri göster'});
  await shadows.uncheck();
  await shadows.check();
  await expect(status).toBeHidden();
  await page.locator('.stage canvas').first().hover();
  await page.mouse.wheel(0,-120);
  await button('2D Plan').click();
  await button('3D Orbit').click();
  await expect(status).toBeHidden();
  const calls=()=>page.evaluate(()=>(window as unknown as {calls:string[]}).calls);
  expect(await calls()).toEqual(['cycles_bake']);
  await button('Animasyon').click();
  const panel=page.locator('.motion');
  await panel.getByText('Deneme masası').click();
  await panel.getByTitle('B · 4 sn').first().click();
  await expect(status).toBeHidden();
  await page.locator('.motion-sidebar').getByRole('button',{name:'Nokta ekle'}).click();
  await expect(status).toBeHidden();
  await panel.getByTitle('Başa sar').click();
  await panel.getByTitle('Oynat').click();
  await expect.poll(async()=>Number(await panel.getByLabel('Zaman (sn)').inputValue())).toBeGreaterThan(.1);
  await expect(status).toBeHidden();
  await panel.getByTitle('Durdur').click();
  await expect(status).toBeHidden();
  expect(await calls()).toEqual(['cycles_bake']);
  await button('Solid').click();
  await button('Cycles Bake').click();
  const control=status.locator('button:first-child');
  const spinner=control.locator('.icon-spinner');
  await expect(status.getByRole('button')).toHaveCount(1);
  await expect(spinner).toBeVisible();
  await expect(status).toHaveCSS('opacity','0.55');
  await expect(spinner).toHaveCSS('animation-name','button-spin');
  await button('Hesaplamayı iptal et').click();
  await expect(status).toContainText('iptal edildi');
  await expect(status).toHaveCSS('opacity','1');
  await page.mouse.move(0,0);
  await control.blur();
  await expect(status).toHaveCSS('opacity','0.55');
  await expect(control).toHaveAccessibleName('Işığı yeniden hesapla');
  await expect(spinner).toHaveCount(0);
  expect(await calls()).toContain('cycles_cancel');
  await button('Işığı yeniden hesapla').click();
  await expect(status).toContainText('Gezinmeye hazır');
  await expect(spinner).toHaveCount(0);
  await panel.getByTitle('Animasyonu kapat').click();
  await expect(status).not.toContainText('yeniden hesaplayın');
  await button('Yeni Malzeme').click();
  await button('Kapı ekle').click();
  await expect(status).toContainText('Sahne değişti');
  await button('Işığı yeniden hesapla').click();
  await expect(status).toContainText('Gezinmeye hazır');
  const before=await calls();
  await button('Kapıyı aç').click();
  await expect(status).not.toContainText('yeniden hesaplayın');
  await button('Kapıyı kapat').click();
  await expect(status).not.toContainText('yeniden hesaplayın');
  expect(await calls()).toEqual(before);
});
