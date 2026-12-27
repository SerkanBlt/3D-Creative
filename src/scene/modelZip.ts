import {unzipSync} from 'three/examples/jsm/libs/fflate.module.js';
import {maxGltfBytes} from './modelFiles';

export const isZip=(file:File)=>/\.zip$/i.test(file.name);
const maxUnpacked=512*1024*1024;
const baseName=(path:string)=>path.slice(path.lastIndexOf('/')+1);

// Files keep their folders, so a glTF finds its textures the same way as in a selected folder.
function unpacked(path:string,data:Uint8Array):File{
  const file=new File([data as Uint8Array<ArrayBuffer>],baseName(path));
  Object.defineProperty(file,'webkitRelativePath',{value:'zip/'+path});
  return file;
}

// Sites often pack the same models in several formats. Offer only the best one.
function modelsIn(paths:string[]):string[]{
  for(const type of ['.glb','.gltf','.obj','.stl']){
    const found=paths.filter(path=>path.toLowerCase().endsWith(type));
    if(found.length)return found.sort((a,b)=>a.localeCompare(b,'en',{numeric:true}));
  }
  return [];
}

export interface ModelZip{models:string[];open:(path:string)=>{main:File;files:File[]}}

// Only the chosen model and the files it names are unpacked.
export async function readZip(file:File):Promise<ModelZip>{
  if(file.size>maxGltfBytes)throw Error('ZIP dosyası en fazla '+maxGltfBytes/1024/1024+' MB olabilir.');
  const data=new Uint8Array(await file.arrayBuffer()),sizes=new Map<string,number>();
  try{
    unzipSync(data,{filter:({name,originalSize})=>{
      if(!name.endsWith('/')&&!/(^|\/)(__MACOSX\/|\._)/.test(name))sizes.set(name,originalSize);
      return false;
    }});
  }catch{throw Error('ZIP dosyası okunamadı. Dosya bozuk olabilir.');}
  const models=modelsIn([...sizes.keys()]);
  if(!models.length)throw Error('ZIP içinde GLB, glTF, OBJ veya STL yok. Sitede GLB veya glTF biçimini seçin.');
  function unpack(paths:Set<string>):File[]{
    if([...paths].reduce((sum,path)=>sum+sizes.get(path)!,0)>maxUnpacked)
      throw Error('ZIP içindeki model en fazla '+maxUnpacked/1024/1024+' MB olabilir.');
    try{
      return Object.entries(unzipSync(data,{filter:({name})=>paths.has(name)})).map(([path,bytes])=>unpacked(path,bytes));
    }catch{throw Error('ZIP içindeki model açılamadı. Dosya bozuk veya şifreli olabilir.');}
  }
  return {models,open(path){
    const main=unpack(new Set([path]))[0];
    if(!/\.gltf$/i.test(path))return {main,files:[]};
    const names=new Set(gltfResources(unzipSync(data,{filter:({name})=>name===path})[path]));
    return {main,files:unpack(new Set([...sizes.keys()].filter(name=>names.has(baseName(name).toLowerCase()))))};
  }};
}

function gltfResources(bytes:Uint8Array):string[]{
  let json:{buffers?:{uri?:string}[];images?:{uri?:string}[]};
  // The importer reports a damaged file.
  try{json=JSON.parse(new TextDecoder().decode(bytes)) as typeof json;}catch{return [];}
  return [...json.buffers??[],...json.images??[]].flatMap(({uri})=>{
    if(typeof uri!=='string'||uri.startsWith('data:'))return [];
    const name=baseName(uri.replace(/[?#].*$/,'').replace(/\\/g,'/'));
    try{return [decodeURIComponent(name).toLowerCase()];}catch{return [name.toLowerCase()];}
  });
}
