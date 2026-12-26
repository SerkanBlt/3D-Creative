import {expect,it} from 'vitest';
import {BoxGeometry,Color,Float32BufferAttribute,Group,Mesh,MeshStandardMaterial,SphereGeometry} from 'three';
import {DirectionalLight,Mesh as NodeMesh} from 'three/webgpu';
import {partGeometry,validateAsset,type ModelAsset} from '../project/modelAsset';
import {newProject,parseProject,serializeProject} from '../project/project';
import type {Component} from '../project/configuration';
import {createPlan,disposePlan} from './geometry';
import {extractModel} from './importModel';
import {mergeParts} from './mergeParts';
import {packSurface,topology} from './polyEdit';
import {bakeInput} from './SceneBake';
import {simplifyModel} from './simplifyModel';
import {extractPart} from './studioModel';

// Each side of the box has its own colour.
const sides=['#ff0000','#00ff00','#0000ff','#808080','#ffff00','#204060'];
function box(){
  const g=new BoxGeometry(),colors=sides.flatMap(c=>Array(4).fill(new Color(c).toArray()).flat());
  g.setAttribute('color',new Float32BufferAttribute(colors,3));
  return new Mesh(g,new MeshStandardMaterial({vertexColors:true}));
}
const palette=(asset:ModelAsset,part=0)=>{
  const {colors}=partGeometry(asset.parts[part]),found=new Set<string>();
  for(let i=0;i<colors!.length;i+=3)found.add('#'+[...colors!.subarray(i,i+3)].map(c=>c.toString(16).padStart(2,'0')).join(''));
  return [...found];
};
const item=(asset:ModelAsset,components?:Record<number,Component>)=>({id:1,name:'Kutu',x:0,y:0,z:0,a:0,w:1,d:1,h:1,color:'#ffffff',asset,components});
const drawn=(asset:ModelAsset,components?:Record<number,Component>)=>createPlan({...newProject(),objects:[item(asset,components)]});

it('köşe renklerini içe aktarır, projede saklar ve çizer',async()=>{
  const {asset}=await extractModel(box(),'Kutu');
  expect(palette(asset)).toEqual(sides);
  const loaded=parseProject(serializeProject({...newProject(),objects:[item(asset)]})).objects[0].asset!;
  expect(palette(loaded)).toEqual(sides);
  const plan=drawn(loaded),mesh=plan.children[0] as Mesh<BoxGeometry,MeshStandardMaterial>;
  expect(mesh.material.vertexColors).toBe(true);
  const color=new Color().fromBufferAttribute(mesh.geometry.attributes.color as Float32BufferAttribute,20);
  expect('#'+color.getHexString()).toBe('#204060');
  // Bounced light in the light map uses the same colours.
  const {parts}=bakeInput(plan,new DirectionalLight());
  expect(parts[0].triangleColors!.slice(0,3)).toEqual([1,0,0]);
  disposePlan(plan);
  expect(()=>validateAsset({parts:[{...asset.parts[0],colors:'AAAA'}]})).toThrow('model rengi');
});

it('renkli ve renksiz parçaları birleştirirken renkleri karıştırmaz',async()=>{
  const root=new Group();
  root.add(box(),new Mesh(new BoxGeometry(),new MeshStandardMaterial()));
  const part=(mesh:Mesh)=>({name:'a',color:'#ffffff',roughness:.5,metalness:0,opacity:1,
    mesh:{data:new Float32Array(24),index:new Uint32Array([0,1,2]),...(mesh.geometry.attributes.color?{colors:new Uint32Array(3).fill(0xff0000)}:{})}});
  const [merged]=mergeParts(root.children.map(m=>part(m as Mesh)),1);
  expect([...merged.mesh.colors!]).toEqual([0xff0000,0xff0000,0xff0000,0xffffff,0xffffff,0xffffff]);
});

it('sadeleştirmede renk sınırını korur',async()=>{
  const g=new SphereGeometry(1,120,60),{position:p,normal:n}=g.attributes;
  const data=new Float32Array(p.count*8),colors=new Uint32Array(p.count);
  for(let i=0;i<p.count;i++){
    data.set([p.getX(i),p.getY(i),p.getZ(i),n.getX(i),n.getY(i),n.getZ(i),0,0],i*8);
    colors[i]=p.getY(i)>0?0xff0000:0x0000ff;
  }
  const [result]=await simplifyModel([{mesh:{data,colors,index:new Uint32Array(g.index!.array)},textured:false}],3000);
  expect(result.index.length/3).toBeLessThan(4000);
  expect(result.colors).toHaveLength(result.data.length/8);
  result.colors!.forEach((c,i)=>expect(c).toBe(result.data[i*8+1]>0?0xff0000:0x0000ff));
});

it('stüdyoda ayrılan ve düzenlenen parçada renkleri korur, seçilen renge uyar',async()=>{
  const {asset}=await extractModel(box(),'Kutu');
  expect(palette(extractPart(item(asset),0,'Kopya').asset!)).toEqual(sides);
  const plan=drawn(asset),t=topology(plan.children[0] as NodeMesh);
  const edited=packSurface({kind:'original'},t,t.faces);
  expect(palette({parts:[edited.mesh!]}).sort()).toEqual([...sides].sort());
  disposePlan(plan);
  const painted=drawn(asset,{0:{kind:'original',faceColors:{0:'#ffffff'}}}),mesh=painted.children[0] as NodeMesh;
  const color=(i:number)=>'#'+new Color().fromBufferAttribute(mesh.geometry.getAttribute('color') as Float32BufferAttribute,i).getHexString();
  expect([color(0),color(6)]).toEqual(['#ffffff','#00ff00']);
  // Face paint stays separate, so another edit cannot apply it twice.
  expect(topology(mesh).faces[0][0].tint).toBe(0xff0000);
  disposePlan(painted);
  const solid=drawn(asset,{0:{kind:'original',color:'#123456'}}),only=solid.children[0] as Mesh<BoxGeometry,MeshStandardMaterial>;
  expect([only.material.vertexColors,only.material.color.getHexString()]).toEqual([false,'123456']);
  disposePlan(solid);
});
