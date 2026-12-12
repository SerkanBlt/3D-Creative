import {expect,test} from 'vitest';
import {insertPose,sample,targets,setMotion,validateMotion,type Motion} from './motion';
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
});
