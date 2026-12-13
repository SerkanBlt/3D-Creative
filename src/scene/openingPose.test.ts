import { expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { migrateProject } from '../project/project';
import { toggleOpening } from '../project/openingState';
import { createPlan, disposePlan } from './geometry';
import { canRebindBake, openingPoses } from './openingPose';

function fixture(){
  const data=JSON.parse(readFileSync('tests/fixtures/sentetik-plan.json','utf8'));
  data.windows[0].panes=[{row:0,column:0,side:'left',open:false}];
  data.objects=['cabinet','fridge','washer','shower'].map((model,id)=>({
    ...data.objects[0],id:id+1,model,name:model,x:id,y:1,h:2,
  }));
  return migrateProject(data);
}

it('kapı, pencere ve eşya kapaklarını mevcut geometri üzerinde açıp kapatır',()=>{
  const original=fixture();
  const opened=[{kind:'doors',index:0},{kind:'windows',index:0},1,2,3,4] as const;
  const next=opened.reduce((p,id)=>toggleOpening(p,id),original);
  const plan=createPlan(original);
  const motions=openingPoses(plan,original,next)!;
  expect(motions.length).toBeGreaterThanOrEqual(opened.length);
  expect(motions.every(m=>m.target===1)).toBe(true);
  for(const [from,to] of [[original,next],[next,original]]){
    for(const m of openingPoses(plan,from,to)!)m.apply(m.target);
    const reference=createPlan(to);
    plan.updateMatrixWorld(true);
    reference.updateMatrixWorld(true);
    expect(plan.children.map(m=>m.matrixWorld.elements)).toEqual(reference.children.map(m=>m.matrixWorld.elements));
    disposePlan(reference);
  }
  disposePlan(plan);
});

it('taşınan veya dönen eşyaya aynı ışık haritasını bağlar',()=>{
  const p=fixture(),plan=createPlan(p);
  const moved={...p,objects:p.objects.map(o=>({...o,x:o.x+1,y:o.y-2,z:o.z+.5,a:o.a+45}))};
  expect(openingPoses(plan,p,moved)).toBeUndefined();
  expect(canRebindBake(p,moved)).toBe(true);
  expect(canRebindBake(p,{...moved,objects:[...moved.objects].reverse()})).toBe(false);
  disposePlan(plan);
});

it('kanat açısı, geometri ve malzeme değişikliklerini ayırır',()=>{
  const p=fixture(),plan=createPlan(p);
  for(const change of [
    {doors:p.doors.map(d=>({...d,open:d.open+10}))},
    {objects:p.objects.map(o=>({...o,w:o.w+.1}))},
    {objects:p.objects.map(o=>({...o,color:'#abcabc'}))},
    {windows:p.windows.map(w=>({...w,panes:[]}))},
  ]){
    expect(openingPoses(plan,p,{...p,...change})).toBeUndefined();
    expect(canRebindBake(p,{...p,...change})).toBe(false);
  }
  disposePlan(plan);
});
