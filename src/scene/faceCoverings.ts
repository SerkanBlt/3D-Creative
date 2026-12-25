import {DataArrayTexture,Float32BufferAttribute,LinearFilter,LinearMipmapLinearFilter,RepeatWrapping,
  SRGBColorSpace,Vector3,type Mesh,type MeshStandardNodeMaterial,type BufferGeometry} from 'three/webgpu';
import {mix,vec4,attribute,materialColor,materialMetalness,materialRoughness,texture} from 'three/tsl';
import {pixels,type FaceImage,facePatterns,type FacePattern,type FaceCovering} from '../project/faceCoverings';
import {normal,type Topology} from './polyEdit';
import {surfaceTexture} from './surfaces';

const patterns=Object.keys(facePatterns) as (keyof typeof facePatterns)[];
const roughness:Record<FacePattern,number>={image:.65,smooth:.7,wood:.55,widePlank:.55,herringbone:.55,
  fabric:.9,leather:.44,metal:.34,marble:.2,stone:.75,tile:.32,brick:.92,concrete:.83,plaster:.92};
let atlas:DataArrayTexture|undefined;

// One shared repeating array keeps filtering within each pattern and avoids a draw per face.
function tiles(){
  if(atlas)return atlas;
  const maps=patterns.map(id=>surfaceTexture(id==='fabric'?'carpet':id));
  const {width,height}=maps[0].image;
  const stride=width*height*4,data=new Uint8Array(stride*maps.length);
  maps.forEach((map,i)=>{data.set(map.image.data!,i*stride);map.dispose();});
  atlas=new DataArrayTexture(data,width,height,maps.length);
  atlas.colorSpace=SRGBColorSpace;
  atlas.wrapS=atlas.wrapT=RepeatWrapping;
  atlas.magFilter=LinearFilter;atlas.minFilter=LinearMipmapLinearFilter;
  atlas.generateMipmaps=true;atlas.needsUpdate=true;
  return atlas;
}

function imageTiles(images:FaceImage[]){
  const w=Math.max(...images.map(i=>i.w)),h=Math.max(...images.map(i=>i.h));
  const data=new Uint8Array(w*h*4*images.length);
  images.forEach((image,i)=>{
    const source=pixels(image);
    if(image.w===w&&image.h===h){data.set(source,i*w*h*4);return;}
    const src=new Uint32Array(source.buffer),dest=new Uint32Array(data.buffer,i*w*h*4,w*h);
    for(let y=0;y<h;y++)for(let x=0;x<w;x++)
      dest[y*w+x]=src[Math.floor(y*image.h/h)*image.w+Math.floor(x*image.w/w)];
  });
  const map=new DataArrayTexture(data,w,h,images.length);
  map.colorSpace=SRGBColorSpace;
  map.wrapS=map.wrapT=RepeatWrapping;
  map.magFilter=LinearFilter;map.minFilter=LinearMipmapLinearFilter;
  map.generateMipmaps=true;map.needsUpdate=true;
  return map;
}

export function faceFrame(f:Topology['faces'][number]){
  const n=normal(f);
  const up=Math.abs(n.y)>.999?new Vector3(0,0,-Math.sign(n.y)):new Vector3(0,1,0);
  const right=up.cross(n).normalize(),vertical=n.clone().cross(right);
  const center=f.reduce((sum,v)=>sum.add(v.p),new Vector3()).divideScalar(f.length);
  return {n,right,vertical,center};
}

export function applyFaceCoverings(mesh:Mesh<BufferGeometry,MeshStandardNodeMaterial>,t:Topology,settings:Record<number,FaceCovering>,images:FaceImage[]=[]){
  const used=[...new Set(Object.values(settings).flatMap(c=>c.pattern==='image'?[c.image!]:[]))];
  const g=mesh.geometry,p=g.attributes.position;
  const uv=new Float32BufferAttribute(p.count*3,3),finish=new Float32BufferAttribute(p.count*2,2);
  // Planar projection also works on imported faces without UVs. The base UVs stay intact.
  const frames=new Map<number,{u:Vector3;v:Vector3;center:Vector3;layer:number}>();
  const point=new Vector3();
  for(let i=0;i<p.count;i+=3){
    const id=t.lookup[i/3],c=settings[id];
    if(!c)continue;
    let frame=frames.get(id);
    if(!frame){
      const {n,right,vertical,center}=faceFrame(t.faces[id]);
      center.addScaledVector(right,c.x/100).addScaledVector(vertical,c.y/100);
      const angle=c.angle*Math.PI/180;
      frame={center,u:right.applyAxisAngle(n,angle).multiplyScalar(100/c.width),
        v:vertical.applyAxisAngle(n,angle).multiplyScalar(100/c.height),layer:c.pattern==='image'?patterns.length+1+used.indexOf(c.image!):patterns.indexOf(c.pattern)+1};
      frames.set(id,frame);
    }
    for(let j=i;j<i+3;j++){
      point.fromBufferAttribute(p,j).multiply(mesh.scale).sub(frame.center);
      uv.setXYZ(j,point.dot(frame.u)+.5,point.dot(frame.v)+.5,frame.layer);
      finish.setXY(j,roughness[c.pattern],c.pattern==='metal'?.43:0);
    }
  }
  g.setAttribute('faceUV',uv);g.setAttribute('faceFinish',finish);
  const coords=attribute<'vec3'>('faceUV','vec3'),params=attribute<'vec2'>('faceFinish','vec2');
  const enabled=coords.z.greaterThan(.5);
  const tile=texture(tiles(),coords.xy).depth(coords.z.round().sub(1).clamp(0,patterns.length-1));
  const base=enabled.select(vec4(tile),vec4(materialColor));
  if(used.length){
    const map=imageTiles(used.map(id=>images[id]));
    g.addEventListener('dispose',()=>map.dispose());
    const photo=texture(map,coords.xy).depth(coords.z.round().sub(patterns.length+1).max(0));
    mesh.material.colorNode=coords.z.greaterThan(patterns.length+.5).select(
      vec4(mix(vec4(materialColor).rgb,photo.rgb,photo.a),1),base);
  }else mesh.material.colorNode=base;
  mesh.material.roughnessNode=enabled.select(params.x,materialRoughness);
  mesh.material.metalnessNode=enabled.select(params.y,materialMetalness);
}
