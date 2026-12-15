import {transportScene} from './transport';
import {Matrix4,type Camera,type Scene} from 'three/webgpu';

// Retain just the last completed diffuse solution. Specular light is
// view-dependent and must never be carried across camera changes.
export class LightHistory {
  private acceleration?:{key:string;data:ReturnType<typeof transportScene>};
  geometry(key:string,scene:Scene){
    if(this.acceleration?.key!==key)this.acceleration={key,data:transportScene(scene)};
    return this.acceleration.data;
  }
  previous?:{key:string;view:Matrix4;projection:Matrix4;light:GPUTexture;guide:GPUTexture};
  key(scene:Scene,w:number,h:number,sky:number,bounces:number){
    const parts=[w,h,sky,bounces];
    for(const mesh of scene.children){
      parts.push(...mesh.matrixWorld.elements);
      if('material' in mesh)parts.push(mesh.userData.surfaceId??(mesh.material as {id:number}).id);
    }
    return parts.join(',');
  }
  retain(device:GPUDevice,key:string,camera:Camera,light:GPUTexture,guide:GPUTexture){
    const size={width:light.width,height:light.height};
    const encoder=device.createCommandEncoder();
    const copy=(texture:GPUTexture)=>{
      const dst=device.createTexture({size,format:texture.format,usage:GPUTextureUsage.COPY_DST|GPUTextureUsage.TEXTURE_BINDING});
      encoder.copyTextureToTexture({texture},{texture:dst},size);
      return dst;
    };
    const next={key,view:camera.matrixWorldInverse.clone(),projection:camera.projectionMatrix.clone(),light:copy(light),guide:copy(guide)};
    device.queue.submit([encoder.finish()]);
    this.releaseTextures();
    this.previous=next;
  }
  dispose(){this.releaseTextures();this.acceleration=undefined;}
  private releaseTextures(){
    this.previous?.guide.destroy();
    this.previous?.light.destroy();
    this.previous=undefined;
  }
}
