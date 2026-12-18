import {expect,it} from 'vitest';
import {createEditor,updateEditor} from './editor';
import {newProject,parseProject,serializeProject} from './project';
import {configurationError,slots,type Rule} from './configuration';
import {furnitureCatalog,type FurnitureModel} from './furnitureCatalog';
import {createPlan,disposePlan} from '../scene/geometry';
import {extractModel} from '../scene/importModel';
import {BoxGeometry,Group,Mesh,MeshStandardMaterial} from 'three';

const add=(model:FurnitureModel)=>updateEditor(createEditor(newProject()),{type:'add',model});
it.each(Object.keys(furnitureCatalog) as FurnitureModel[])('%s parça listesi ve model aynı sırada',model=>{
  const {project}=add(model).current,plan=createPlan(project);
  expect(slots(project.objects[0]).length).toBe(plan.children.length);
  disposePlan(plan);
});
it('yalnız seçilen masa ayağını değiştirir, kuralı yükler ve geçersiz işlemi geçmişe eklemez',()=>{
  const state=add('table'),project=state.current.project;
  const rules:Rule[]=[{type:'range',axis:'w',min:.5,max:3},{type:'exclude',a:0,first:'cylinder',b:1,second:'rounded'}];
  const item={...project.objects[0],components:{0:{kind:'cylinder' as const}},rules};
  const next=updateEditor(state,{type:'edit',project:{...project,objects:[item]}});
  const loaded=parseProject(serializeProject(next.current.project));
  const plan=createPlan(loaded);
  expect((plan.children[0] as Mesh).geometry.type).toBe('CylinderGeometry');
  expect((plan.children[1] as Mesh).geometry.type).toBe('BoxGeometry');
  disposePlan(plan);
  const rejected=updateEditor(next,{type:'edit',project:{...project,objects:[{...item,w:4}]}});
  expect(rejected.warning).toContain('Genişlik');
  expect(rejected.current).toBe(next.current);
  expect(rejected.past).toBe(next.past);
  expect(configurationError({...item,components:{...item.components,1:{kind:'rounded'}}})).toContain('birlikte');
  expect(()=>parseProject(serializeProject({...project,objects:[{...item,w:4}]}))).toThrow(/Genişlik/);
  expect(updateEditor(next,{type:'undo'}).current.project).toBe(project);
});
it('harici geometriyi dönüşümleriyle birlikte JSON içinde tutar',()=>{
  const root=new Group();
  for(const x of [-1,1]){
    const part=new Mesh(new BoxGeometry(),new MeshStandardMaterial({color:'#7799aa'}));
    part.position.x=x;root.add(part);
  }
  const imported=extractModel(root,'Model');
  const {project}=updateEditor(createEditor(newProject()),{type:'add',imported}).current;
  const loaded=parseProject(serializeProject(project));
  expect(loaded.objects[0].w).toBe(3);
  const plan=createPlan(loaded);
  expect(plan.children.length).toBe(2);
  expect((plan.children[0] as Mesh).geometry.attributes.position.count).toBe(36);
  disposePlan(plan);
  loaded.objects[0].asset!.parts[0].data='@@@@';
  expect(()=>parseProject(serializeProject(loaded))).toThrow();
});
