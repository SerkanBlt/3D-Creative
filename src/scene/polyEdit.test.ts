import {extractModel} from './importModel';
import {studioPlan} from './studioModel';
import {disposePlan} from './geometry';
import {newProject,serializeProject,parseProject} from '../project/project';
import {it,expect} from 'vitest';
import {BoxGeometry,Mesh,TetrahedronGeometry} from 'three/webgpu';
import {editSurface,topology,edges,type Options} from './polyEdit';
import {assetPart} from './assetGeometry';
import {configurationError} from '../project/configuration';
const options:Options={action:'bevel',segments:3,amount:.02,slide:0,axis:'normal',individual:false};

it.each(['bevel','extrude','inset','loop','sharp'] as const)('%s on a closed box survives packing',action=>{
  const mesh=new Mesh(new BoxGeometry(1,1,1)),t=topology(mesh);
  expect(t.faces).toHaveLength(6);
  const selected=action==='extrude'||action==='inset'?['0']:[edges(t.faces[0])[0].id];
  const result=editSurface(mesh,{kind:'original'},t,selected,{...options,action});
  expect(configurationError({id:1,x:0,y:0,z:0,a:0,w:1,d:1,h:1,color:'#ffffff',name:'test',components:{0:result}})).toBeUndefined();
  const data=result.mesh!;
  const next=topology(new Mesh(assetPart(data,data.dims[0],data.dims[1],data.dims[2])),data.counts);
  expect(next.faces.length).toBe({loop:18,inset:10,extrude:10,bevel:9,sharp:6}[action]);
  expect([...next.links.values()].filter(ids=>ids.length!==2)).toEqual([]);
  if(action==='extrude')expect(Math.max(...data.dims)).toBeCloseTo(1.02);
});
it.each([false,true])('bevel freeform tetrahedron, all edges %s',all=>{
  const mesh=new Mesh(new TetrahedronGeometry()),t=topology(mesh);
  const result=editSurface(mesh,{kind:'original'},t,all?[...t.links.keys()]:[...t.links.keys()].slice(0,1),options);
  const data=result.mesh!;
  const next=topology(new Mesh(assetPart(data,data.dims[0],data.dims[1],data.dims[2])),data.counts);
  expect(next.faces.length).toBeGreaterThan(4);
  expect([...next.links.values()].filter(ids=>ids.length!==2)).toEqual([]);
});

it('two adjacent edges',()=>{
  const mesh=new Mesh(new BoxGeometry()),t=topology(mesh);
  const data=editSurface(mesh,{kind:'original'},t,edges(t.faces[0]).slice(0,2).map(e=>e.id),options).mesh!;
  const next=topology(new Mesh(assetPart(data,data.dims[0],data.dims[1],data.dims[2])),data.counts);
  expect([...next.links].filter(([,ids])=>ids.length!==2)).toEqual([]);
});

it('freeform asset preserves selected bevel and polygon topology through project JSON',async()=>{
  const obj=new Mesh(new TetrahedronGeometry(.4));
  const model=await extractModel(obj,'Piramit');
  const item={...model,id:1,x:0,y:0,z:0,a:0};
  const plan=studioPlan(item);
  const mesh=plan.children[0] as Mesh;
  const t=topology(mesh);
  const result=editSurface(mesh,{kind:'original'},t,[...t.links.keys()].slice(0,1),options);
  const saved=parseProject(serializeProject({...newProject(),objects:[{...item,components:{0:result}}]})).objects[0];
  const after=studioPlan(saved);
  const surface=topology(after.children[0] as Mesh,saved.components![0].mesh!.counts);
  expect(surface.faces.length).toBeGreaterThan(t.faces.length);
  expect([...surface.links.values()].every(indices=>indices.length===2)).toBe(true);
  disposePlan(after);disposePlan(plan);
  obj.geometry.dispose();for(const m of [obj.material].flat())m.dispose();
});
