import {fitImage} from './faceCoverings';
import {coverDrag} from './coverDrag';
import {OrthographicCamera} from 'three/webgpu';
import {expect,it} from 'vitest';
import {Mesh,type MeshStandardNodeMaterial,type BufferGeometry} from 'three/webgpu';
import {configurationError} from '../project/configuration';
import {defaultPlacement,type FaceCovering} from '../project/faceCoverings';
import {newProject,parseProject,serializeProject} from '../project/project';
import {studioPlan,separatePart} from './studioModel';
import {disposePlan} from './geometry';
import {topology,editSurface} from './polyEdit';

const wood:FaceCovering={...defaultPlacement,pattern:'wood'};
const tile:FaceCovering={...defaultPlacement,pattern:'tile',width:50,height:25,angle:90,x:5,y:-10};
const part={kind:'original' as const,faceCoverings:{0:wood,4:tile},faceColors:{4:'#ff0066'}};
const item={id:1,name:'Panel',x:0,y:0,z:0,w:1,d:.5,h:.75,a:0,color:'#ffffff',components:{0:part}};

it('projects independent face coordinates in centimetres, retaining original UVs and tint',()=>{
  const plan=studioPlan(item);
  const mesh=plan.children[0] as Mesh<BufferGeometry,MeshStandardNodeMaterial>;
  const {lookup}=topology(mesh),{faceUV,position,color,uv}=mesh.geometry.attributes;
  expect(mesh.material.colorNode).toBeTruthy();
  const layers=new Set<number>();
  for(let i=0;i<position.count;i++){
    const id=lookup[Math.floor(i/3)];
    layers.add(faceUV.getZ(i));
    if(id===4){
      expect(faceUV.getX(i)).toBeCloseTo(.5+(position.getY(i)+.1)/.5);
      expect(faceUV.getY(i)).toBeCloseTo(.5-(position.getX(i)-.05)/.25);
      expect(color.getY(i)).toBe(0);
    }else if(id===0){
      expect(faceUV.getX(i)).toBeCloseTo(.5-position.getZ(i));
      expect(faceUV.getY(i)).toBeCloseTo(.5+position.getY(i));
    }else expect(faceUV.getZ(i)).toBe(0);
    expect([0,1]).toContain(uv.getX(i));
  }
  expect(layers.size).toBe(3);
  disposePlan(plan);
});

it('remaps the selected finish on separation, saves and reloads it independently',()=>{
  const split=separatePart(item,0,['4']);
  const saved=parseProject(serializeProject({...newProject(),objects:[split]})).objects[0];
  expect(saved.components?.[0].faceCoverings).toEqual({0:wood});
  expect(saved.components?.[1].faceCoverings).toEqual({0:tile});
  expect(saved.components?.[1].faceColors).toEqual({0:'#ff0066'});
});

it('carries the selected finish to the extruded cap and leaves new walls uncoated',()=>{
  const plan=studioPlan(item),mesh=plan.children[0] as Mesh;
  const next=editSurface(mesh,part,topology(mesh),['4'],{action:'extrude',axis:'normal',amount:.1,individual:false,segments:1,slide:0});
  expect(next.faceCoverings).toEqual({0:wood,5:tile});
  disposePlan(plan);
});

it('rejects zero size, invalid patterns and nonfinite shifts',()=>{
  for(const patch of [{width:0},{pattern:'missing'},{x:Infinity}]){
    const faceCoverings={0:{...wood,...patch} as FaceCovering};
    expect(configurationError({...item,components:{0:{...part,faceCoverings}}})).toContain('kaplama');
  }
});

it('validates embedded images and preserves them on separation',()=>{
  const faceImages=[{name:'panel.png',w:1,h:1,rgba:'/wAA/w=='}];
  const faceCoverings={4:{...tile,pattern:'image' as const,image:0}};
  const model={...item,components:{0:{...part,faceImages,faceCoverings}}};
  expect(configurationError(model)).toBeUndefined();
  const split=separatePart(model,0,['4']);
  const saved=parseProject(serializeProject({...newProject(),objects:[split]})).objects[0];
  expect(saved.components?.[1].faceImages).toEqual(faceImages);
  expect(saved.components?.[1].faceCoverings?.[0]).toEqual(faceCoverings[4]);
  expect(configurationError({...model,components:{0:{...part,faceImages:[],faceCoverings}}})).toContain('kaplama');
  expect(configurationError({...model,components:{0:{...part,faceImages:[{...faceImages[0],rgba:'invalid'}],faceCoverings}}})).toContain('görsel');
});

it.each(['move','scale','rotate'] as const)('matches the live %s texture coordinates after rebuilding a tilted view',mode=>{
  const plan=studioPlan(item),mesh=plan.children[0] as Mesh;
  mesh.updateMatrixWorld(true);
  const camera=new OrthographicCamera(-1,1,1,-1,.01,100);
  camera.position.set(1,1,3);camera.lookAt(mesh.position);camera.updateMatrixWorld();
  const rect={left:0,top:0,width:600,height:600} as DOMRect;
  const point=(clientX:number,clientY:number)=>({clientX,clientY,pointerId:1} as PointerEvent);
  const drag=coverDrag(mesh,topology(mesh),part.faceCoverings,['0','4'],'4',mode,camera,rect,point(350,290))!;
  const uv=mesh.geometry.attributes.faceUV;
  const before=uv.array.slice();
  drag.update(point(365,340));
  expect(uv.array).not.toEqual(before);
  const result=drag.finish(true);
  const rebuilt=studioPlan({...item,components:{0:{...part,faceCoverings:result}}});
  const after=(rebuilt.children[0] as Mesh).geometry.attributes.faceUV.array;
  after.forEach((value,i)=>expect(uv.array[i]).toBeCloseTo(value,4));
  disposePlan(rebuilt);disposePlan(plan);
});

it('fits landscape and portrait images on each face using the face axes',()=>{
  const plan=studioPlan(item),mesh=plan.children[0] as Mesh;
  const {faces}=topology(mesh);
  const image={w:200,h:100,rgba:'',name:'test'};
  expect(fitImage(faces[4],image)).toEqual({width:100,height:50,angle:0,x:0,y:0,repeat:false});
  expect(fitImage(faces[0],image)).toMatchObject({width:50,height:25});
  expect(fitImage(faces[4],{...image,w:50})).toMatchObject({width:37.5,height:75});
  expect(fitImage(faces[4],image,true)).toMatchObject({width:100,height:75});
  disposePlan(plan);
});
