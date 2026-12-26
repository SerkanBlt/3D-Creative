import {BoxGeometry,Mesh,OrthographicCamera,Vector3} from 'three/webgpu';
import {expect,it} from 'vitest';
import {dragMeasure,liveSurface} from './surfaceDrag';
import {edges,editSurface,topology,type Options} from './polyEdit';
import {partGeometry} from '../project/modelAsset';

it.each(['extrude','bevel','inset','loop'] as const)('%s preview matches committed vertices and cancels cleanly',action=>{
  const original=new BoxGeometry(),mesh=new Mesh(original),t=topology(mesh);
  const keys=action==='extrude'||action==='inset'?['0']:[edges(t.faces[0])[0].id];
  const o:Options={action,amount:.035,axis:'normal',segments:4,slide:.16,individual:false};
  const live=liveSurface(mesh,t,keys);
  live.update({...o,amount:.01,slide:0});
  live.update(o);
  const part=editSurface(mesh,{kind:'original'},t,keys,o);
  const raw=partGeometry(part.mesh!).vertices,positions=mesh.geometry.getAttribute('position');
  expect(raw.length).toBe(positions.count*8);
  for(let i=0;i<positions.count;i++){
    const pos=new Vector3().fromArray(raw,i*8).add(new Vector3().fromArray(part.offset!));
    expect(pos.distanceTo(new Vector3().fromBufferAttribute(positions,i))).toBeLessThan(1e-6);
  }
  live.dispose();
  expect(mesh.geometry).toBe(original);
  original.dispose();
});

it('drag scale follows the orthographic zoom and supports inward extrusion',()=>{
  const mesh=new Mesh(new BoxGeometry()),t=topology(mesh);
  const camera=new OrthographicCamera(-1,1,1,-1,.001,500);
  camera.position.set(0,0,4);camera.updateMatrixWorld();
  const o:Options={action:'extrude',axis:'z',amount:0,segments:1,individual:false,slide:0};
  const measure=()=>dragMeasure(t,'0',o,mesh,camera,400,400)(0,20,1);
  expect(measure().amount).toBeCloseTo(-.1);
  camera.zoom=2;camera.updateProjectionMatrix();
  expect(measure().amount).toBeCloseTo(-.05);
  mesh.geometry.dispose();
});
