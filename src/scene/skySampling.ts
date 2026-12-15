import {DataUtils,HalfFloatType,type Texture} from 'three/webgpu';

const lookup=new WeakMap<Texture,Float32Array>();
// Equal solid angle bins in azimuth and sin(elevation). Integrate every
// source texel so a sub-bin sun is never missed when constructing the CDF.
export function skyDistribution(map:Texture){
  const cached=lookup.get(map);
  if(cached)return cached;
  const {width,height,data}=map.image as {width:number;height:number;data:ArrayLike<number>};
  const bins=new Float64Array(256*128);
  const decode=map.type===HalfFloatType?DataUtils.fromHalfFloat:(v:number)=>v;
  for(let y=0;y<height;y++){
    const lat=((y+.5)/height-.5)*Math.PI*(map.flipY?-1:1);
    const row=Math.min(127,Math.floor((Math.sin(lat)+1)*64))*256;
    const area=Math.cos(lat);
    for(let x=0;x<width;x++){
      const i=4*(y*width+x);
      const lum=.2126*decode(data[i])+.7152*decode(data[i+1])+.0722*decode(data[i+2]);
      if(Number.isFinite(lum))bins[row+Math.floor((x+.5)*256/width)]+=Math.max(0,lum)*area;
    }
  }
  const total=bins.reduce((a,b)=>a+b,0);
  const cdf=new Float32Array(bins.length);
  let sum=0;
  for(let i=0;i<bins.length;i++){
    sum+=total>0?.98*bins[i]/total+.02/bins.length:1/bins.length;
    cdf[i]=sum;
  }
  cdf[cdf.length-1]=1;
  lookup.set(map,cdf);
  return cdf;
}
