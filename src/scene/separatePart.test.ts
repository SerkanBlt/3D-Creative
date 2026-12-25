import {it,expect} from 'vitest';
import {bakeInput} from './SceneBake';
import {bakeAtlas} from './bakeAtlas';
import {DirectionalLight,Box3,Mesh,Vector3} from 'three/webgpu';
import {newProject,serializeProject,parseProject} from '../project/project';
import {pack} from '../project/modelAsset';
import {doorPose} from '../project/doorPose';
import {applyDoorMotion} from '../project/openingState';
import {studioPlan,separatePart} from './studioModel';
import {disposePlan} from './geometry';
import {topology} from './polyEdit';

const item={id:1,name:'Model',x:0,y:0,z:0,w:1,d:.6,h:.75,a:0,color:'#225588'};
it('retains only the chosen polygon color on both triangles through project serialization',()=>{
  const saved=parseProject(serializeProject({...newProject(),objects:[{...item,
    components:{0:{kind:'original',faceColors:{1:'#ff0000'}}}}]}));
  const plan=studioPlan(saved.objects[0]),mesh=plan.children[0] as Mesh;
  const colors=mesh.geometry.attributes.color,t=topology(mesh);
  expect(t.lookup.filter(i=>i===1)).toHaveLength(2);
  t.lookup.forEach((id,i)=>expect(colors.getX(i*3)===1).toBe(id===1));
  const atlas=bakeAtlas(bakeInput(plan,new DirectionalLight()));
  t.lookup.forEach((id,i)=>expect(atlas.faces[i*16+12]===1).toBe(id===1));
  disposePlan(plan);
});

it('separates disconnected imported triangles without shifting or changing UVs',()=>{
  const data=new Float32Array([0,2].flatMap(x=>[[x,0],[x+1,0],[x,1]].flatMap(([u,v])=>[u,v,0,0,0,1,u,v])));
  const asset={parts:[{name:'Panel',color:'#ffffff',roughness:.5,metalness:0,opacity:1,data:pack(new Uint8Array(data.buffer))}]};
  const original={...item,asset};
  const next=separatePart(original,0);
  const a=studioPlan(original),b=studioPlan(parseProject(serializeProject({...newProject(),objects:[next]})).objects[0]);
  expect(b.children).toHaveLength(2);
  const bounds=(o:typeof a)=>new Box3().setFromObject(o);
  expect(bounds(a).min.distanceTo(bounds(b).min)).toBeLessThan(.00001);
  expect(bounds(a).max.distanceTo(bounds(b).max)).toBeLessThan(.00001);
  expect(new Box3().setFromObject(b.children[1]).getCenter(new Vector3()).x).toBeCloseTo(1/3);
  expect((b.children[1] as Mesh).geometry.attributes.uv.getX(0)).toBe(2);
  disposePlan(a);disposePlan(b);
});

it('reverses the swing around the same hinge and leaves sliding unchanged',()=>{
  const door={id:'door-test',name:'Kapı',x:0,y:0,len:1,closed:20,open:110};
  for(const openingSide of ['left','right'] as const){
    const source={...door,openingSide};
    const project=applyDoorMotion({...newProject(),doors:[source]},{kind:'doors',index:0},'hinged',openingSide,'out');
    const changed=parseProject(serializeProject(project)).doors[0];
    expect(doorPose(changed,false)).toEqual(doorPose(source,false));
    expect(doorPose(changed,true,.5).angle+doorPose(source,true,.5).angle).toBeCloseTo(2*20*Math.PI/180);
    expect(doorPose({...changed,motion:'sliding'},true)).toEqual(doorPose({...source,motion:'sliding'},true));
  }
});
