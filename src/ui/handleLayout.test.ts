import {expect,it} from 'vitest';
import {handleLayout} from './handleLayout';

it.each([[860,677,248,610],[1100,760,550,380],[360,560,0,0],[360,560,360,560]])(
  'küçük ve kenardaki öğelerde yedi tutamacı ayırır (%i × %i, %i, %i)',
  (width,height,x,y)=>{
    const place=handleLayout(width,height,{x,y});
    const points=Array.from({length:7},()=>place(x,y));
    for(const [i,p] of points.entries()){
      expect(p.x).toBeGreaterThanOrEqual(32);
      expect(p.x).toBeLessThanOrEqual(width-32);
      expect(p.y).toBeGreaterThanOrEqual(96);
      expect(p.y).toBeLessThanOrEqual(height-66);
      for(const q of points.slice(0,i)){
        expect(Math.abs(q.x-p.x)>=60 || Math.abs(q.y-p.y)>=55).toBe(true);
      }
    }
  });
