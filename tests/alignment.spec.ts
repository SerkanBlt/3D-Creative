import {expect,test} from '@playwright/test';

for(const [snap,cling,ctrl,expected,motion] of [
  [true,false,false,.55],[false,true,false,.63],[true,true,false,.63],
  [true,true,true,.57],[false,false,false,.57],
  [true,false,false,.55,true],[false,true,false,.63,true],[true,true,false,.63,true],
] as const){
  test(`${motion?"Animasyon":"Taşı"} · Snap ${snap} Cling ${cling} Ctrl ${ctrl}`,async({page})=>{
    await page.addInitScript(()=>localStorage.setItem('daire-planner-welcome-tour-v1','dismissed'));
    await page.goto('/');
    const fixture={version:4,floors:[],walls:[],doors:[],windows:[],labels:[],view:{is2D:true,snap,cling},
      objects:[0,1.63].map((x,i)=>({id:i+1,name:'Kutu '+i,x,y:0,z:0,w:1,d:.6,h:.75,a:0,color:'#668975'}))};
    await page.getByLabel('Proje dosyası').setInputFiles({name:'test.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(fixture))});
    await page.getByRole('button',{name:motion?'Animasyon':'Taşı',exact:true}).click();
    if(motion){
      const time=page.locator('.motion').getByLabel('Zaman (sn)');
      await time.fill('3');
      await time.press('Enter');
    }
    const box=(await page.locator('.viewport canvas').boundingBox())!;
    const scale=Math.min(box.width,box.height)/(Math.hypot(2.63,.6,.75)*1.13);
    const x=box.x+box.width/2-.815*scale,y=box.y+box.height/2;
    if(ctrl)await page.keyboard.down('Control');
    await page.mouse.move(x,y);
    await page.mouse.down();
    await page.mouse.move(x+.57*scale,y,{steps:5});
    if(cling&&!ctrl)await expect(page.locator('.stage-messages')).toContainText('Cling');
    await page.mouse.up();
    if(ctrl)await page.keyboard.up('Control');
    const field=page.locator('#project-panel').getByLabel('X konumu (m)',{exact:true});
    await expect.poll(async()=>Number(await field.inputValue())).toBe(expected);
    if(!motion && !snap && cling){
      await page.getByRole('button',{name:'Dönüştür',exact:true}).click();
      const handle=page.getByRole('button',{name:'Sağ kenarı boyutlandır'});
      const rect=(await handle.boundingBox())!;
      const hx=rect.x+rect.width/2,hy=rect.y+rect.height/2;
      await page.mouse.move(hx,hy);
      await page.mouse.down();
      await page.mouse.move(hx-.08*scale,hy,{steps:4});
      await page.mouse.up();
      await expect(page.getByLabel('Genişlik (m)',{exact:true})).toHaveValue('1.00');
    }
    if(!motion && snap && cling && !ctrl){
      await page.locator('input[name=color]').first().evaluate((el:HTMLInputElement)=>{
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value')!.set!.call(el,'#abcdef');
        el.dispatchEvent(new Event('input',{bubbles:true}));
      });
      await expect(field).toHaveValue('0.63');
    }
  });
}
