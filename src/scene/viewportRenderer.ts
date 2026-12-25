import {prepareTextures} from './textures';
import { WebGPURenderer,UnsignedByteType } from 'three/webgpu';
let renderer:WebGPURenderer;
export async function initViewport(){
  const native=typeof GPU!=='undefined' && navigator.gpu instanceof GPU;
  renderer=new WebGPURenderer({outputType:UnsignedByteType,antialias:true,forceWebGL:!native});
  try{await renderer.init();}catch(error){
    if(!native)throw error;
    renderer.dispose();
    renderer=new WebGPURenderer({outputType:UnsignedByteType,antialias:true,forceWebGL:true});
    await renderer.init();
  }
  await prepareTextures(renderer);
}
export function viewportRenderer(){return renderer;}

export async function restoreViewport(canvas?:HTMLCanvasElement){
  const replacement=new WebGPURenderer({canvas,antialias:true,forceWebGL:true,outputType:UnsignedByteType});
  await replacement.init();
  await prepareTextures(replacement);
  renderer=replacement;
  return renderer;
}
