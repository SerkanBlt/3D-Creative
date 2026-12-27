import {compressedTile} from './textures';
import { positionWorld,cameraPosition,vec3,mix } from 'three/tsl';
import {
  Color, DataTexture, Float32BufferAttribute, LinearFilter, LinearMipmapLinearFilter,
  Mesh, MeshBasicNodeMaterial, MeshPhysicalNodeMaterial, MeshStandardNodeMaterial, PMREMGenerator, Raycaster, RepeatWrapping, Scene,
  Vector3, type Group, type WebGPURenderer, type RenderTarget,
} from 'three/webgpu';

type Grain = 'timber'|'weave'|'brushed'|'plaster'|'hide';
type Finish = Grain|'screen'|'case'|'ceramic'|'polymer'|'lacquer'|'floor'|'existing'|'glass'|'window';
type Surface = Mesh<import('three').BufferGeometry,MeshStandardNodeMaterial>;

export function finishFor(mesh:Surface):Finish {
  const {covering,floor}=mesh.material.userData;
  const {model,selection,displayPanel}=mesh.userData;
  if(mesh.material.transparent)return selection?.kind==='windows'?'window':'glass';
  if(floor)return 'floor';
  if(covering){
    switch(covering){
      case 'wood':return 'timber';
      case 'fabric':return 'weave';
      case 'leather':return 'hide';
      case 'metal':return 'brushed';
      case 'lacquer':return 'lacquer';
      default:return 'existing';
    }
  }
  if(displayPanel)return 'screen';
  if(mesh.userData.displayCase)return 'case';
  switch(selection?.kind){
    case 'walls':return 'plaster';
    case 'doors':return 'timber';
    case 'windows':return 'lacquer';
  }
  switch(model){
    case 'cabinet':case 'table':case 'shelf':
      return mesh.userData.handle ? 'brushed':'timber';
    case 'chair':case 'sofa':case 'bed':return 'weave';
    case 'fridge':case 'oven':case 'washer':case 'dryer':case 'dishwasher':
    case 'microwave':case 'coffee':return 'brushed';
    case 'toilet':case 'tub':case 'basin':return 'ceramic';
    case 'monitor':case 'tv':case 'laptop':case 'tablet':return 'polymer';
    default:return 'existing';
  }
}

// Periodic value noise: all octaves join exactly at the tile boundary.
function noise(u:number,v:number,nx:number,ny:number){
  const x=u*nx,y=v*ny,i=Math.floor(x),j=Math.floor(y);
  const hash=(a:number,b:number)=>{
    let h=Math.imul((a+nx)%nx,374761393)^Math.imul((b+ny)%ny,668265263);
    h=Math.imul(h^(h>>>13),1274126177);
    return (h^(h>>>16))/2147483648;
  };
  const ease=(x:number)=>x*x*(3-2*x);
  const s=ease(x-i),t=ease(y-j);
  return (hash(i,j)*(1-s)+hash(i+1,j)*s)*(1-t)+(hash(i,j+1)*(1-s)+hash(i+1,j+1)*s)*t;
}

export function grainTexture(kind:Grain){
  const size=kind==='timber'?512:256;
  const bytes=new Uint8ClampedArray(size*size*4);
  let seed=343;
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    const u=x/size,v=y/size,k=(y*size+x)*4;
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    const speck=seed/2147483648-1;
    let value:number;
    switch(kind){
      case 'timber':{
        const bend=v+.026*noise(u,v,3,4)+.005*noise(u,v,6,15);
        const rings=Math.sin(2*Math.PI*42*bend+noise(u,v,5,30)*2);
        value=.86+.09*noise(u,bend,4,28)+.085*noise(u,bend,14,180)
          +.04*rings-.08*Math.pow((1+rings)*.5,8)+.025*speck;
        break;
      }
      case 'weave':{
        const warp=Math.cos(x*Math.PI/2),weft=Math.cos(y*Math.PI/2);
        value=.78+.095*(warp+weft)+.08*Math.sin((x+y)*Math.PI/4)+.09*speck;
        break;
      }
      case 'brushed':value=.89+.07*noise(u,v,5,128)+.035*speck;break;
      case 'hide':value=.85+.09*noise(u,v,52,52)+.055*speck;break;
      case 'plaster':value=.96+.022*noise(u,v,44,44)+.028*speck;break;
    }
    bytes[k]=bytes[k+1]=bytes[k+2]=value*255;
    bytes[k+3]=255;
  }
  const map=new DataTexture(new Uint8Array(bytes.buffer),size,size);
  map.wrapS=map.wrapT=RepeatWrapping;
  map.magFilter=LinearFilter;
  map.minFilter=LinearMipmapLinearFilter;
  map.generateMipmaps=true;
  map.channel=2;
  map.anisotropy=4;
  map.needsUpdate=true;
  return map;
}

// Use metres on a separate UV channel. Keep project UVs and the light atlas intact.
function detailUV(mesh:Surface,kind:Grain){
  const g=mesh.geometry,position=g.getAttribute('position'),normal=g.getAttribute('normal');
  const tile={timber:1.16,brushed:.38,weave:.22,hide:.23,plaster:.54}[kind];
  const uv=new Float32Array(position.count*2);
  g.computeBoundingBox();
  const dimensions=g.boundingBox!.getSize(new Vector3());
  const vertical=kind==='timber' && dimensions.y>Math.max(dimensions.x,dimensions.z);
  for(let i=0;i<position.count;i++){
    const nx=Math.abs(normal.getX(i)),ny=Math.abs(normal.getY(i)),nz=Math.abs(normal.getZ(i));
    const top=ny>=nx && ny>=nz;
    const x=position.getX(i)*mesh.scale.x,y=position.getY(i)*mesh.scale.y,z=position.getZ(i)*mesh.scale.z;
    const a=top || nz>=nx ? x:z,b=top?z:y;
    uv[i*2]=(vertical?b:a)/tile;
    uv[i*2+1]=(vertical?a:b)/tile;
  }
  g.setAttribute('uv2',new Float32BufferAttribute(uv,2));
}

interface Probe {point:Vector3; target:RenderTarget}

export class BakeSurfaces {
  private probes:Probe[]=[];
  private maps=new Map<Grain,import("three").Texture>();
  private bindings=new Map<Surface,MeshStandardNodeMaterial>();
  private finishes=new Map<string,MeshStandardNodeMaterial>();

  capture(plan:Group,renderer:WebGPURenderer){
    if(this.probes.length)return;
    plan.updateMatrixWorld(true);
    const scene=new Scene();
    scene.background=new Color(.58,.72,.95);
    const daylight=new MeshBasicNodeMaterial({color:new Color(2.8,3.4,4)});
    const anchors:Vector3[]=[];
    const ray=new Raycaster(undefined,undefined,.001,.7);
    const materials=new Map<MeshStandardNodeMaterial,MeshBasicNodeMaterial>();
    for(const mesh of plan.children){
      if(!(mesh instanceof Mesh) || !mesh.visible || !(mesh.material instanceof MeshStandardNodeMaterial))continue;
      const source=mesh.material;
      if(source.transparent && mesh.userData.selection?.kind!=='windows')continue;
      let mat=materials.get(source);
      if(!mat){
        mat=source.transparent?daylight:new MeshBasicNodeMaterial({color:source.color,map:source.map,vertexColors:source.vertexColors,alphaTest:source.alphaTest,
          lightMap:source.lightMap,lightMapIntensity:Math.PI});
        if(source.colorNode&&!source.transparent)mat.colorNode=source.colorNode;
        materials.set(source,mat);
      }
      const copy=new Mesh(mesh.geometry,mat);
      copy.matrixAutoUpdate=false;
      copy.matrix.copy(mesh.matrixWorld);
      scene.add(copy);
      if(mesh.userData.displayPanel || mesh.userData.model==='fridge' && mesh.userData.opening){
        // A screen can be placed facing a wall. Keep the probe in the room.
        const direction=new Vector3(0,0,1).transformDirection(mesh.matrixWorld);
        ray.set(mesh.position,direction);
        const blocked=ray.intersectObjects(plan.children,false).some(hit=>
          hit.object.userData.selection!==mesh.userData.selection);
        const point=mesh.position.clone().addScaledVector(direction,blocked ? -.15 : .12);
        if(mesh.userData.displayPanel)anchors.unshift(point);
        else anchors.push(point);
      }
    }
    if(!anchors.length && plan.children.length){
      const center=new Vector3();
      for(const m of plan.children)center.add(m.position);
      center.divideScalar(plan.children.length);
      center.y=1.4;
      anchors.push(center);
    }
    const generator=new PMREMGenerator(renderer);
    try{
      for(const point of anchors){
        if(this.probes.some(p=>p.point.distanceTo(point)<2.6))continue;
        const target=generator.fromScene(scene,0,.045,100,{size:128,position:point});
        this.probes.push({point,target});
        if(this.probes.length===4)break;
      }
    }finally{
      generator.dispose();
      for(const mat of new Set([...materials.values(),daylight]))mat.dispose();
    }
  }

  apply(mesh:Surface){
    const kind=finishFor(mesh);
    const original=mesh.material;
    const probe=this.probes.reduce<Probe|undefined>((p,q)=>!p ||
      q.point.distanceToSquared(mesh.position)<p.point.distanceToSquared(mesh.position)?q:p,undefined);
    const key=original.uuid+'-'+kind+'-'+(probe?.target.texture.id??0);
    const grain=kind==='timber'||kind==='brushed'||kind==='weave'||kind==='plaster'||kind==='hide'?kind:null;
    if(grain && !mesh.geometry.hasAttribute('uv2'))detailUV(mesh,grain);
    let m=this.finishes.get(key);
    if(!m){
      if(kind==='screen' || kind==='case' || kind==='weave' || kind==='lacquer' || kind==='ceramic'){
        const physical=new MeshPhysicalNodeMaterial({
          color:original.color,map:original.map,lightMap:original.lightMap,
          lightMapIntensity:original.lightMapIntensity,
        });
        if(kind==='weave'){
          physical.sheen= .62;
          physical.sheenColor.copy(original.color).multiplyScalar(.6);
          physical.sheenRoughness=.72;
        }else{
          physical.clearcoat=kind==='screen' ? .85 : .46;
          physical.clearcoatRoughness=kind==='screen' || kind==='case' ? .065 : .18;
        }
        m=physical;
      }else{
        // NodeMaterial.clone() omits the standard/physical PBR properties in r183.
        const properties={
          color:original.color,map:original.map,lightMap:original.lightMap,
          lightMapIntensity:original.lightMapIntensity,roughness:original.roughness,
          metalness:original.metalness,side:original.side,transparent:original.transparent,
          opacity:original.opacity,alphaTest:original.alphaTest,depthWrite:original.depthWrite,
        };
        m=original instanceof MeshPhysicalNodeMaterial
          ? new MeshPhysicalNodeMaterial({...properties,transmission:original.transmission,
            thickness:original.thickness,ior:original.ior,attenuationColor:original.attenuationColor,
            attenuationDistance:original.attenuationDistance})
          : new MeshStandardNodeMaterial(properties);
      }
      this.finishes.set(key,m);
      if(grain){
        let map=this.maps.get(grain);
        if(!map){map=compressedTile("grain-"+grain)??grainTexture(grain);this.maps.set(grain,map);}
        if(!m.map){
          m.map=map;
          m.color.multiplyScalar(grain==='weave'?1.19:1.06);
        }
        m.bumpMap=map;
        m.roughnessMap=map;
        m.bumpScale={timber:.00075,weave:.0006,brushed:.0001,plaster:.00065,hide:.0007}[grain];
      }
      switch(kind){
        case 'floor':
          m.bumpMap=m.map;
          m.bumpScale=original.userData.floor==='marble'?.00032:.0016;
          m.roughness=original.userData.floor==='wood' ? .43 : original.userData.floor==='marble'?.19:Math.max(.25,m.roughness-.1);
          break;
        case 'screen':m.roughness=.115;m.metalness=.24;break;
        case 'case':m.roughness=.17;m.metalness=.28;break;
        case 'brushed':m.metalness=.52;m.roughness=.38;break;
        case 'ceramic':m.roughness=.18;break;
        case 'lacquer':m.roughness=.23;break;
        case 'polymer':m.roughness=.28;break;
        case 'timber':m.roughness=.5;break;
        case 'weave':m.roughness=1;break;
        case 'hide':m.roughness=.48;break;
        case 'existing':if(m.map){m.bumpMap=m.map;m.bumpScale=.0012;}break;
      }
      if(kind==='window')m.emissive.copy(m.color).multiplyScalar(.11);
      if(probe && m.roughness<.75){
        m.envMap=probe.target.texture;
        m.envMapIntensity=kind==='screen'||kind==='case' ? 1.15 : kind==='brushed' ? .35 : kind==='window' ? .48 : kind==='floor' ? .2 : .32;
        // The atlas supplies diffuse irradiance. Add only the reflected component.
        if(kind==='window'){
          const ray=positionWorld.sub(cameraPosition).normalize();
          const tint=mix(vec3(.75,.85,.95),vec3(2.1,2.6,3),ray.y.mul(.8).add(.35).saturate());
          m.emissiveNode=tint.mul(vec3(m.emissive.r,m.emissive.g,m.emissive.b));
        }
      }
    }
    m.vertexColors=original.vertexColors;
    if(original.colorNode){
      m.colorNode=original.colorNode;
      m.roughnessNode=original.roughnessNode;
      m.metalnessNode=original.metalnessNode;
    }
    this.bindings.set(mesh,original);
    mesh.material=m;
  }

  detach(removed:Set<Mesh>){
    const retained=new Set([...this.bindings.keys()].filter(m=>!removed.has(m)).map(m=>m.material));
    const unused=new Set<MeshStandardNodeMaterial>();
    for(const [mesh,original] of this.bindings){
      if(!removed.has(mesh))continue;
      if(!retained.has(mesh.material))unused.add(mesh.material);
      mesh.material=original;
      this.bindings.delete(mesh);
    }
    for(const [key,m] of this.finishes)if(unused.has(m)){
      this.finishes.delete(key);m.dispose();
    }
    return new Set(this.bindings.values());
  }

  restore(keepDetailUV=false){
    for(const [mesh,material] of this.bindings){
      mesh.material=material;
      if(!keepDetailUV)mesh.geometry.deleteAttribute('uv2');
    }
    this.bindings.clear();
    for(const mat of this.finishes.values())mat.dispose();
    this.finishes.clear();
  }

  dispose(keepDetailUV=false){
    this.restore(keepDetailUV);
    for(const probe of this.probes)probe.target.dispose();
    this.probes=[];
    for(const map of this.maps.values())map.dispose();
    this.maps.clear();
  }
}
