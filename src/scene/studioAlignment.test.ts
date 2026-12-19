import {it,expect} from 'vitest';
import {Box3,Vector3} from 'three/webgpu';
import {alignMove,snapScale} from './studioAlignment';
const box=(x:number,y=0)=>new Box3(new Vector3(x-.1,y-.1,-.1),new Vector3(x+.1,y+.1,.1));
it('Cling önceliği, yakın kenar ve merkez hizası, kilitli eksen',()=>{
  const p=new Vector3(.31,.01,0);
  const data={moving:box(0),others:[box(.525)]};
  const guides=alignMove(p,new Vector3(),'X',data,true,true);
  expect(guides).toHaveLength(1);
  expect(guides[0].value).toBeCloseTo(.425);
  expect(p.x).toBeCloseTo(.325);
  expect(p.y).toBe(.01);
  p.x=.51;
  alignMove(p,new Vector3(),'X',data,false,true);
  expect(p.x).toBeCloseTo(.525);
});
it('uzak komşu etkilemez, serbest hareket ve 5 cm ölçek',()=>{
  const p=new Vector3(.31,0,0),data={moving:box(0),others:[box(.525,3)]};
  alignMove(p,new Vector3(),'X',data,false,true);
  expect(p.x).toBe(.31);
  alignMove(p,new Vector3(),'X',data,true,true);
  expect(p.x).toBe(.3);
  const scale=new Vector3(1.12,1,1);
  snapScale(scale,new Vector3(.5,.32,.23),false);
  expect(scale.toArray()).toEqual([1.1,1,1]);
});
