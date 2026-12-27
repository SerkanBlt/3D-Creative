import type {LibraryRef} from './sources';

// Poly Haven serves each model as a glTF file with separate geometry and textures.
// They are packed into one GLB, so the cache and the importer treat every source alike.
const files='https://dl.polyhaven.org/file/ph-assets/Models/';
export const gltfUrl=({id}:Pick<LibraryRef,'id'>)=>`${files}gltf/1k/${encodeURIComponent(id)}/${encodeURIComponent(id)}_1k.gltf`;

type TextureRef={index:number};
interface Material{
  name?:string;alphaMode?:string;alphaCutoff?:number;
  pbrMetallicRoughness?:{baseColorTexture?:TextureRef;metallicRoughnessTexture?:TextureRef;baseColorFactor?:number[];metallicFactor?:number};
  normalTexture?:object;occlusionTexture?:object;emissiveTexture?:object;
  extensions?:{KHR_materials_transmission?:{transmissionFactor?:number;transmissionTexture?:object}}&Record<string,object|undefined>;
}
interface Resource{uri?:string;bufferView?:number;mimeType?:string}
interface Gltf{
  asset:{version:string};materials?:Material[];textures?:{source:number}[];images?:Resource[];
  buffers:(Resource&{byteLength:number})[];bufferViews:{buffer:number;byteOffset?:number;byteLength:number}[];
}
export type Download=(url:string)=>Promise<Blob>;
export type AddAlpha=(color:Blob,alpha:Blob)=>Promise<Blob>;

function readGltf(text:string):Gltf{
  let gltf:Partial<Gltf>|undefined;
  try{gltf=JSON.parse(text);}catch{/* A proxy or login page can answer with something else. */}
  if(gltf?.asset?.version!=='2.0'||!Array.isArray(gltf.buffers)||!Array.isArray(gltf.bufferViews))throw Error('Sunucudan geçerli bir model gelmedi.');
  return gltf as Gltf;
}
const align=(n:number)=>Math.ceil(n/4)*4;

// The files name their glass and leaf materials, but leave the transparency itself in a separate image.
function isGlass({name='',alphaMode,extensions}:Material){
  const transmission=extensions?.KHR_materials_transmission;
  return alphaMode==='BLEND'&&/glass|flap|film/i.test(name)||
    !!transmission&&!transmission.transmissionTexture&&alphaMode!=='OPAQUE'&&alphaMode!=='MASK';
}

export async function packPolyHaven(ref:LibraryRef,download:Download,addAlpha:AddAlpha):Promise<Blob>{
  const gltf=readGltf(await (await download(gltfUrl(ref))).text());
  const id=encodeURIComponent(ref.id),{materials=[],textures=[],images=[]}=gltf;
  const address=(uri='')=>{
    const name=uri.split('/').pop()!;
    if(!/^[\w.%-]+$/.test(name))throw Error('Sunucudan geçerli bir model gelmedi.');
    return files+(name.endsWith('.bin')?'gltf':name.slice(name.lastIndexOf('.')+1))+`/1k/${id}/${name}`;
  };
  // Copies of an image with leaf shapes. The same image can also colour solid parts.
  const shapes=new Map<number,number>(),needed=new Set<number>(),wanted=new Map<number,string>();
  for(const m of materials){
    delete m.normalTexture;delete m.occlusionTexture;delete m.emissiveTexture;
    const pbr=m.pbrMetallicRoughness??={};
    const base=pbr.baseColorTexture&&textures[pbr.baseColorTexture.index]?.source;
    if(isGlass(m)){
      const color=pbr.baseColorFactor??[1,1,1,1];
      m.alphaMode='BLEND';
      pbr.baseColorFactor=[color[0],color[1],color[2],color[3]<.9?color[3]:.25];
    }else if(base!==undefined&&(m.alphaMode==='MASK'||m.alphaMode==='BLEND')){
      let copy=shapes.get(base);
      if(copy===undefined){
        wanted.set(copy=images.length,images[base].uri!);
        images.push({...images[base]});
        shapes.set(base,copy);
      }
      // A texture entry can also hold a sampler, so keep it.
      pbr.baseColorTexture={...pbr.baseColorTexture!,index:textures.push({...textures[pbr.baseColorTexture!.index],source:copy})-1};
      m.alphaMode='MASK';m.alphaCutoff=.5;
    }
    if(pbr.baseColorTexture)needed.add(textures[pbr.baseColorTexture.index].source);
    if(pbr.metallicRoughnessTexture){
      const surface=textures[pbr.metallicRoughnessTexture.index].source;
      needed.add(surface);
      // A grey roughness image would also be read as metal.
      if(/_rough(ness)?_/.test(images[surface].uri??''))pbr.metallicFactor=0;
    }
  }
  const shape=async(uri:string)=>{
    const color=address(uri),name=color.replace(/_diff(?=_1k\.)/,'_#');
    const picture=await download(color);
    if(name===color)return /_opacity_/.test(color)?addAlpha(picture,picture):picture;
    for(const kind of ['alpha','opacity','mask']){
      try{return await addAlpha(picture,await download(name.replace('#',kind)));}
      catch(cause){if(!(cause instanceof Error&&cause.cause===404))throw cause;}
    }
    return picture;
  };
  const list=[...needed];
  const [buffers,pictures]=await Promise.all([
    Promise.all(gltf.buffers.map(b=>download(address(b.uri)))),
    Promise.all(list.map(i=>wanted.has(i)?shape(wanted.get(i)!):download(address(images[i].uri))))]);

  const chunks:BlobPart[]=[];
  let size=0;
  const append=(blob:Blob)=>{
    const start=size;
    chunks.push(blob,new Uint8Array(align(blob.size)-blob.size));
    size+=align(blob.size);
    return start;
  };
  const starts=buffers.map((blob,i)=>{
    if(blob.size<gltf.buffers[i].byteLength)throw Error('Sunucudan geçerli bir model gelmedi.');
    return append(blob);
  });
  for(const view of gltf.bufferViews){
    view.byteOffset=(view.byteOffset??0)+starts[view.buffer];
    view.buffer=0;
  }
  for(const image of images)delete image.uri;
  for(const [i,blob] of pictures.entries()){
    const type=new Uint8Array(await blob.slice(0,2).arrayBuffer());
    const mimeType=type[0]===0xff&&type[1]===0xd8?'image/jpeg':type[0]===0x89&&type[1]===0x50?'image/png':undefined;
    if(!mimeType)throw Error('Model dokusu okunamadı.');
    images[list[i]].mimeType=mimeType;
    images[list[i]].bufferView=gltf.bufferViews.push({buffer:0,byteOffset:append(blob),byteLength:blob.size})-1;
  }
  gltf.buffers=[{byteLength:size}];
  const json=new TextEncoder().encode(JSON.stringify(gltf)),padding=new Uint8Array(align(json.length)-json.length).fill(32);
  const header=new Uint32Array([0x46546c67,2,28+json.length+padding.length+size,json.length+padding.length,0x4e4f534a]);
  return new Blob([header,json,padding,new Uint32Array([size,0x004e4942]),...chunks],{type:'model/gltf-binary'});
}

// Fully transparent pixels lose their colour in a canvas and would leave a dark edge around leaves.
// A quarter of the opacity keeps the colour and stays below the cutoff.
export const addAlpha:AddAlpha=async(color,alpha)=>{
  const [picture,shape]=await Promise.all([createImageBitmap(color),createImageBitmap(alpha)]);
  const canvas=document.createElement('canvas'),{width:w,height:h}=picture;
  canvas.width=w;canvas.height=h;
  try{
    const ctx=canvas.getContext('2d',{willReadFrequently:true})!;
    ctx.drawImage(shape,0,0,w,h);
    const {data}=ctx.getImageData(0,0,w,h);
    ctx.drawImage(picture,0,0,w,h);
    const pixels=ctx.getImageData(0,0,w,h);
    for(let i=0;i<data.length;i+=4)pixels.data[i+3]=Math.max(64,data[i]);
    ctx.putImageData(pixels,0,0);
    const blob=await new Promise<Blob|null>(done=>canvas.toBlob(done,'image/png'));
    if(!blob)throw Error('Model dokusu sıkıştırılamadı.');
    return blob;
  }finally{picture.close();shape.close();canvas.width=canvas.height=0;}
};
