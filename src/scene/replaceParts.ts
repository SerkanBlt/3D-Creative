import {applyFaceCoverings} from './faceCoverings';
import {topology} from './polyEdit';
import {Color,Float32BufferAttribute,LatheGeometry,Vector2,BoxGeometry,CylinderGeometry,Mesh,MeshStandardMaterial,MeshStandardNodeMaterial,Vector3,type Group} from 'three/webgpu';
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js';
import type {Furniture} from '../project/schema';
import {assetPart} from './assetGeometry';

export function edgeProfile(g:Mesh['geometry']){
  if(g instanceof BoxGeometry)return {shape:'box',radius:g instanceof RoundedBoxGeometry?Number(Reflect.get(g.parameters,'radius')):0};
  if(g instanceof CylinderGeometry&&g.parameters.thetaLength===2*Math.PI&&g.parameters.radiusTop===g.parameters.radiusBottom){
    const normal=g.getAttribute('normal');
    if(Math.abs(normal.getY(0))<.001&&Math.abs(normal.getZ(0))>.99)return {shape:'cylinder',radius:0};
  }
}
function roundedCylinder(w:number,h:number,d:number,r:number){
  const radius=Math.min(w,d)/2;
  const profile=[new Vector2(0,-h/2)];
  for(const sign of [-1,1])for(let i=0;i<=6;i++){
    const angle=(i/6+(sign<0?-1:0))*Math.PI/2;
    profile.push(new Vector2(radius-r+r*Math.cos(angle),sign*(h/2-r)+r*Math.sin(angle)));
  }
  profile.push(new Vector2(0,h/2));
  return new LatheGeometry(profile,64).scale(w/(radius*2),1,d/(radius*2));
}

// Keep the original mesh: hinge closures, selection IDs and animation use its identity.
export function replaceParts(plan:Group,start:number,item:Furniture){
  if(item.studioParts){
    const original=plan.children.slice(start) as Mesh<BoxGeometry,MeshStandardNodeMaterial>[];
    const used=new Set<number>();
    plan.remove(...original);
    for(const {base} of item.studioParts){
      if(typeof base==='number'){
        const source=original[base];
        if(!used.has(base))plan.add(source);
        else{
          // Never share mutable geometry or copy hinge callbacks.
          const copy=new Mesh(source.geometry.clone(),source.material);
          copy.position.copy(source.position);copy.quaternion.copy(source.quaternion);copy.scale.copy(source.scale);
          copy.castShadow=source.castShadow;copy.receiveShadow=source.receiveShadow;
          copy.userData={...source.userData};
          delete copy.userData.opening;
          delete copy.userData.furnitureLeaf;
          plan.add(copy);
        }
        used.add(base);
      }else{
        const mesh=new Mesh(base==='box'?new BoxGeometry(.2,.2,.2):new CylinderGeometry(.1,.1,.2,64),
          new MeshStandardNodeMaterial({color:item.color,roughness:.7}));
        mesh.position.set(item.x,item.z+item.h/2,item.y);
        mesh.rotation.y=-item.a*Math.PI/180;
        mesh.castShadow=mesh.receiveShadow=true;
        mesh.userData.selection=item.id;
        plan.add(mesh);
      }
    }
    original.forEach((m,i)=>{
      if(used.has(i))return;
      m.geometry.dispose();
      if(!plan.children.some(o=>o instanceof Mesh&&o.material===m.material)){
        m.material.map?.dispose();m.material.dispose();
      }
    });
  }
  if(!item.components)return;
  for(const [index,choice] of Object.entries(item.components)){
    const mesh=plan.children[start+Number(index)];
    if(!(mesh instanceof Mesh))continue;
    const old=mesh.geometry;
    old.computeBoundingBox();
    const center=old.boundingBox.getCenter(new Vector3());
    const {x:w,y:h,z:d}=old.boundingBox.getSize(new Vector3()).max(new Vector3(.001,.001,.001));
    const profile=choice.kind==='original'?edgeProfile(old)?.shape:choice.kind==='custom'?undefined:choice.kind==='cylinder'?'cylinder':'box';
    const r=(choice.edge??0)*Math.min(w,h,d);
    const g=choice.mesh?assetPart(choice.mesh,choice.mesh.dims[0]/mesh.scale.x,choice.mesh.dims[1]/mesh.scale.y,choice.mesh.dims[2]/mesh.scale.z):choice.edge!==undefined&&profile==='box'?(r?new RoundedBoxGeometry(w,h,d,3,r):new BoxGeometry(w,h,d)):
      choice.edge!==undefined&&profile==='cylinder'&&r?roundedCylinder(w,h,d,r):
      choice.kind==='original'?old.translate(-center.x,-center.y,-center.z):choice.kind==='custom'?assetPart(choice.source!,w,h,d):
      choice.kind==='rounded'?new RoundedBoxGeometry(w,h,d,2,.18*Math.min(w,h,d)):
      choice.kind==='cylinder'?new CylinderGeometry(.5,.5,h,64).scale(w,1,d):
      new BoxGeometry(w,h,d);
    const [sx,sy,sz]=choice.scale??[1,1,1];
    const [x,y,z]=choice.offset??[0,0,0];
    const [rx,ry,rz]=choice.rotation??[0,0,0],rad=Math.PI/180;
    g.scale(sx,sy,sz).rotateX(rx*rad).rotateY(ry*rad).rotateZ(rz*rad);
    g.translate(center.x+x/mesh.scale.x,center.y+y/mesh.scale.y,center.z+z/mesh.scale.z);
    // A chosen part colour replaces the colours stored in the model.
    if(choice.color)g.deleteAttribute('color');
    const colored=g.hasAttribute('color');
    if(colored!==mesh.material.vertexColors||choice.faceCoverings||choice.faceColors||choice.color||choice.roughness!==undefined||choice.metalness!==undefined||choice.opacity!==undefined){
      const original=mesh.material,m=original.clone();
      MeshStandardMaterial.prototype.copy.call(m,original);
      if(choice.color){m.color.set(choice.color);mesh.userData.partColor=choice.color;}
      m.vertexColors=colored;
      m.roughness=choice.roughness??m.roughness;
      m.metalness=choice.metalness??m.metalness;
      if(choice.opacity!==undefined){m.opacity=choice.opacity;m.transparent=m.opacity<1;}
      mesh.material=m;
      if(!plan.children.some(o=>o instanceof Mesh&&o.material===original))original.dispose();
    }
    mesh.geometry=g;
    if(old!==g)old.dispose();
    if(choice.faceColors||choice.faceCoverings){
      const t=topology(mesh,choice.mesh?.counts);
      const flat=g.index?g.toNonIndexed():g;
      if(flat!==g){mesh.geometry=flat;g.dispose();}
      const colors=new Float32BufferAttribute(flat.attributes.position.count*3,3);
      const tint=new Color(),own=flat.getAttribute('color'),shade=new Color();
      for(let i=0;i<colors.count;i+=3){
        const override=choice.faceColors?.[t.lookup[i/3]];
        if(override)tint.set(override);
        else if(choice.faceCoverings?.[t.lookup[i/3]]?.pattern==='image')tint.set(0xffffff);
        else tint.copy(mesh.material.color);
        for(let j=i;j<i+3;j++){
          shade.copy(tint);
          if(own&&!override&&choice.faceCoverings?.[t.lookup[i/3]]?.pattern!=='image')shade.multiply(new Color().fromBufferAttribute(own,j));
          colors.setXYZ(j,shade.r,shade.g,shade.b);
        }
      }
      mesh.userData.modelColors=own;
      flat.setAttribute('color',colors);
      mesh.userData.partColor='#'+mesh.material.color.getHexString();
      mesh.material.color.set(0xffffff);
      mesh.material.vertexColors=true;
      if(choice.faceCoverings)applyFaceCoverings(mesh,t,choice.faceCoverings,choice.faceImages,choice.faceColors);
    }
  }
}
