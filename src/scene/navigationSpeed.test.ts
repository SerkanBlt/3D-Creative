import {expect,it} from 'vitest';
import {movementSpeed,navigationBoost} from './FlightControls';

it('yakın planda aynı odak mesafesinde bile görünen yüzeye göre yavaşlar',()=>{
  expect(movementSpeed(1,5)).toBeCloseTo(.8);
  expect(movementSpeed(.2,5)).toBeCloseTo(.16);
  expect(movementSpeed(.05,5)).toBeCloseTo(.04);
  expect(movementSpeed(Infinity,1)).toBeCloseTo(.8);
  expect(movementSpeed(Infinity,10)).toBeCloseTo(4.5);
});

it('uçuşta duvara yaklaşırken yavaşlar ve uzaklaşmak için hareket payı bırakır',()=>{
  expect(movementSpeed(0)).toBeGreaterThan(0);
  expect(movementSpeed(.2)).toBeLessThan(movementSpeed(1));
  expect(movementSpeed(Infinity)*navigationBoost(true)).toBeCloseTo(5);
});
