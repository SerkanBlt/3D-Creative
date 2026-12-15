import {expect,it} from 'vitest';
import {DataTexture,FloatType} from 'three/webgpu';
import {skyDistribution} from './skySampling';

it('HDRI ışık dağılımı parlak yönü seçer ve ters çevirme ayarını izler',()=>{
  const data=new Float32Array(16);
  data[4]=64;
  for(const flip of [true,false]){
    const env=new DataTexture(data,2,2,undefined,FloatType);
    env.flipY=flip;
    const cdf=skyDistribution(env);
    const peak=cdf.findIndex(v=>v>.5);
    expect(peak%256).toBe(192);
    expect(peak>=128*128).toBe(flip);
    expect(cdf[peak]-cdf[peak-1]).toBeGreaterThan(.97);
    expect(cdf.at(-1)).toBe(1);
    expect(skyDistribution(env)).toBe(cdf);
  }
});

it('karanlık HDRI için sonlu ve eşit açısal dağılım üretir',()=>{
  const cdf=skyDistribution(new DataTexture(new Float32Array(4),1,1,undefined,FloatType));
  expect(cdf[16383]).toBe(.5);
  expect(cdf.at(-1)).toBe(1);
});
