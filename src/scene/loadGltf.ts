import type {LoadingManager,Material,Object3D,Texture} from 'three';

interface GltfMaterial {
  pbrMetallicRoughness?:{baseColorTexture?:object;metallicRoughnessTexture?:object};
  normalTexture?:object;occlusionTexture?:object;emissiveTexture?:object;
  extensions?:Record<string,object>;
}

// Decoders are fetched only when a file uses the matching extension.
export async function loadGltf(data:ArrayBuffer,manager:LoadingManager):Promise<Object3D>{
  const [{GLTFLoader},{DRACOLoader},{KTX2Loader},{MeshoptDecoder}]=await Promise.all([
    import('three/addons/loaders/GLTFLoader.js'),import('three/addons/loaders/DRACOLoader.js'),
    import('three/addons/loaders/KTX2Loader.js'),import('three/addons/libs/meshopt_decoder.module.js')]);
  const draco=new DRACOLoader(manager).setDecoderPath('./draco/');
  const ktx=new KTX2Loader(manager).setTranscoderPath('./basis/').setWorkerLimit(2);
  // Without GPU formats the transcoder returns RGBA, which can be stored in the project.
  Reflect.set(ktx,'workerConfig',{});
  try{
    const loader=new GLTFLoader(manager).setDRACOLoader(draco).setKTX2Loader(ktx).setMeshoptDecoder(MeshoptDecoder);
    loader.register(parser=>({name:'base-colour-only',async beforeRoot(){
      // Only the base colour is imported. Skip decoding every other texture.
      for(const m of (parser.json.materials??[]) as GltfMaterial[]){
        delete m.normalTexture;delete m.occlusionTexture;delete m.emissiveTexture;
        delete m.pbrMetallicRoughness?.metallicRoughnessTexture;
        const unlit=m.extensions?.KHR_materials_unlit;
        m.extensions=unlit&&{KHR_materials_unlit:unlit};
      }
    }}));
    const gltf=await loader.parseAsync(data,'');
    // GLTFLoader only logs a failed texture and would otherwise return an untextured model.
    const materials=(gltf.parser.json.materials??[]) as GltfMaterial[];
    for(const [object,ref] of gltf.parser.associations as Map<object,{materials?:number}|undefined>){
      const index=ref?.materials;
      if(index!==undefined&&materials[index].pbrMetallicRoughness?.baseColorTexture&&!(object as Material&{map?:Texture}).map)
        throw Error('Model dokusu okunamadı.');
    }
    return gltf.scene;
  }finally{draco.dispose();ktx.dispose();}
}
