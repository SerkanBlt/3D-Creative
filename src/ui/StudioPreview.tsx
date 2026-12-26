import {errorText} from './messages';
import {fitImage} from '../scene/faceCoverings';
import {coverDrag,type CoverMode} from '../scene/coverDrag';
import type {FaceCovering} from '../project/faceCoverings';
import {elementTransform,type ElementMode} from '../scene/elementTransform';
import {dragMeasure,liveSurface} from '../scene/surfaceDrag';
import type {ToolSettings} from './SurfaceTools';
import {normal,packSurface,vertexKey,edges,editSurface,topology,type Options,type Action,type Topology,type Corner} from '../scene/polyEdit';
import type {Component} from '../project/configuration';
import type {Mesh} from 'three/webgpu';
import {alignMove,dragBounds,snapScale} from '../scene/studioAlignment';
import {useEffect,useRef,useState} from 'react';
import {TransformControls,type TransformControlsMode} from 'three/addons/controls/TransformControls.js';
import {transformed} from '../scene/studioTransform';
import {Points,PointsNodeMaterial,LineSegments,LineBasicNodeMaterial,BufferGeometry,OrthographicCamera,MOUSE,Box3,Vector3,Euler,Matrix4,Object3D,Quaternion,BoxHelper,DirectionalLight,HemisphereLight,PerspectiveCamera,Raycaster,Scene,Vector2,WebGPURenderer,type Group} from 'three/webgpu';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {studioPlan} from '../scene/studioModel';
import {disposePlan} from '../scene/geometry';
import type {Furniture} from '../project/schema';

export type StudioView='orbit'|'top'|'front'|'side';
interface Props {fit:React.MutableRefObject<((stretch:boolean)=>void)|null>;coverMode?:CoverMode;place:(value:Record<number,FaceCovering>)=>void;element:ElementMode;multiple:boolean;settings:React.MutableRefObject<ToolSettings|null>;commitSurface:(part:Component)=>void;report:(msg:string)=>void;action?:Action;picks:string[];pick:(ids:string[])=>void;execute:React.MutableRefObject<((options:Options,all:boolean)=>Component)|null>;angle:StudioView;snap:boolean;cling:boolean;item:Furniture;ids:number[];select:(i:number,multi:boolean)=>void;mode:TransformControlsMode;apply:(item:Furniture)=>void}
export function StudioPreview(props:Props){
  const {item,ids,mode,angle}=props;
  const latest=useRef(props);
  latest.current=props;
  const canvas=useRef<HTMLCanvasElement>(null);
  const badge=useRef<HTMLOutputElement>(null);
  const surface=useRef<SVGSVGElement>(null);
  const marquee=useRef<HTMLDivElement>(null);
  const overlay=useRef<SVGSVGElement>(null);
  const [failed,fail]=useState(false);
  const view=useRef<{update:(item:Furniture,ids:number[],mode:TransformControlsMode,angle:StudioView)=>void}|null>(null);
  useEffect(()=>{
    const el=canvas.current!;
    const scene=new Scene(),orbit=new PerspectiveCamera(38,1,.001,500),flat=new OrthographicCamera(-1,1,1,-1,.001,500);
    let camera:PerspectiveCamera|OrthographicCamera=orbit,angle:StudioView='orbit';
    const orbitTarget=new Vector3(),extent=new Vector3();
    const renderer=new WebGPURenderer({canvas:el,antialias:true,alpha:true,forceWebGL:true});
    renderer.setPixelRatio(Math.min(2,devicePixelRatio));
    const pivot=new Object3D(),tool=new TransformControls(camera,el);
    tool.setSize(.8);
    scene.add(pivot,tool.getHelper());
    let controls=new OrbitControls(camera,el);
    const light=new DirectionalLight(0xffeee0,2);
    light.position.set(3,5,4);
    scene.add(light,new HemisphereLight(0xffffff,0xb0b8bb,1.8));
    let plan:Group|undefined,outlines:BoxHelper[]=[],prev:Furniture|undefined,ready=false,closed=false,frame=0;
    let active:Mesh|undefined,poly:Topology|undefined;
    // Upload the wire overlay once per topology change. Orbiting only
    // projects selected elements into the SVG highlight layer.
    const wire=new LineSegments(new BufferGeometry(),new LineBasicNodeMaterial({
      color:0xbde6d2,transparent:true,opacity:.62,depthWrite:false
    }));
    let hover:string|undefined,hoverFrame=0;
    const dots=new Points(new BufferGeometry(),new PointsNodeMaterial({size:5,sizeAttenuation:false,color:0xbdf5d1,depthWrite:false}));
    dots.visible=false;dots.renderOrder=51;scene.add(dots);
    wire.renderOrder=50;
    scene.add(wire);
    function rebuildWire(){
      wire.visible=!!active;
      dots.geometry.dispose();
      dots.geometry=new BufferGeometry();
      if(poly&&active){
        dots.geometry.setFromPoints([...poly.vertices.values()].map(v=>v.p));
        dots.position.copy(active.position);dots.quaternion.copy(active.quaternion);
      }
      wire.geometry.dispose();
      const points:Vector3[]=[];
      if(poly&&active){
        const seen=new Set<string>();
        for(const face of poly.faces)for(const {a,b,id} of edges(face)){
          if(seen.has(id))continue;
          seen.add(id);points.push(a.p,b.p);
        }
        wire.position.copy(active.position);wire.quaternion.copy(active.quaternion);
      }
      wire.geometry=new BufferGeometry().setFromPoints(points);
      if(surface.current)surface.current.dataset.ready=String(!!active);
    }
    wire.visible=false;
    function screen(v:Corner){
      const p=v.p.clone().applyQuaternion(active!.quaternion).add(active!.position).project(camera);
      return new Vector2((1+p.x)*el.clientWidth/2,(1-p.y)*el.clientHeight/2);
    }
    function highlight(){
      const svg=surface.current;
      if(!svg)return;
      svg.replaceChildren();
      const {element,picks}=latest.current;
      if(!active||!poly||gesture?.moved||dragging)return;
      if(element==='vertex'&&poly.vertices.size<=600){
        const dot=document.createElementNS('http://www.w3.org/2000/svg','path');
        let d='';
        for(const v of poly.vertices.values()){
          const p=screen(v);
          d+='M'+p.x+','+p.y+'h.01';
        }
        dot.setAttribute('class','vertex-dots');dot.setAttribute('d',d);svg.append(dot);
      }
      function paint(id:string,over:boolean){
        if(!poly)return;
        if(element==='vertex'){
          const v=poly.vertices.get(id);
          if(!v)return;
          const p=screen(v),dot=document.createElementNS('http://www.w3.org/2000/svg','circle');
          dot.setAttribute('cx',String(p.x));dot.setAttribute('cy',String(p.y));dot.setAttribute('r',over?'6':'5');
          dot.setAttribute('class',over?'hover-element':'selected-vertex');svg!.append(dot);return;
        }
        const path=document.createElementNS('http://www.w3.org/2000/svg','path');
        if(element==='face'){
          const f=poly.faces[Number(id)];
          if(!f)return;
          path.setAttribute('d','M'+f.map(screen).map(p=>p.x+','+p.y).join('L')+'Z');
        }else{
          const i=poly.links.get(id)?.[0];
          if(i===undefined)return;
          const edge=edges(poly.faces[i]).find(e=>e.id===id);
          if(!edge)return;
          const a=screen(edge.a),b=screen(edge.b);
          path.setAttribute('d','M'+a.x+','+a.y+'L'+b.x+','+b.y);
        }
        path.setAttribute('class',over?'hover-element':element==='face'?'mesh-path-2':'mesh-path-1');
        svg!.append(path);
      }
      for(const id of picks)paint(id,false);
      if(hover&&!picks.includes(hover))paint(hover,true);
    }
    latest.current.fit.current=stretch=>{
      const {item,ids,picks,place}=latest.current;
      const part=item.components?.[ids[0]];
      if(!poly||!part?.faceCoverings||!part.faceImages)return;
      const next={...part.faceCoverings};
      for(const key of picks){
        const c=next[+key],face=poly.faces[+key];
        if(face&&c?.pattern==='image')next[+key]={...c,...fitImage(face,part.faceImages[c.image!],stretch)};
      }
      place(next);
    };
    latest.current.execute.current=(o,all)=>{
      if(!poly||!active)throw Error('Bir parça seçin.');
      const {item,ids,picks}=latest.current;
      const part=item.components?.[ids[0]]??{kind:'original'};
      const keys=all?[...poly.links].filter(([,v])=>v.length===2).map(([k])=>k):picks;
      return editSurface(active,part,poly,keys,o);
    };
    const draw=()=>{
      if(!ready||closed||frame)return;
      frame=requestAnimationFrame(()=>{frame=0;previewDrag();renderer.render(scene,camera);highlight();});
    };
    function projection(){
      const aspect=el.clientWidth/(el.clientHeight||1)||1;
      orbit.aspect=aspect;
      orbit.updateProjectionMatrix();
      const radius=.68*Math.max(.05,angle==='top'?extent.z:extent.y,(angle==='side'?extent.z:extent.x)/aspect);
      flat.top=radius;flat.bottom=-radius;flat.left=-radius*aspect;flat.right=radius*aspect;
      flat.updateProjectionMatrix();
    }
    function switchView(next:StudioView){
      if(next===angle||!plan)return;
      if(angle==='orbit')orbitTarget.copy(controls.target);
      controls.dispose();
      angle=next;
      camera=angle==='orbit'?orbit:flat;
      tool.camera=camera;
      const center=new Box3().setFromObject(plan);
      center.getSize(extent);
      const target=center.getCenter(new Vector3());
      if(camera===flat){
        flat.up.set(0,angle==='top'?0:1,angle==='top'?-1:0);
        flat.zoom=1;
        flat.position.set(angle==='side'?1:0,angle==='top'?1:0,angle==='front'?1:0).multiplyScalar(extent.length()+2).add(target);
        flat.lookAt(target);
      }
      projection();
      controls=new OrbitControls(camera,el);
      controls.enableRotate=camera===orbit;
      if(camera===flat)controls.mouseButtons.LEFT=MOUSE.PAN;
      controls.target.copy(camera===orbit?orbitTarget:target);
      controls.addEventListener('change',draw);
      controls.update();camera.updateMatrixWorld();
    }
    const resize=new ResizeObserver(()=>{
      if(!el.clientHeight||!el.clientWidth)return;
      renderer.setSize(el.clientWidth,el.clientHeight,false);
      projection();
      draw();
    });
    resize.observe(el);
    renderer.init().then(()=>{if(closed)renderer.dispose();else{ready=true;draw();}}).catch(()=>{if(!closed)fail(true);});
    controls.addEventListener('change',draw);
    let dragging=false,handled=false,selected:number[]=[];
    let bounds:ReturnType<typeof dragBounds>,free=false;
    const origin=new Vector3(),size=new Vector3();
    const modifiers=(e:PointerEvent)=>{
      free=e.ctrlKey||e.metaKey;
      tool.setRotationSnap(!free&&latest.current.snap?Math.PI/12:null);
    };
    el.addEventListener('pointermove',modifiers,true);
    el.addEventListener('pointerdown',modifiers,true);
    const inverse=new Matrix4(),delta=new Matrix4();
    function showGuides(matches:ReturnType<typeof alignMove>){
      const svg=overlay.current;
      if(!svg)return;
      svg.replaceChildren();
      if(!matches.length)return;
      const moving=bounds.moving.clone().translate(pivot.position.clone().sub(origin));
      for(const {axis,value,target} of matches){
        const span=moving.clone().union(target).expandByScalar(.06);
        for(const k of ['x','y','z'] as const){
          if(k===axis)continue;
          const a=span.getCenter(new Vector3());a[axis]=value;
          const b=a.clone();a[k]=span.min[k];b[k]=span.max[k];
          a.project(camera);b.project(camera);
          const line=document.createElementNS('http://www.w3.org/2000/svg','line');
          line.setAttribute('x1',String((1+a.x)*el.clientWidth/2));
          line.setAttribute('x2',String((1+b.x)*el.clientWidth/2));
          line.setAttribute('y1',String((1-a.y)*el.clientHeight/2));
          line.setAttribute('y2',String((1-b.y)*el.clientHeight/2));
          svg.append(line);
        }
      }
    }
    function reset(){
      showGuides([]);
      if(!plan)return;
      for(const i of selected){
        const m=plan.children[i];m.matrixAutoUpdate=true;m.updateMatrix();
      }
      outlines.forEach(o=>o.update());
    }
    type Selection=NonNullable<ReturnType<typeof elementTransform>>;
    let elements:Selection|undefined;
    let pending:{selection:Selection;part:Component}|undefined;
    let editing:{preview:ReturnType<typeof liveSurface>;wire:BufferGeometry;faces?:Topology['faces'];error?:string}|undefined;
    function clearEdit(){
      if(!editing)return;
      editing.preview.dispose();wire.geometry=editing.wire;editing=undefined;
      dots.visible=!!poly&&poly.vertices.size>600&&latest.current.element==='vertex';
      wire.material.color.set(0xbde6d2);wire.material.opacity=.62;
    }
    tool.addEventListener('change',draw);
    tool.addEventListener('mouseDown',()=>{
      bounds=dragBounds(plan!,elements?[selected[0]]:selected);
      if(active&&poly&&elements){
        bounds.moving.copy(elements.bounds);
        editing={preview:liveSurface(active,poly,[]),wire:wire.geometry};
        dots.visible=false;
        hover=undefined;
      }
      origin.copy(pivot.position);
      bounds.moving.getSize(size);
      if(!editing&&selected.length===1&&tool.mode==='scale'){
        const mesh=plan!.children[selected[0]] as import('three/webgpu').Mesh;
        const geometry=mesh.geometry.clone();
        geometry.applyQuaternion(pivot.quaternion.clone().invert().multiply(mesh.quaternion));
        geometry.computeBoundingBox();geometry.boundingBox!.getSize(size).multiply(mesh.scale);
        geometry.dispose();
      }
      dragging=true;handled=true;controls.enabled=false;
      pivot.updateMatrix();inverse.copy(pivot.matrix).invert();delta.identity();
    });
    tool.addEventListener('objectChange',()=>{
      if(!dragging||!plan)return;
      if(tool.mode==='translate')showGuides(free?[]:alignMove(pivot.position,origin,tool.axis??'',bounds,latest.current.snap,latest.current.cling));
      if(tool.mode==='scale'){
        const s=pivot.scale;
        if(!editing&&selected.length>1){
          const value=[s.x,s.y,s.z].find(v=>v!==1)??1;
          s.setScalar(Math.max(.01,value));
        }else s.clampScalar(.01,100);
        if(!free&&latest.current.snap)snapScale(s,size,(!editing&&selected.length>1)||tool.axis==='XYZ');
      }
      pivot.updateMatrix();delta.multiplyMatrices(pivot.matrix,inverse);
      if(editing&&elements){
        try{
          const faces=elements.transform(delta);
          wire.geometry=editing.preview.update(faces);
          editing.faces=faces;editing.error=undefined;
          wire.material.color.set(0xffbd54);wire.material.opacity=.94;
        }catch(error){
          editing.error=errorText(error,'Dönüşüm uygulanamadı.');
        }
        draw();return;
      }
      for(const i of selected){
        const mesh=plan.children[i];
        mesh.updateMatrix();mesh.matrixAutoUpdate=false;mesh.matrix.premultiply(delta);
        mesh.matrixWorldNeedsUpdate=true;
      }
      outlines.forEach(o=>o.update());draw();
    });
    tool.addEventListener('mouseUp',()=>{
      if(!dragging||!plan||!prev)return;
      dragging=false;controls.enabled=true;
      reset();
      pivot.matrix.copy(inverse).invert().decompose(pivot.position,pivot.quaternion,pivot.scale);
      if(editing&&elements&&poly){
        const {faces,error}=editing;
        clearEdit();
        if(!delta.equals(new Matrix4())){
          if(error)latest.current.report(error);
          else if(faces){
            try{
              const part=packSurface(prev.components?.[selected[0]]??{kind:'original'},poly,faces);
              pending={part,selection:elements};
              latest.current.commitSurface(part);
            }catch(e){latest.current.report(e instanceof Error?e.message:'Dönüşüm uygulanamadı.');}
          }
        }
      }else if(!delta.equals(new Matrix4()))latest.current.apply(transformed(prev,plan,selected,delta));
      draw();
    });
    let start=new Vector2();
    function down(e:PointerEvent){handled=dragging;start.set(e.clientX,e.clientY);}
    function locate(e:PointerEvent){
      if(!plan)return {};
      const rect=el.getBoundingClientRect(),ray=new Raycaster();
      ray.setFromCamera(new Vector2(2*(e.clientX-rect.left)/rect.width-1,1-2*(e.clientY-rect.top)/rect.height),camera);
      const hit=ray.intersectObjects(plan.children,false)[0];
      const {element}=latest.current;
      if(active&&poly&&hit?.object===active&&hit.faceIndex!=null){
        const i=poly.lookup[hit.faceIndex],f=poly.faces[i];
        if(!f)return {hit};
        let target=String(i);
        if(element==='vertex'){
          const point=new Vector2(e.clientX-rect.left,e.clientY-rect.top);
          let distance=Infinity;
          for(const v of f){
            const d=point.distanceTo(screen(v));
            if(d<distance){distance=d;target=vertexKey(v.p);}
          }
        }else if(element==='edge'){
          const point=new Vector2(e.clientX-rect.left,e.clientY-rect.top);
          let distance=Infinity;
          for(const {a,b,id} of edges(f)){
            const u=screen(a),v=screen(b).sub(u);
            const t=Math.min(1,Math.max(0,point.clone().sub(u).dot(v)/(v.lengthSq()||1)));
            const d=point.distanceTo(u.addScaledVector(v,t));
            if(d<distance){distance=d;target=id;}
          }
        }
        return {hit,target};
      }
      if(!hit&&active&&poly&&element==='vertex'){
        const point=new Vector2(e.clientX-rect.left,e.clientY-rect.top);
        let distance=11,target='';
        for(const [id,v] of poly.vertices){
          const d=point.distanceTo(screen(v));
          if(d<distance){distance=d;target=id;}
        }
        if(target)return {hit,target};
      }
      if(!hit&&active&&poly&&element==='edge'){
        const point=new Vector2(e.clientX-rect.left,e.clientY-rect.top);
        let distance=9,target='';
        for(const f of poly.faces)for(const {a,b,id} of edges(f)){
          const u=screen(a),v=screen(b).sub(u);
          const t=Math.min(1,Math.max(0,point.clone().sub(u).dot(v)/(v.lengthSq()||1)));
          const d=point.distanceTo(u.addScaledVector(v,t));
          if(d<distance){distance=d;target=id;}
        }
        if(target)return {hit,target};
      }
      return {hit};
    }
    function unhover(){
      cancelAnimationFrame(hoverFrame);hoverFrame=0;
      if(hover){hover=undefined;highlight();}
    }
    function pointAt(e:PointerEvent){
      if(!active||!poly||e.buttons||dragging||gesture||tool.axis){unhover();return;}
      cancelAnimationFrame(hoverFrame);
      hoverFrame=requestAnimationFrame(()=>{
        hoverFrame=0;
        if(!active||dragging||gesture)return;
        const target=locate(e).target;
        if(hover!==target){hover=target;highlight();}
      });
    }
    el.addEventListener('pointermove',pointAt);
    el.addEventListener('pointerleave',unhover);
    function pick(e:PointerEvent){
      if(handled||!plan||Math.hypot(e.clientX-start.x,e.clientY-start.y)>4)return;
      const {hit,target}=locate(e);
      const {action,picks,pick:mark}=latest.current;
      if(target){
        mark((latest.current.multiple||e.shiftKey||e.ctrlKey||e.metaKey)&&action!=='loop'?
          picks.includes(target)?picks.filter(k=>k!==target):[...picks,target]:[target]);
        return;
      }
      if(!hit&&e.button===0){
        if(active&&picks.length)mark([]);
        else latest.current.select(-1,false);
      }
      if(hit)latest.current.select(plan.children.indexOf(hit.object),e.shiftKey||e.ctrlKey||e.metaKey);
    }
    type Gesture={
      id:number;keys:string[];settings:ToolSettings;original:BufferGeometry;
      moved:boolean;dirty:boolean;error:string;dx:number;dy:number;options:Options;
      measure:ReturnType<typeof dragMeasure>;preview:ReturnType<typeof liveSurface>;
    };
    let gesture:Gesture|undefined;
    let boxPointer:number|undefined;
    const box=marquee.current!;
    function boxTargets(end:Vector2){
      const mesh=active!,rect=el.getBoundingClientRect(),ray=new Raycaster();
      const lo=start.clone().min(end),hi=start.clone().max(end);
      const {element}=latest.current;
      const result=new Set<string>();
      const world=(v:Corner)=>v.p.clone().applyQuaternion(mesh.quaternion).add(mesh.position);
      function inside(p:Vector3){
        const q=p.clone().project(camera);
        const x=rect.left+(1+q.x)*rect.width/2,y=rect.top+(1-q.y)*rect.height/2;
        return Math.abs(q.z)<=1&&x>=lo.x&&x<=hi.x&&y>=lo.y&&y<=hi.y;
      }
      function check(id:string,p:Vector3){
        if(result.has(id)||!inside(p))return;
        const q=p.clone().project(camera);
        ray.setFromCamera(new Vector2(q.x,q.y),camera);
        const hit=ray.intersectObjects(plan!.children,false)[0];
        if(!hit||hit.distance+1e-5>=ray.ray.origin.distanceTo(p))result.add(id);
      }
      const direction=camera.getWorldDirection(new Vector3());
      poly!.faces.forEach((face,i)=>{
        const points=face.map(world);
        const view=camera===flat?direction:points[0].clone().sub(camera.position);
        if(normal(face).applyQuaternion(mesh.quaternion).dot(view)>=-1e-9)return;
        if(element==='face'){
          check(String(i),points.reduce((a,b)=>a.add(b),new Vector3()).divideScalar(points.length));
        }else if(element==='vertex'){
          face.forEach((v,j)=>check(vertexKey(v.p),points[j]));
        }else{
          for(const {id,i:j} of edges(face)){
            const a=points[j],b=points[(j+1)%points.length];
            if(inside(a)&&inside(b))check(id,a.clone().lerp(b,.5));
          }
        }
      });
      return result;
    }
    function clearBox(){
      const id=boxPointer;
      boxPointer=undefined;box.hidden=true;
      if(id!==undefined&&el.hasPointerCapture(id))el.releasePointerCapture(id);
    }
    let placement:ReturnType<typeof coverDrag>;
    function endPlacement(save=false){
      if(!placement)return;
      const drag=placement;placement=undefined;
      if(el.hasPointerCapture(drag.id))el.releasePointerCapture(drag.id);
      if(badge.current)badge.current.hidden=true;
      const result=drag.finish(save);
      if(save)latest.current.place(result);
      draw();
    }
    function begin(e:PointerEvent){
      const {coverMode,item,ids,picks:faces}=latest.current;
      if(coverMode&&active&&poly&&e.isPrimary&&e.button===0&&!e.altKey){
        const {target}=locate(e);
        const settings=item.components?.[ids[0]]?.faceCoverings;
        if(target&&settings&&faces.includes(target)){
          placement=coverDrag(active,poly,settings,faces,target,coverMode,camera,el.getBoundingClientRect(),e);
          if(placement){
            e.stopImmediatePropagation();unhover();handled=true;
            start.set(e.clientX,e.clientY);el.setPointerCapture(e.pointerId);return;
          }
        }
      }
      const {element,action}=latest.current;
      if(e.isPrimary&&e.button===0&&e.pointerType!=='touch'&&!e.altKey&&element!=='part'&&
        active&&poly&&!action&&!dragging&&!gesture&&(!tool.object||!tool.axis)){
        e.stopImmediatePropagation();
        unhover();down(e);boxPointer=e.pointerId;el.setPointerCapture(e.pointerId);
        return;
      }
      const settings=latest.current.settings.current;
      if(e.button!==0||!active||!poly||!settings||settings.options.action==='sharp'||gesture||!e.isPrimary)return;
      const {target}=locate(e);
      if(!target)return;
      e.stopImmediatePropagation();
      handled=false;start.set(e.clientX,e.clientY);
      const {picks}=latest.current;
      const keys=settings.all?[...poly.links].filter(([,v])=>v.length===2).map(([id])=>id):
        picks.includes(target)?picks:e.shiftKey&&settings.options.action!=='loop'?[...picks,target]:[target];
      const options=settings.options;
      gesture={id:e.pointerId,keys,settings,original:wire.geometry,moved:false,dirty:false,error:'',dx:0,dy:0,options,
        measure:dragMeasure(poly,target,options,active,camera,el.clientWidth,el.clientHeight),
        preview:liveSurface(active,poly,keys)};
      el.setPointerCapture(e.pointerId);
    }
    function previewDrag(){
      const g=gesture;
      if(!g?.dirty)return;
      g.dirty=false;
      g.options=g.measure(g.dx,g.dy,g.options.segments);
      const o=g.options;
      g.settings.show(o,g.keys.length);
      try{
        wire.geometry=g.preview.update(o);
        wire.material.color.set(0xffbc51);wire.material.opacity=.95;
        g.error='';
      }catch(err){g.error=errorText(err,'Geçersiz ölçü.');}
      if(badge.current){
        const value=o.action==='loop'?(o.slide*100).toFixed(0)+'%':Number((o.amount*100).toFixed(3))+' cm';
        badge.current.hidden=false;
        badge.current.textContent=g.error||value+(o.action==='loop'?' · '+o.segments+' kesit':o.action==='bevel'?' · '+o.segments+' segment':'');
      }
    }
    function move(e:PointerEvent){
      if(placement?.id===e.pointerId){
        e.stopImmediatePropagation();
        const value=placement.update(e);
        if(value&&badge.current){badge.current.hidden=false;badge.current.textContent=value;}
        draw();return;
      }
      if(e.pointerId===boxPointer){
        e.stopImmediatePropagation();
        const dx=e.clientX-start.x,dy=e.clientY-start.y;
        if(box.hidden&&Math.hypot(dx,dy)<=4)return;
        const rect=el.getBoundingClientRect();
        box.hidden=false;
        box.style.left=Math.min(start.x,e.clientX)-rect.left+'px';
        box.style.top=Math.min(start.y,e.clientY)-rect.top+'px';
        box.style.width=Math.abs(dx)+'px';box.style.height=Math.abs(dy)+'px';
        return;
      }
      const g=gesture;
      if(!g||g.id!==e.pointerId)return;
      e.stopImmediatePropagation();
      if(g.dx===e.clientX-start.x&&g.dy===e.clientY-start.y)return;
      g.dx=e.clientX-start.x;g.dy=e.clientY-start.y;
      if(!g.moved&&Math.hypot(g.dx,g.dy)<=4)return;
      g.moved=g.dirty=true;
      draw();
    }
    function wheel(e:WheelEvent){
      if(placement||boxPointer!==undefined){e.preventDefault();e.stopImmediatePropagation();return;}
      const g=gesture;
      if(!g)return;
      e.preventDefault();e.stopImmediatePropagation();
      if(!g.moved||!['bevel','loop'].includes(g.options.action))return;
      g.options={...g.options,segments:Math.max(1,Math.min(32,g.options.segments-Math.sign(e.deltaY)))};
      g.dirty=true;draw();
    }
    function finish(save=false){
      const g=gesture;
      if(!g)return;
      if(save)previewDrag();
      gesture=undefined;
      if(el.hasPointerCapture(g.id))el.releasePointerCapture(g.id);
      g.preview.dispose();
      wire.geometry=g.original;wire.material.color.set(0xbde6d2);wire.material.opacity=.62;
      if(badge.current)badge.current.hidden=true;
      if(g.moved&&!closed){
        g.settings.show(save&&!g.error?g.options:g.settings.options,0);
        if(save&&!g.error&&active&&poly){
          const {item,ids,commitSurface}=latest.current;
          try{commitSurface(editSurface(active,item.components?.[ids[0]]??{kind:'original'},poly,g.keys,g.options));}
          catch(e){latest.current.report(e instanceof Error?e.message:'İşlem uygulanamadı.');}
        }else{
          if(save&&g.error)latest.current.report(g.error);
        }
        draw();
      }
    }
    function release(e:PointerEvent){
      if(placement?.id===e.pointerId){
        move(e);endPlacement(Math.hypot(e.clientX-start.x,e.clientY-start.y)>2);return;
      }
      if(e.pointerId===boxPointer){
        e.stopImmediatePropagation();
        const end=new Vector2(e.clientX,e.clientY),click=box.hidden&&start.distanceTo(end)<=4;
        clearBox();
        if(click)return pick(e);
        const found=boxTargets(end),{pick:mark,picks,multiple}=latest.current;
        mark(e.ctrlKey||e.metaKey?picks.filter(id=>!found.has(id)):
          e.shiftKey||multiple?[...new Set([...picks,...found])]:[...found]);
        return;
      }
      if(!gesture||gesture.id!==e.pointerId)return;
      e.stopImmediatePropagation();
      if(gesture.moved||Math.hypot(e.clientX-start.x,e.clientY-start.y)>4)move(e);
      const click=!gesture.moved;
      finish(true);
      if(click)pick(e);
    }
    function abort(){
      endPlacement();
      if(boxPointer!==undefined){handled=true;clearBox();}
      finish();
    }
    function key(e:KeyboardEvent){
      if(dragging&&e.key==='Escape'){e.preventDefault();e.stopImmediatePropagation();cancel();return;}
      if(!placement&&!gesture&&boxPointer===undefined)return;
      if(e.key==='Escape'||((e.ctrlKey||e.metaKey)&&['z','y'].includes(e.key.toLowerCase()))){
        e.preventDefault();e.stopImmediatePropagation();abort();
      }
    }
    el.addEventListener('pointerdown',begin,true);
    el.addEventListener('pointermove',move,true);
    el.addEventListener('pointerup',release,true);
    el.addEventListener('lostpointercapture',abort);
    el.addEventListener('wheel',wheel,{capture:true,passive:false});
    window.addEventListener('keydown',key,true);
    window.addEventListener('blur',cancel);
    function cancel(){
      abort();
      if(!dragging)return;
      free=true;tool.reset();delta.identity();
      tool.pointerUp(null);
    }
    el.addEventListener('pointercancel',cancel);
    el.addEventListener('pointerdown',down);
    el.addEventListener('pointerup',pick);
    view.current={update(next,ids,mode,angle){
      if(dragging)return;
      if(placement||gesture||boxPointer!==undefined)abort();
      selected=ids;
      if(!prev){
        const d=Math.hypot(next.w,next.h,next.d);
        controls.target.set(0,next.h/2,0);
        camera.position.set(d,.75*d,1.35*d).add(controls.target);
        controls.update();
      }
      if(!plan||prev?.components!==next.components||prev?.studioParts!==next.studioParts){
        if(plan){scene.remove(plan);disposePlan(plan);}
        plan=studioPlan(next);
        scene.add(plan);
      }
      switchView(angle);
      prev=next;
      for(const o of outlines){scene.remove(o);o.dispose();}
      hover=undefined;
      const current=latest.current.element!=='part'&&ids.length?plan.children[ids[0]] as Mesh:undefined;
      if(active!==current){
        active=current;
        poly=active?topology(active,next.components?.[ids[0]]?.mesh?.counts):undefined;
        rebuildWire();
      }
      dots.visible=!!poly&&poly.vertices.size>600&&latest.current.element==='vertex';
      elements=undefined;
      if(active&&poly){
        outlines=[];
        if(pending){
          const saved=pending;pending=undefined;
          if(saved.part===next.components?.[ids[0]])latest.current.pick(saved.selection.restore(poly));
        }
        if(!latest.current.action&&!latest.current.coverMode)elements=elementTransform(active,poly,latest.current.element,latest.current.picks);
        if(!elements){tool.detach();draw();return;}
        if(mode!=='translate'&&elements.bounds.min.equals(elements.bounds.max)){
          new Box3().setFromObject(active).getCenter(pivot.position);
        }else elements.bounds.getCenter(pivot.position);
        pivot.scale.setScalar(1);pivot.quaternion.identity();
        tool.setMode(mode);tool.attach(pivot);
        // Picking can happen before the next render after an element selection.
        pivot.updateMatrixWorld(true);tool.getHelper().updateMatrixWorld(true);
        draw();return;
      }
      const bounds=new Box3();
      outlines=ids.map(i=>{
        const mesh=plan!.children[i];
        bounds.expandByObject(mesh);
        const outline=new BoxHelper(mesh,0x9cddad);
        outline.material.depthTest=false;outline.material.transparent=true;
        outline.renderOrder=100;scene.add(outline);
        return outline;
      });
      if(!ids.length){tool.detach();draw();return;}
      bounds.getCenter(pivot.position);
      pivot.scale.setScalar(1);pivot.quaternion.identity();
      if(mode==='scale'&&ids.length===1){
        const [x,y,z]=(next.components?.[ids[0]]?.rotation??[0,0,0]).map(n=>n*Math.PI/180);
        pivot.quaternion.copy(plan.children[ids[0]].quaternion).multiply(new Quaternion().setFromEuler(new Euler(x,y,z,'ZYX')));
      }
      tool.setMode(mode);tool.attach(pivot);
      draw();
    }};
    return ()=>{
      latest.current.fit.current=null;latest.current.execute.current=null;closed=true;view.current=null;cancelAnimationFrame(frame);resize.disconnect();
      abort();clearEdit();
      el.removeEventListener('pointerdown',begin,true);
      el.removeEventListener('pointermove',move,true);
      el.removeEventListener('pointerup',release,true);
      el.removeEventListener('lostpointercapture',abort);
      el.removeEventListener('wheel',wheel,true);
      window.removeEventListener('keydown',key,true);
      window.removeEventListener('blur',cancel);
      el.removeEventListener('pointermove',modifiers,true);
      el.removeEventListener('pointerdown',modifiers,true);
      el.removeEventListener('pointercancel',cancel);
      el.removeEventListener('pointerdown',down);el.removeEventListener('pointerup',pick);
      cancelAnimationFrame(hoverFrame);
      el.removeEventListener('pointermove',pointAt);el.removeEventListener('pointerleave',unhover);
      dots.geometry.dispose();dots.material.dispose();
      wire.geometry.dispose();wire.material.dispose();
      tool.dispose();controls.dispose();outlines.forEach(o=>o.dispose());if(plan)disposePlan(plan);if(ready)renderer.dispose();
    };
  },[]);
  useEffect(()=>view.current?.update(item,ids,mode,angle),[item,ids,mode,angle,props.action,props.picks,props.element,props.coverMode]);
  return <div className="studio-stage"><canvas ref={canvas} aria-label="Malzeme önizlemesi"/>
    <output hidden ref={badge} className="drag-value"/>
    <svg className="mesh-overlay" ref={surface} aria-hidden="true"/>
    <svg className="studio-guides" ref={overlay} aria-hidden="true"/>
    <div ref={marquee} hidden className="studio-marquee"/>
    <small>{failed?'Önizleme açılamadı.':props.coverMode?'Seçili yüzü sürükle · Esc ile iptal · Alt + sürükle ile kamera':props.element!=='part'&&!props.action&&ids.length?'Sürükle · Kutu seçimi   Shift · Ekle   Ctrl · Çıkar   Alt + sürükle · Kamera':angle!=='orbit'?'Boşlukta sürükleyerek kaydır · Tekerlekle yakınlaş':'Shift + tık ile çoklu seçim · Boşlukta sürükleyerek döndür'}</small></div>;
}
