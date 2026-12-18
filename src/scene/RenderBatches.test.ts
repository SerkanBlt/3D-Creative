import {expect,it} from 'vitest';
import {BatchedMesh,BoxGeometry,Group,InstancedMesh,Matrix4,Mesh,MeshStandardNodeMaterial,Scene,Texture} from 'three/webgpu';
import {RenderBatches} from './RenderBatches';

function setup(multiDraw=true){
  const scene=new Scene(),plan=new Group(),material=new MeshStandardNodeMaterial();
  scene.add(plan);
  const parts=Array.from({length:4},(_,i)=>{
    const mesh=new Mesh(new BoxGeometry(),material);
    mesh.position.x=i;
    plan.add(mesh);
    return mesh;
  });
  const batches=new RenderBatches(multiDraw);
  const draw=()=>{
    batches.begin(scene,plan);
    return scene.children[1].children[0] as Mesh;
  };
  return {scene,plan,material,parts,batches,draw};
}

it('eş parçaları tek seferde çizer, seçimi ve animasyon matrislerini korur',()=>{
  const {parts,plan,scene,batches,draw}=setup(false);
  const outline=new Group();
  parts[0].add(outline);
  const mesh=draw() as InstancedMesh;
  expect(mesh).toBeInstanceOf(InstancedMesh);
  expect(mesh.count).toBe(4);
  expect(parts[0].layers.mask).toBe(0);
  expect(outline.layers.mask).toBe(1);
  batches.end();
  expect(scene.children).toEqual([plan]);
  expect(plan.children).toEqual(parts);
  expect(parts.every(p=>p.layers.mask===1)).toBe(true);
  parts[2].matrixAutoUpdate=false;
  parts[2].matrix.makeTranslation(1,2,3);
  const actual=new Matrix4();
  (draw() as InstancedMesh).getMatrixAt(2,actual);
  expect(actual.equals(parts[2].matrix)).toBe(true);
  batches.dispose();
  expect(parts[2].layers.mask).toBe(1);
});

it('farklı geometrileri gruplar ve saydam parçaları ayrı tutar',()=>{
  const {parts,batches,draw}=setup();
  parts[1].geometry.translate(1,0,0);
  parts[3].material=new MeshStandardNodeMaterial({transparent:true});
  expect(draw()).toBeInstanceOf(BatchedMesh);
  expect(parts[3].layers.mask).toBe(1);
  batches.dispose();
});

it('ışık koordinatlarını korur ve taşıma sırasında özgün parçalara döner',()=>{
  const {parts,batches,draw,material}=setup();
  draw();
  batches.end();
  const finish=material.clone();
  finish.lightMap=new Texture();
  parts.forEach((p,i)=>{
    p.material=finish;
    p.geometry.setAttribute('uv1',p.geometry.attributes.uv.clone().setX(0,i/4));
  });
  parts[3].userData.furnitureLeaf=0;
  const merged=draw();
  expect(merged.geometry.attributes.uv1.getX(24)).toBe(.25);
  expect(parts[3].layers.mask).toBe(1);
  batches.end();
  parts[1].position.z=2;
  expect(draw().visible).toBe(false);
  expect(parts.every(p=>p.layers.mask===1)).toBe(true);
  batches.end();
  parts[1].position.z=0;
  expect(draw().visible).toBe(true);
  batches.dispose();
});

it.each([false,true])('renk önizlemesinde ortak malzemeyi ve çizim grubunu korur (bake=%s)',baked=>{
  const {scene,plan,parts,material,batches,draw}=setup();
  if(baked)material.lightMap=new Texture();
  const proxy=draw();
  batches.end();
  const tint=new MeshStandardNodeMaterial({color:'#abcdef'});
  parts[0].material=tint;
  batches.begin(scene,plan,new Map([[parts[0],material]]));
  expect(proxy.visible).toBe(false);
  expect(parts.every(p=>p.layers.mask===1)).toBe(true);
  expect(parts[1].material).toBe(material);
  batches.end();
  parts[0].material=material;
  expect(draw()).toBe(proxy);
  expect(proxy.visible).toBe(true);
  expect(parts[0].layers.mask).toBe(0);
  batches.dispose();
  tint.dispose();
});
