import {expect,test} from 'vitest';
import {BoxGeometry,Group,Mesh,MeshStandardNodeMaterial,Vector3,Matrix4} from 'three/webgpu';
import {transportScene} from './transport';

test('Aynı geometrinin ayrı ölçekleri tek yerel BVH kullanır',()=>{
  const scene=new Group();
  const a=new Mesh(new BoxGeometry()),b=new Mesh(new BoxGeometry());
  b.scale.set(2,3,4);
  b.position.set(7,6,5);
  scene.add(a,b);
  scene.updateMatrixWorld();
  const {instances,local,faces,nodes}=transportScene(scene);
  expect(instances.length).toBe(40);
  expect(faces.length).toBe(12*12);
  expect(local.length).toBe(23*8);
  expect(nodes.length).toBe(3*8);
  const point=new Vector3(8,6,5).applyMatrix4(new Matrix4().fromArray(instances,20));
  expect(point.distanceTo(new Vector3(.5,0,0))).toBeLessThan(1e-6);
});

test('Cam portal ışığı örnekler, opak üçgen ağacına girmez',()=>{
  const scene=new Group();
  const pane=new Mesh(new BoxGeometry(),new MeshStandardNodeMaterial({transparent:true}));
  pane.userData.portal=[0,1,0,2,2,0,0,0,0,1,0,0];
  scene.add(pane,new Mesh(new BoxGeometry()),new Mesh(new BoxGeometry().translate(2,0,0)));
  const data=transportScene(scene);
  expect(data.count).toBe(1);
  expect([...data.portals]).toEqual(pane.userData.portal);
  expect(data.faces.length).toBe(24*12);
  expect(data.instances[39]).toBe(23);
  expect(data.local[23*8+3]).toBe(46);
});
