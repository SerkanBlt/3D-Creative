import { expect, it } from 'vitest';
import { Texture, BoxGeometry, Float32BufferAttribute, Mesh, MeshStandardNodeMaterial } from 'three/webgpu';
import { BakeSurfaces, finishFor } from './BakeSurfaces';
import { createPlan, disposePlan } from './geometry';
import { createPlanMaterials } from './surfaces';
import { migrateProject } from '../project/project';

it('seçilen kaplama, modele göre atanan varsayılan dokudan önce gelir',()=>{
  const materials=createPlanMaterials();
  const mesh=new Mesh(new BoxGeometry(),materials.solid('#a27950'));
  mesh.userData.model='table';
  expect(finishFor(mesh)).toBe('timber');
  const original=mesh.material;
  mesh.material=materials.solid('#a27950','smooth');
  expect(finishFor(mesh)).toBe('existing');
  mesh.material=materials.solid('#a27950','metal');
  expect(finishFor(mesh)).toBe('brushed');
  expect(original.userData.covering).toBe('');
});

it('aynı malzemeyi kullanan metal ve kumaş, ışık UV’lerini ve proje renklerini korur',()=>{
  const details=new BakeSurfaces();
  const original=new MeshStandardNodeMaterial({color:0x7f828e});
  const meshes=['fridge','sofa'].map(model=>{
    const mesh=new Mesh(new BoxGeometry().toNonIndexed(),original);
    mesh.userData.model=model;
    const uv=mesh.geometry.getAttribute('uv');
    const light=new Float32BufferAttribute(new Float32Array(uv.count*2),2);
    mesh.geometry.setAttribute('uv1',light);
    details.apply(mesh);
    expect(mesh.geometry.getAttribute('uv')).toBe(uv);
    expect(mesh.geometry.getAttribute('uv1')).toBe(light);
    expect(mesh.geometry.getAttribute('uv2').count).toBe(uv.count);
    expect(mesh.material.bumpMap?.channel).toBe(2);
    return mesh;
  });
  expect(meshes[0].material.metalness).toBeGreaterThan(meshes[1].material.metalness);
  expect(meshes[0].material.map).not.toBe(meshes[1].material.map);
  details.dispose();
  for(const mesh of meshes){
    expect(mesh.material).toBe(original);
    expect(mesh.geometry.getAttribute('uv2')).toBeUndefined();
  }
  expect(original.map).toBeNull();
  expect(original.color.getHex()).toBe(0x7f828e);
});

it.each(['tv','monitor','laptop','tablet'])('%s ekran camı ve kasası ayrı kaplama alır',model=>{
  const plan=createPlan(migrateProject({version:4, floors:[], walls:[], windows:[], doors:[],
    objects:[{id:1,name:model,model,w:1,d:.2,h:.7,x:0,y:0,z:0,a:0,color:'#525962'}]}));
  const kinds=plan.children.map(mesh=>finishFor(mesh as Mesh<BoxGeometry,MeshStandardNodeMaterial>));
  expect(kinds.filter(kind=>kind==='screen')).toHaveLength(1);
  expect(kinds.filter(kind=>kind==='case')).toHaveLength(1);
  disposePlan(plan);
});

it('zemin dokusunu, proje rengini ve hesaplanan ışık haritasını birlikte korur',()=>{
  const floor=createPlanMaterials().floor('wood','#866143');
  floor.lightMap=new Texture();
  floor.lightMapIntensity=2.8;
  const mesh=new Mesh(new BoxGeometry(),floor);
  const details=new BakeSurfaces();
  details.apply(mesh);
  expect(mesh.material.color.getHex()).toBe(0x866143);
  expect(mesh.material.map).toBe(floor.map);
  expect(mesh.material.lightMap).toBe(floor.lightMap);
  expect(mesh.material.lightMapIntensity).toBe(2.8);
  details.dispose();
});
