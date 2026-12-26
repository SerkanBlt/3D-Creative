import type {LoadingManager,Material,Object3D,Texture} from 'three';
import {findResource,maxGltfBytes,MissingFiles} from './modelFiles';

interface GltfResource {uri?:string}
interface GltfTexture {source?:number;extensions?:Record<string,{source?:number}>}
interface GltfMaterial {
  pbrMetallicRoughness?:{baseColorTexture?:{index:number};metallicRoughnessTexture?:{index:number};metallicFactor?:number};
  normalTexture?:object;occlusionTexture?:object;emissiveTexture?:object;
  extensions?:Record<string,object>;
}

// Decoders are fetched only when a file uses the matching extension.
export async function loadGltf(file:File,files:File[],manager:LoadingManager):Promise<Object3D>{
  const data=await file.arrayBuffer();
  const [{GLTFLoader},{DRACOLoader},{KTX2Loader},{MeshoptDecoder}]=await Promise.all([
    import('three/addons/loaders/GLTFLoader.js'),import('three/addons/loaders/DRACOLoader.js'),
    import('three/addons/loaders/KTX2Loader.js'),import('three/addons/libs/meshopt_decoder.module.js')]);
  const draco=new DRACOLoader(manager).setDecoderPath('./draco/');
  const ktx=new KTX2Loader(manager).setTranscoderPath('./basis/').setWorkerLimit(2);
  // Without GPU formats the transcoder returns RGBA, which can be stored in the project.
  Reflect.set(ktx,'workerConfig',{});
  const urls=new Map<File,string>();
  function link(resources:GltfResource[]){
    const missing=new Set<string>();
    for(const resource of resources){
      if(!resource.uri||/^data:/i.test(resource.uri))continue;
      const source=findResource(resource.uri,file,files);
      if(!source){missing.add(resource.uri);continue;}
      if(!urls.has(source))urls.set(source,URL.createObjectURL(source));
      resource.uri=urls.get(source);
    }
    if(missing.size)throw new MissingFiles([...missing]);
    if([...urls.keys()].reduce((sum,f)=>sum+f.size,file.size)>maxGltfBytes)throw Error('Model dosyaları toplam en fazla 256 MB olabilir.');
  }
  try{
    const loader=new GLTFLoader(manager).setDRACOLoader(draco).setKTX2Loader(ktx).setMeshoptDecoder(MeshoptDecoder);
    loader.register(parser=>({name:'project-import',async beforeRoot(){
      // Only the base colour and the average metalness and roughness are imported. Skip every other texture.
      for(const m of (parser.json.materials??[]) as GltfMaterial[]){
        delete m.normalTexture;delete m.occlusionTexture;delete m.emissiveTexture;
        const unlit=m.extensions?.KHR_materials_unlit;
        m.extensions=unlit&&{KHR_materials_unlit:unlit};
      }
      const {buffers=[],images=[],textures=[],materials=[]}=parser.json as {
        buffers?:GltfResource[];images?:GltfResource[];textures?:GltfTexture[];materials?:GltfMaterial[]};
      const used=new Set<GltfResource>(buffers);
      const imageOf=(index=-1):GltfResource|undefined=>{
        const texture=textures[index];
        // Follow the same preference as GLTFLoader when a texture lists alternatives.
        const extension=['KHR_texture_basisu','EXT_texture_webp','EXT_texture_avif'].map(key=>texture?.extensions?.[key]?.source).find(i=>i!==undefined);
        return images[extension??texture?.source??-1];
      };
      for(const {pbrMetallicRoughness:pbr} of materials){
        const image=imageOf(pbr?.baseColorTexture?.index);
        if(image)used.add(image);
        if(!pbr?.metallicRoughnessTexture)continue;
        const surface=imageOf(pbr.metallicRoughnessTexture.index);
        // A model still opens without this file. The factor alone would turn it into metal.
        if(!surface||surface.uri&&!/^data:/i.test(surface.uri)&&!findResource(surface.uri,file,files)){
          delete pbr.metallicRoughnessTexture;
          pbr.metallicFactor=0;
        }else used.add(surface);
      }
      link([...used]);
    }}));
    const gltf=await loader.parseAsync(data,'');
    // GLTFLoader only logs a failed texture and would otherwise return an untextured model.
    const materials=(gltf.parser.json.materials??[]) as GltfMaterial[];
    for(const [object,ref] of gltf.parser.associations as Map<object,{materials?:number}|undefined>){
      const index=ref?.materials;
      if(index!==undefined&&materials[index].pbrMetallicRoughness?.baseColorTexture&&!(object as Material&{map?:Texture}).map)
        throw Error('Model dokusu okunamadı.');
      const surface=object as Material&{metalnessMap?:Texture;metalness?:number};
      if(index!==undefined&&materials[index].pbrMetallicRoughness?.metallicRoughnessTexture&&!surface.metalnessMap)surface.metalness=0;
    }
    return gltf.scene;
  }finally{
    draco.dispose();ktx.dispose();
    urls.forEach(url=>URL.revokeObjectURL(url));
  }
}
