import {DataArrayTexture,Float32BufferAttribute,LinearFilter,LinearMipmapLinearFilter,RepeatWrapping,
  SRGBColorSpace,Vector3,type Mesh,type MeshStandardNodeMaterial,type BufferGeometry} from 'three/webgpu';
import {vec4,attribute,materialColor,materialMetalness,materialRoughness,texture} from 'three/tsl';
import {facePatterns,type FacePattern,type FaceCovering} from '../project/faceCoverings';
import {normal,type Topology} from './polyEdit';
import {surfaceTexture} from './surfaces';

const patterns=Object.keys(facePatterns) as FacePattern[];
const roughness:Record<FacePattern,number>={smooth:.7,wood:.55,widePlank:.55,herringbone:.55,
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

export function applyFaceCoverings(mesh:Mesh<BufferGeometry,MeshStandardNodeMaterial>,t:Topology,settings:Record<number,FaceCovering>){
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
      const f=t.faces[id],n=normal(f);
      const up=Math.abs(n.y)>.999?new Vector3(0,0,-Math.sign(n.y)):new Vector3(0,1,0);
      const right=up.cross(n).normalize(),vertical=n.clone().cross(right);
      const center=f.reduce((sum,v)=>sum.add(v.p),new Vector3()).divideScalar(f.length);
      center.addScaledVector(right,c.x/100).addScaledVector(vertical,c.y/100);
      const angle=c.angle*Math.PI/180;
      frame={center,u:right.applyAxisAngle(n,angle).multiplyScalar(100/c.width),
        v:vertical.applyAxisAngle(n,angle).multiplyScalar(100/c.height),layer:patterns.indexOf(c.pattern)+1};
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
  const tile=texture(tiles(),coords.xy).depth(coords.z.round().sub(1).max(0));
  mesh.material.colorNode=enabled.select(vec4(tile),vec4(materialColor));
  mesh.material.roughnessNode=enabled.select(params.x,materialRoughness);
  mesh.material.metalnessNode=enabled.select(params.y,materialMetalness);
}
