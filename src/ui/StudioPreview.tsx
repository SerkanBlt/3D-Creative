import {alignMove,dragBounds,snapScale} from '../scene/studioAlignment';
import {useEffect,useRef,useState} from 'react';
import {TransformControls,type TransformControlsMode} from 'three/addons/controls/TransformControls.js';
import {transformed} from '../scene/studioTransform';
import {Box3,Vector3,Euler,Matrix4,Object3D,Quaternion,BoxHelper,DirectionalLight,HemisphereLight,PerspectiveCamera,Raycaster,Scene,Vector2,WebGPURenderer,type Group} from 'three/webgpu';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {studioPlan} from '../scene/studioModel';
import {disposePlan} from '../scene/geometry';
import type {Furniture} from '../project/schema';

interface Props {snap:boolean;cling:boolean;item:Furniture;ids:number[];select:(i:number,multi:boolean)=>void;mode:TransformControlsMode;apply:(item:Furniture)=>void}
export function StudioPreview(props:Props){
  const {item,ids,mode}=props;
  const latest=useRef(props);
  latest.current=props;
  const canvas=useRef<HTMLCanvasElement>(null);
  const [failed,fail]=useState(false);
  const view=useRef<{update:(item:Furniture,ids:number[],mode:TransformControlsMode)=>void}|null>(null);
  useEffect(()=>{
    const el=canvas.current!;
    const scene=new Scene(),camera=new PerspectiveCamera(38,1,.001,500);
    const renderer=new WebGPURenderer({canvas:el,antialias:true,alpha:true,forceWebGL:true});
    renderer.setPixelRatio(Math.min(2,devicePixelRatio));
    const pivot=new Object3D(),tool=new TransformControls(camera,el);
    tool.setSize(.8);
    scene.add(pivot,tool.getHelper());
    const controls=new OrbitControls(camera,el);
    const light=new DirectionalLight(0xffeee0,2);
    light.position.set(3,5,4);
    scene.add(light,new HemisphereLight(0xffffff,0xb0b8bb,1.8));
    let plan:Group|undefined,outlines:BoxHelper[]=[],prev:Furniture|undefined,ready=false,closed=false,frame=0;
    const draw=()=>{
      if(!ready||closed||frame)return;
      frame=requestAnimationFrame(()=>{frame=0;renderer.render(scene,camera);});
    };
    const resize=new ResizeObserver(()=>{
      if(!el.clientHeight||!el.clientWidth)return;
      renderer.setSize(el.clientWidth,el.clientHeight,false);
      camera.aspect=el.clientWidth/el.clientHeight;
      camera.updateProjectionMatrix();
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
    function reset(){
      if(!plan)return;
      for(const i of selected){
        const m=plan.children[i];m.matrixAutoUpdate=true;m.updateMatrix();
      }
      outlines.forEach(o=>o.update());
    }
    tool.addEventListener('change',draw);
    tool.addEventListener('mouseDown',()=>{
      bounds=dragBounds(plan!,selected);
      origin.copy(pivot.position);
      bounds.moving.getSize(size);
      if(selected.length===1&&tool.mode==='scale'){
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
      if(!free&&tool.mode==='translate')alignMove(pivot.position,origin,tool.axis??'',bounds,latest.current.snap,latest.current.cling);
      if(tool.mode==='scale'){
        const s=pivot.scale;
        if(selected.length>1){
          const value=[s.x,s.y,s.z].find(v=>v!==1)??1;
          s.setScalar(Math.max(.01,value));
        }else s.clampScalar(.01,100);
        if(!free&&latest.current.snap)snapScale(s,size,selected.length>1||tool.axis==='XYZ');
      }
      pivot.updateMatrix();delta.multiplyMatrices(pivot.matrix,inverse);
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
      if(!delta.equals(new Matrix4()))latest.current.apply(transformed(prev,plan,selected,delta));
      draw();
    });
    let start=new Vector2();
    function down(e:PointerEvent){handled=dragging;start.set(e.clientX,e.clientY);}
    function pick(e:PointerEvent){
      if(handled||!plan||Math.hypot(e.clientX-start.x,e.clientY-start.y)>4)return;
      const rect=el.getBoundingClientRect(),ray=new Raycaster();
      ray.setFromCamera(new Vector2(2*(e.clientX-rect.left)/rect.width-1,1-2*(e.clientY-rect.top)/rect.height),camera);
      const hit=ray.intersectObjects(plan.children,false)[0];
      if(hit)latest.current.select(plan.children.indexOf(hit.object),e.shiftKey||e.ctrlKey||e.metaKey);
    }
    function cancel(){
      if(!dragging)return;
      free=true;tool.reset();delta.identity();
      tool.pointerUp(null);
    }
    el.addEventListener('pointercancel',cancel);
    el.addEventListener('pointerdown',down);
    el.addEventListener('pointerup',pick);
    view.current={update(next,ids,mode){
      if(dragging)return;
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
      prev=next;
      for(const o of outlines){scene.remove(o);o.dispose();}
      const bounds=new Box3();
      outlines=ids.map(i=>{
        const mesh=plan!.children[i];
        bounds.expandByObject(mesh);
        const outline=new BoxHelper(mesh,0x9cddad);
        outline.material.depthTest=false;outline.material.transparent=true;
        outline.renderOrder=100;scene.add(outline);
        return outline;
      });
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
      closed=true;view.current=null;cancelAnimationFrame(frame);resize.disconnect();
      el.removeEventListener('pointermove',modifiers,true);
      el.removeEventListener('pointerdown',modifiers,true);
      el.removeEventListener('pointercancel',cancel);
      el.removeEventListener('pointerdown',down);el.removeEventListener('pointerup',pick);
      tool.dispose();controls.dispose();outlines.forEach(o=>o.dispose());if(plan)disposePlan(plan);if(ready)renderer.dispose();
    };
  },[]);
  useEffect(()=>view.current?.update(item,ids,mode),[item,ids,mode]);
  return <div className="studio-stage"><canvas ref={canvas} aria-label="Malzeme önizlemesi"/>
    <small>{failed?'Önizleme açılamadı.':'Shift + tık ile çoklu seçim · Boşlukta sürükleyerek döndür'}</small></div>;
}
