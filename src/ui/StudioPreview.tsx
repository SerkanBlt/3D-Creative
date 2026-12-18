import {useEffect,useRef,useState} from 'react';
import {BoxHelper,DirectionalLight,HemisphereLight,PerspectiveCamera,Raycaster,Scene,Vector2,WebGPURenderer,type Group} from 'three/webgpu';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {studioPlan} from '../scene/studioModel';
import {disposePlan} from '../scene/geometry';
import type {Furniture} from '../project/schema';

export function StudioPreview({item,index,select}:{item:Furniture;index:number;select:(i:number)=>void}){
  const canvas=useRef<HTMLCanvasElement>(null);
  const [failed,fail]=useState(false);
  const view=useRef<{update:(item:Furniture,index:number)=>void}|null>(null);
  useEffect(()=>{
    const el=canvas.current!;
    const scene=new Scene(),camera=new PerspectiveCamera(38,1,.001,500);
    const renderer=new WebGPURenderer({canvas:el,antialias:true,alpha:true,forceWebGL:true});
    renderer.setPixelRatio(Math.min(2,devicePixelRatio));
    const controls=new OrbitControls(camera,el);
    const light=new DirectionalLight(0xffeee0,2);
    light.position.set(3,5,4);
    scene.add(light,new HemisphereLight(0xffffff,0xb0b8bb,1.8));
    let plan:Group|undefined,outline:BoxHelper|undefined,prev:Furniture|undefined,ready=false,closed=false,frame=0;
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
    let start=new Vector2();
    function down(e:PointerEvent){start.set(e.clientX,e.clientY);}
    function pick(e:PointerEvent){
      if(!plan||Math.hypot(e.clientX-start.x,e.clientY-start.y)>4)return;
      const rect=el.getBoundingClientRect(),ray=new Raycaster();
      ray.setFromCamera(new Vector2(2*(e.clientX-rect.left)/rect.width-1,1-2*(e.clientY-rect.top)/rect.height),camera);
      const hit=ray.intersectObjects(plan.children,false)[0];
      if(hit)select(plan.children.indexOf(hit.object));
    }
    el.addEventListener('pointerdown',down);
    el.addEventListener('pointerup',pick);
    view.current={update(next,i){
      if(!prev){
        const d=Math.hypot(next.w,next.h,next.d);
        controls.target.set(0,next.h/2,0);
        camera.position.set(d,.75*d,1.35*d).add(controls.target);
        controls.update();
      }
      if(!plan||prev?.components!==next.components){
        if(plan){scene.remove(plan);disposePlan(plan);}
        plan=studioPlan(next);
        scene.add(plan);
      }
      prev=next;
      if(outline){scene.remove(outline);outline.dispose();}
      outline=new BoxHelper(plan.children[i],0x9cddad);
      outline.material.depthTest=false;
      outline.material.transparent=true;
      outline.renderOrder=100;
      scene.add(outline);
      draw();
    }};
    return ()=>{
      closed=true;view.current=null;cancelAnimationFrame(frame);resize.disconnect();
      el.removeEventListener('pointerdown',down);el.removeEventListener('pointerup',pick);
      controls.dispose();outline?.dispose();if(plan)disposePlan(plan);if(ready)renderer.dispose();
    };
  },[select]);
  useEffect(()=>view.current?.update(item,index),[item,index]);
  return <div className="studio-stage"><canvas ref={canvas} aria-label="Malzeme önizlemesi"/>
    <small>{failed?'Önizleme açılamadı.':'Tıkla ve seç · Sürükle ve döndür · Tekerlekle yakınlaş'}</small></div>;
}
