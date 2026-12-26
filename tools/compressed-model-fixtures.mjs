// Regenerates tests/fixtures/{draco,meshopt}.glb: a 2 × 0.5 × 1 m wave using a KTX2 brick texture.
import {readFile,writeFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import {MeshoptEncoder} from 'meshoptimizer';

const n=16,position=[],normal=[],uv=[],index=[];
for(let j=0;j<=n;j++)for(let i=0;i<=n;i++){
  const u=i/n,v=j/n,slope=-Math.PI/4*Math.cos(u*2*Math.PI)*2/2,length=Math.hypot(slope,1);
  position.push(u*2-1,Math.sin(u*2*Math.PI)*.25,v-.5);normal.push(slope/length,1/length,0);uv.push(u,v);
  if(i<n&&j<n){const a=j*(n+1)+i,b=a+n+1;index.push(a,b,a+1,b,b+1,a+1);}
}
const count=position.length/3,indices=new Uint16Array(index);
const texture=await readFile('public/ktx/brick.ktx2');

async function save(name,meshAttributes,primitive,accessors,views,used,node={}){
  const chunks=[],bufferViews=[];
  let length=0;
  for(const {data,...view} of [...views,{data:texture}]){
    const extension=view.meshopt,target={buffer:0,byteOffset:length,byteLength:data.byteLength};
    bufferViews.push(extension?{buffer:1,byteOffset:0,byteLength:extension.count*extension.byteStride,
      ...(extension.mode==='ATTRIBUTES'&&{byteStride:extension.byteStride}),extensions:{EXT_meshopt_compression:{...target,...extension}}}:target);
    const pad=Buffer.alloc((8-data.byteLength%8)%8);
    chunks.push(Buffer.from(data.buffer,data.byteOffset,data.byteLength),pad);length+=data.byteLength+pad.length;
  }
  const extensions=['KHR_texture_basisu',...used];
  const fallback=bufferViews.reduce((sum,v)=>{if(v.buffer!==1)return sum;v.byteOffset=sum;return sum+Math.ceil(v.byteLength/8)*8;},0);
  const json=Buffer.from(JSON.stringify({asset:{version:'2.0',generator:'compressed-model-fixtures.mjs'},extensionsUsed:extensions,extensionsRequired:extensions,
    scene:0,scenes:[{nodes:[0]}],nodes:[{mesh:0,name:'Dalga',...node}],
    meshes:[{primitives:[{attributes:meshAttributes,indices:3,material:0,...primitive}]}],
    materials:[{doubleSided:true,pbrMetallicRoughness:{baseColorTexture:{index:0},metallicFactor:0}}],
    textures:[{extensions:{KHR_texture_basisu:{source:0}}}],images:[{bufferView:views.length,mimeType:'image/ktx2'}],
    accessors,bufferViews,buffers:[{byteLength:length},...(fallback?[{byteLength:fallback,extensions:{EXT_meshopt_compression:{fallback:true}}}]:[])]}));
  const text=Buffer.concat([json,Buffer.alloc((4-json.length%4)%4,' ')]),head=Buffer.alloc(20),tail=Buffer.alloc(8);
  head.write('glTF');head.writeUInt32LE(2,4);head.writeUInt32LE(28+text.length+length,8);head.writeUInt32LE(text.length,12);head.write('JSON',16);
  tail.writeUInt32LE(length);tail.write('BIN',4);
  await writeFile('tests/fixtures/'+name+'.glb',Buffer.concat([head,text,tail,...chunks]));
}
const attributes={POSITION:0,NORMAL:1,TEXCOORD_0:2};
const accessor=(type,componentType,extra)=>({type,componentType,count,...extra});

// The bundled encoder is an Emscripten script that expects CommonJS globals.
const encoderPath='node_modules/three/examples/jsm/libs/draco/gltf/draco_encoder.js';
const encoderModule={exports:{}};
new Function('module','exports','require','__dirname','__filename',await readFile(encoderPath,'utf8')+';module.exports=DracoEncoderModule;')(
  encoderModule,encoderModule.exports,createRequire(import.meta.url),'.',encoderPath);
const draco=await new Promise(done=>{const m=encoderModule.exports({onModuleLoaded:x=>done({x})});m?.then?.(x=>done({x}));});
const d=draco.x,builder=new d.MeshBuilder(),mesh=new d.Mesh(),encoder=new d.Encoder();
builder.AddFacesToMesh(mesh,index.length/3,new Uint32Array(index));
const ids=[[d.POSITION,3,position],[d.NORMAL,3,normal],[d.TEX_COORD,2,uv]].map(([type,size,data])=>
  builder.AddFloatAttributeToMesh(mesh,type,count,size,new Float32Array(data)));
encoder.SetAttributeQuantization(d.POSITION,14);
const out=new d.DracoInt8Array(),size=encoder.EncodeMeshToDracoBuffer(mesh,out);
if(!size)throw Error('Draco encoding failed');
await save('draco',attributes,{extensions:{KHR_draco_mesh_compression:{bufferView:0,attributes:{POSITION:ids[0],NORMAL:ids[1],TEXCOORD_0:ids[2]}}}},
  [accessor('VEC3',5126,{min:[-1,-.25,-.5],max:[1,.25,.5]}),accessor('VEC3',5126),accessor('VEC2',5126),{type:'SCALAR',componentType:5123,count:index.length}],
  [{data:Int8Array.from({length:size},(_,i)=>out.GetValue(i))}],['KHR_draco_mesh_compression']);

await MeshoptEncoder.ready;
const quantized=new Int16Array(count*4),normals=new Int8Array(count*4),coords=new Uint16Array(count*2);
for(let i=0;i<count;i++){
  for(let k=0;k<3;k++){quantized[i*4+k]=Math.round(position[i*3+k]*32767);normals[i*4+k]=Math.round(normal[i*3+k]*127);}
  for(let k=0;k<2;k++)coords[i*2+k]=Math.round(uv[i*2+k]*65535);
}
const view=(data,items,byteStride,mode)=>({data:MeshoptEncoder.encodeGltfBuffer(new Uint8Array(data.buffer),items,byteStride,mode),meshopt:{count:items,byteStride,mode}});
await save('meshopt',attributes,{},
  [accessor('VEC3',5122,{bufferView:0,normalized:true,min:[-32767,-8192,-16384],max:[32767,8192,16384]}),accessor('VEC3',5120,{bufferView:1,normalized:true}),
    accessor('VEC2',5123,{bufferView:2,normalized:true}),{bufferView:3,type:'SCALAR',componentType:5123,count:index.length}],
  [view(quantized,count,8,'ATTRIBUTES'),view(normals,count,4,'ATTRIBUTES'),view(coords,count,4,'ATTRIBUTES'),view(indices,index.length,2,'TRIANGLES')],
  ['KHR_mesh_quantization','EXT_meshopt_compression'],{translation:[3,1,-2]});
