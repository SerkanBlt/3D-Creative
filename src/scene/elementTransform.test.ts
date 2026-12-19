import {expect,it} from 'vitest';
import {Matrix4,Mesh,Vector3} from 'three/webgpu';
import {elementTransform,selectedVertices} from './elementTransform';
import {topology,packSurface,vertexKey,edges} from './polyEdit';
import {studioPlan} from './studioModel';
import {disposePlan} from './geometry';
import {newProject,parseProject,serializeProject} from '../project/project';

const item={id:1,name:'Kutu',x:0,y:0,z:0,w:1,d:.6,h:.75,a:0,color:'#ffffff'};
for(const mode of ['vertex','edge','face'] as const){
  it.each(['translate','rotate','scale'])('%s '+mode+' moves shared corners once, keeps other vertices and restores selection',action=>{
    const plan=studioPlan(item),mesh=plan.children[0] as Mesh,t=topology(mesh);
    const ids=mode==='vertex'?[vertexKey(t.faces[0][0].p)]:mode==='edge'?[edges(t.faces[0])[0].id]:['0'];
    const selection=elementTransform(mesh,t,mode,ids)!;
    const keys=selectedVertices(t,mode,ids);
    expect(keys.size).toBe({vertex:1,edge:2,face:4}[mode]);
    const center=keys.size===1?mesh.position:selection.bounds.getCenter(new Vector3());
    const delta=new Matrix4().makeTranslation(center).multiply(action==='translate'?new Matrix4().makeTranslation(.06,.03,.02):
      action==='rotate'?new Matrix4().makeRotationX(.18):new Matrix4().makeScale(1.1,1.1,1.1))
      .multiply(new Matrix4().makeTranslation(center.clone().negate()));
    const faces=selection.transform(delta);
    const component=packSurface({kind:'original'},t,faces);
    const saved=parseProject(serializeProject({...newProject(),objects:[{...item,components:{0:component}}]})).objects[0];
    const updated=studioPlan(saved),next=topology(updated.children[0] as Mesh,component.mesh!.counts);
    expect(next.vertices.size).toBe(t.vertices.size);
    expect(selection.restore(next)).toHaveLength(1);
    for(const [key,v] of t.vertices){
      const expected=v.p.clone();
      if(keys.has(key))expected.add(mesh.position).applyMatrix4(delta).sub(mesh.position);
      expect([...next.vertices.values()].some(a=>a.p.distanceTo(expected)<1e-5)).toBe(true);
    }
    disposePlan(plan);disposePlan(updated);
  });
}
it('adjacent face selections share two vertices',()=>{
  const plan=studioPlan(item),t=topology(plan.children[0] as Mesh);
  expect(selectedVertices(t,'face',['0','2']).size).toBe(6);
  disposePlan(plan);
});
