import {RepeatWrapping,SRGBColorSpace,type Texture,type WebGPURenderer} from 'three/webgpu';
import {KTX2Loader} from 'three/addons/loaders/KTX2Loader.js';

const tiles=new Map<string,Texture>();

export async function prepareTextures(renderer:WebGPURenderer){
  for(const tile of tiles.values())tile.dispose();
  tiles.clear();
  const loader=new KTX2Loader().setTranscoderPath('./basis/').setWorkerLimit(2);
  loader.detectSupport(renderer);
  const names=["brick","brushedConcrete","carpet","concrete","grain-brushed","grain-hide","grain-plaster","grain-timber","grain-weave","herringbone","hexTile","leather","loopPile","marble","plaster","rectangularTile","stone","stoneBlocks","strongVeins","tile","widePlank","wood"];
  try{
    await Promise.allSettled(names.map(async name=>{
      const map=await loader.loadAsync('./ktx/'+name+'.ktx2');
      map.wrapS=map.wrapT=RepeatWrapping;
      map.anisotropy=4;
      if(name.startsWith('grain-'))map.channel=2;
      else map.colorSpace=SRGBColorSpace;
      tiles.get(name)?.dispose();
      tiles.set(name,map);
    }));
  }finally{loader.dispose();}
}

export function compressedTile(name:string){
  const map=tiles.get(name)?.clone();
  if(map)map.needsUpdate=true;
  return map;
}
