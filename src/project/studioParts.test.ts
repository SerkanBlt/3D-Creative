import {it,expect} from 'vitest';
import {Matrix4,Mesh,Vector3} from 'three/webgpu';
import {operate,members} from './studioParts';
import {studioPlan} from '../scene/studioModel';
import {transformed} from '../scene/studioTransform';
import {disposePlan} from '../scene/geometry';
import {newProject,parseProject,serializeProject} from './project';
import type {Furniture} from './schema';

const item:Furniture={id:1,name:'Test',color:'#115566',w:1,h:1,d:1,x:0,y:0,z:0,a:0};
it('grubu döndürür, ölçekler, kaydeder ve seçilmeyen parçayı korur',()=>{
  const one=operate(item,[0],'box').next;
  const two=operate(one,[1],'copy').next;
  const group=operate(two,[1,2],'group').next;
  const plan=studioPlan(group);
  const delta=new Matrix4().makeRotationY(Math.PI/2).scale(new Vector3(2,2,2));
  const changed=transformed(group,plan,[1,2],delta);
  const saved=parseProject(serializeProject({...newProject(),objects:[changed]})).objects[0];
  expect(members(saved,2)).toEqual([1,2]);
  expect(saved.components?.[0]).toBeUndefined();
  const result=studioPlan(saved);
  for(const i of [1,2]){
    const vertex=(m:Mesh)=>new Vector3().fromBufferAttribute(m.geometry.attributes.position,0).applyMatrix4(m.matrix);
    const mesh=result.children[i] as Mesh;
    mesh.updateMatrix();
    expect(vertex(mesh).distanceTo(vertex(plan.children[i] as Mesh).applyMatrix4(delta))).toBeLessThan(.00001);
  }
  disposePlan(plan);disposePlan(result);
});
it('silme sonrası kuralları yeniden numaralandırır',()=>{
  const one=operate(item,[0],'box').next;
  const two=operate(one,[1],'cylinder').next;
  two.rules=[{type:'exclude',a:1,b:2,first:'rounded',second:'rounded'}];
  expect(()=>operate(two,[1],'delete')).toThrow(/kural/);
  const next=operate(two,[0],'delete').next;
  expect(next.rules?.[0]).toMatchObject({a:0,b:1});
  expect(()=>operate(next,[0,1],'delete')).toThrow();
});

it('yeni parçaları farklı konumlara yerleştirir',()=>{
  const first=operate(item,[0],'box').next;
  const second=operate(first,[1],'cylinder').next;
  expect(second.components?.[1].offset).not.toEqual(second.components?.[2].offset);
});

it.each(['box','cylinder'] as const)('%s kenar yuvarlatması ölçüyü değiştirmeden kaydedilir',base=>{
  const draft=operate(item,[0],base).next;
  draft.components![1].edge=.2;
  const saved=parseProject(serializeProject({...newProject(),objects:[draft]})).objects[0];
  const rounded=studioPlan(saved);
  const g=(rounded.children[1] as Mesh).geometry;
  expect(g.type).toBe(base==='box'?'RoundedBoxGeometry':'LatheGeometry');
  g.computeBoundingBox();
  for(const n of g.boundingBox!.getSize(new Vector3()).toArray())expect(n).toBeCloseTo(.2);
  saved.components![1].edge=0;
  const sharp=studioPlan(saved);
  expect((sharp.children[1] as Mesh).geometry.type).toBe(base==='box'?'BoxGeometry':'CylinderGeometry');
  disposePlan(rounded);disposePlan(sharp);
});
