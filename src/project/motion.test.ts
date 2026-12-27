import {expect,test} from 'vitest';
import {insertPose,sample,targets,setMotion,validateMotion,translateTime,end,type Motion} from './motion';
import {Vector3} from 'three';
import {motionMatrix} from '../scene/motionMatrix';
import {newProject,serializeProject,parseProject} from './project';

const first={x:0,y:0,z:0,rx:0,ry:0,rz:0,time:1,wait:1,ease:'linear',curve:false} as const;
const track:Motion={repeat:'once',keys:[first,{...first,x:4,time:4},{...first,x:6,time:7,wait:0,rz:360}]};

test('independent intervals, holds, rotations and backwards scrubbing',()=>{
  expect(sample(track,6)).toMatchObject({x:5,rz:180});
  expect(sample(track,4.8).x).toBe(4);
  expect(sample(track,3).x).toBe(2);
  expect(sample(track,0).x).toBe(0);
  expect(sample({...track,repeat:'loop'},9).x).toBe(2);
  expect(sample({...track,repeat:'bounce'},8).x).toBe(5);
});
test('auto keys replace or shorten a hold without mutating the original',()=>{
  const edited=insertPose(track,1.5,{...first,y:1});
  expect(edited.keys[0].wait).toBe(.499);
  expect(insertPose(edited,1.5,first).keys).toHaveLength(4);
  expect(track.keys[0].wait).toBe(1);
  expect(()=>validateMotion({...track,keys:[first,first]})).toThrow();
});
test('animation survives V7 and preserves the original design',()=>{
  const project=newProject();
  project.floors.push({x:2,y:3,w:2,d:2,z:0});
  const animated=setMotion(project,targets(project)[0],track);
  const restored=parseProject(serializeProject(animated));
  expect(restored.floors[0]).toMatchObject({x:2,y:3,motionTrack:track});
  expect(project.floors[0].motionTrack).toBeUndefined();
  expect(sample(targets(restored)[0].motion!,3)).toMatchObject({w:2,d:2,h:.04});
});

test('independent size and rotation intervals share time and survive a project round trip',()=>{
  const a={...first,time:0,wait:0,w:1,d:1,h:1};
  const motion:Motion={keys:[a,{...a,time:10,x:10}],repeat:'once',pivot:'bottom',lanes:{
    h:[a,{...a,time:3,h:4}], rotation:[{...a,time:5},{...a,time:10,rx:90}],
    w:[a,{...a,time:12,w:4}],
  }};
  const p=newProject();
  p.walls.push({id:-1,x:0,y:0,z:0,w:1,d:1,h:1});
  const restored=parseProject(serializeProject(setMotion(p,targets(p)[0],motion)));
  const m=targets(restored)[0].motion!;
  expect(sample(m,2)).toMatchObject({x:2,h:3,rx:0,w:1.5});
  expect(sample(m,7.5)).toMatchObject({x:7.5,h:4,rx:45});
  expect(sample(translateTime(m,2),4)).toMatchObject({x:2,h:3,rx:0,w:1.5});
  expect(end(m)).toBe(12);
  expect(()=>validateMotion({...m,lanes:{h:[{...a,h:0}]}})).toThrow();
});

test('scaling respects a rotated item’s local width and keeps the selected pivot fixed',()=>{
  const p=newProject();
  p.objects.push({id:1,x:2,y:3,z:1,a:90,w:1,d:1,h:2,color:'#123456',name:'Silindir',shape:'cylinder'});
  const t=targets(p)[0];
  for(const [pivot,z] of [['bottom',1],['center',2],['top',3]] as const){
    const target={...t,motion:{...track,pivot}};
    const anchor=new Vector3(2,z,3);
    const matrix=motionMatrix(target,{...t.base,w:2,h:4,rx:90});
    expect(anchor.clone().applyMatrix4(matrix).distanceTo(anchor)).toBeLessThan(1e-6);
    expect(new Vector3(2,z,3.5).applyMatrix4(matrix).distanceTo(anchor)).toBeCloseTo(1);
    expect(new Vector3(2.5,z,3).applyMatrix4(matrix).distanceTo(anchor)).toBeCloseTo(.5);
  }
});

test('opening lane animates a door without changing its design state',()=>{
  const p=newProject();
  p.doors.push({id:'d',name:'Kapı',x:0,y:0,len:.9,closed:0,open:90,isOpen:false});
  const t=targets(p)[0];
  expect(t.opening).toBe(0);
  expect(t.base.open).toBeUndefined();
  const motion:Motion={keys:[t.base],repeat:'once',lanes:{open:[{...t.base,open:0,wait:1},{...t.base,time:3,open:1}]}};
  const restored=parseProject(serializeProject(setMotion(p,t,motion)));
  const m=targets(restored)[0].motion!;
  expect(sample(m,.5).open).toBe(0);
  expect(sample(m,2).open).toBe(.5);
  expect(sample(m,9).open).toBe(1);
  expect(sample({...m,lanes:{}},2).open).toBeUndefined();
  expect(restored.doors[0].isOpen).toBe(false);
  expect(()=>validateMotion({...m,lanes:{open:[{...t.base,open:2}]}})).toThrow();
});
