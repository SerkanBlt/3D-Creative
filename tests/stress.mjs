// Run with node tests/stress.mjs. Optional argument: project JSON (read only).
import {createServer} from 'vite';
import {chromium} from 'playwright';
import {readFileSync} from 'node:fs';
const photo=process.argv.includes('--photo');
const path=process.argv.slice(2).find(arg=>arg!=='--photo');
const project=JSON.parse(readFileSync(path??'tests/fixtures/sentetik-plan.json','utf8').replace(/^\uFEFF/,''));
// Expand at geometry construction only, leaving the 500-object document limit intact.
const server=await createServer({server:{host:'127.0.0.1',port:4319,strictPort:true},plugins:[{
  name:'auditorium',enforce:'pre',
  transform(source,id){
    if(path||!id.endsWith('/scene/geometry.ts'))return;
    return source.replace('for (const object of project.objects)', `
      const seats=Array.from({length:720},(_,i)=>({
        id:1000+i,model:'sofa',name:'Sıra',x:.1+i%24*.16,y:.05+Math.floor(i/24)*.097,
        z:0,w:.15,d:.075,h:.07,a:0,color:'#ab8654'
      }));
      for(const object of [...project.objects,...seats])`);
  }
}]});
await server.listen();
const browser=await chromium.launch({channel:'chrome'});
try{
  const p=await browser.newPage({viewport:{width:1440,height:900}});
  p.on('pageerror',e=>console.error(e.message));
  await p.addInitScript(()=>localStorage.setItem('daire-planner-welcome-tour-v1','dismissed'));
  await p.goto('http://127.0.0.1:4319');
  await p.getByLabel('Proje dosyası').setInputFiles({name:'stress.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(project))});
  const canvas=p.locator('canvas').first();
  await canvas.evaluate(c=>c.dataset.profile='');
  await p.getByRole('button',{name:'3D Orbit',exact:true}).click();
  if(photo){
    await p.getByRole('button',{name:'Photorealistic',exact:true}).click();
    await p.waitForFunction(()=>Number(document.querySelector('canvas')?.dataset.samples)>0,null,{timeout:60000});
  }
  await p.waitForTimeout(1800);
  const stats=()=>canvas.evaluate(c=>[c.width,c.height,+c.dataset.profile]);
  console.log('idle',await stats());
  await p.keyboard.down('ArrowRight');
  await p.waitForTimeout(650);
  const times=await canvas.evaluate(c=>new Promise(done=>{
    const t=[];
    const tick=now=>{
      t.push([now,c.width,c.height,+c.dataset.profile,+c.dataset.frames]);
      if(now-t[0][0]<4000)requestAnimationFrame(tick);
      else done(t);
    };
    requestAnimationFrame(tick);
  }));
  await p.keyboard.up('ArrowRight');
  await p.waitForTimeout(600);
  if(photo)await p.waitForFunction(()=>Number(document.querySelector('canvas')?.dataset.samples)>0,null,{timeout:60000});
  if(!path&&times[0][3]<2e6)throw Error('Missing geometry '+times[0]);
  const elapsed=times.at(-1)[0]-times[0][0];
  console.log('moving',times[0].slice(1,4),'fps',(times.at(-1)[4]-times[0][4])*1000/elapsed,'settled',await stats());
}finally{await browser.close();await server.close();}
