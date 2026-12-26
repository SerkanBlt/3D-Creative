import {expect,it} from 'vitest';
import {editArchitecture,type Selection} from './architecture';
import {createEditor,editFurniture,updateEditor} from './editor';
import {moveGroup} from './movement';
import {dragSnap,formatLength,type Snap} from './precision';
import {migrateProject,newProject,parseProject,serializeProject} from './project';
import {transformSelection} from './transforms';

const scene=()=>updateEditor(createEditor(newProject()),{type:'add',shape:'box'}).current.project;
const moved=(snap:Snap)=>moveGroup(scene(),[1],1,{x:.5734,y:.2126},snap,false).objects[0];

it('Snap ve Ctrl birlikte adımı belirler',()=>{
  expect([dragSnap(true,false),dragSnap(true,true),dragSnap(false,false),dragSnap(false,true)]).toEqual([true,false,false,'fine']);
  expect(moved(true)).toMatchObject({x:.55,y:.2});
  expect(moved(false)).toMatchObject({x:.57,y:.21});
  expect(moved('fine')).toMatchObject({x:.573,y:.213});
});

it('milimetreyle boyutlandırırken karşı kenar yerinde kalır',()=>{
  let project=scene();
  for(let i=0;i<7;i++)project=transformSelection(project,1,'right',.001,'fine');
  const item=project.objects[0];
  expect(item.w).toBe(1.007);
  expect(item.x-item.w/2).toBeCloseTo(-.5,6);
  expect(transformSelection(project,1,'elevate',.0034,'fine').objects[0].z).toBe(.003);
  expect(transformSelection(project,1,'height',.0034,'fine').objects[0].h).toBe(.753);
  expect(transformSelection(project,1,'right',-5,false).objects[0].w).toBe(.05);
});

it('sonraki işlemler ve kayıt milimetreyi korur',()=>{
  const project={...scene(),objects:[{...scene().objects[0],x:1.2345,w:1.234,h:.756}]};
  const {objects:[item]}=project;
  for(const snap of [true,false,'fine'] as const){
    // The panel sends the rounded values that it shows for the untouched fields.
    const fields={x:Number(formatLength(item.x)),y:0,z:0,w:1.234,d:.6,h:.756,a:15};
    expect(editFurniture(project,1,fields,snap).objects[0]).toMatchObject({x:1.2345,w:1.234,h:.756,a:15});
  }
  // Typing the nearby centimetre is a real edit.
  expect(editFurniture(project,1,{...item,x:1.23,w:1.23},false).objects[0]).toMatchObject({x:1.23,w:1.23});
  expect(transformSelection(project,1,'rotate',90,false).objects[0]).toMatchObject({x:1.2345,w:1.234,h:.756});
  expect(moveGroup(project,[1],1,{x:0,y:.5},true,false).objects[0]).toMatchObject({x:1.2345,y:.5});
  expect(parseProject(serializeProject(project)).objects[0]).toMatchObject({x:1.2345,w:1.234,h:.756});
});

it('duvar, kapı ve pencereyi de milimetreyle düzenler',()=>{
  const project=migrateProject({version:4,floors:[],objects:[],labels:[],
    walls:[{id:-1,x:0,y:0,w:4.123,d:.15,h:2.6}],
    windows:[{id:'w',name:'P',hostId:-1,width:1,offset:.5,sill:.75,height:1.2}],
    doors:[{id:'d',name:'K',hostId:-1,x:0,y:0,len:.9,offset:2,closed:0,open:90}]});
  const wall:Selection={kind:'walls',index:0},window:Selection={kind:'windows',index:0},door:Selection={kind:'doors',index:0};
  expect(moveGroup(project,[wall],wall,{x:.0123,y:0},'fine',false).walls[0]).toMatchObject({x:.012,w:4.123});
  expect(moveGroup(project,[window],window,{x:.0123,y:0},'fine',false).windows[0].offset).toBe(.512);
  expect(moveGroup(project,[door],door,{x:9,y:0},'fine',false).doors[0].offset).toBeCloseTo(3.223,6);
  expect(transformSelection(project,window,'right',.0024,'fine').windows[0].width).toBe(1.002);
  expect(transformSelection(project,wall,'elevate',.0024,'fine').walls[0].z).toBe(.002);
  expect(editArchitecture(project,wall,{x:0,y:0,z:0,w:4.123,d:.15,h:2.5},true).walls[0]).toMatchObject({w:4.123,h:2.5});
});

it('milimetreyi yalnızca varsa gösterir',()=>{
  expect([1,1.234,.05,.018,-.0004,1.2345,-2.005].map(formatLength)).toEqual(['1.00','1.234','0.05','0.018','0.00','1.235','-2.005']);
});
