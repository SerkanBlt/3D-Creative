import {expect,test} from 'vitest';
import {addView} from './cameraTrack';
import {sample,validateMotion} from './motion';
import {newProject,parseProject,serializeProject} from './project';

const view={x:0,y:0,z:1.6,rx:0,rz:170};

test('camera points turn the short way and survive a project round trip',()=>{
  const track=addView(addView(undefined,0,view),2,{...view,x:4,rz:-170});
  expect(sample(track,1)).toMatchObject({x:2,z:1.6,rz:180});
  expect(addView(track,2,{...view,x:8}).keys).toHaveLength(2);
  const restored=parseProject(serializeProject({...newProject(),cameraTrack:track}));
  expect(restored.cameraTrack).toEqual(track);
  validateMotion(restored.cameraTrack!);
  expect(()=>parseProject(serializeProject({...newProject(),cameraTrack:{keys:[],repeat:'once'}}))).toThrow();
});
