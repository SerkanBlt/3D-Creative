import {Vector3,type Camera} from 'three/webgpu';

export class SceneMeasurement {
  private points:Vector3[]=[];
  private enabled=false;
  private overlay=document.createElement('div');
  constructor(private host:HTMLElement){
    this.overlay.className='scene-measurement';
    this.overlay.hidden=true;
    host.append(this.overlay);
  }
  setEnabled(enabled:boolean){
    this.enabled=enabled;
    this.overlay.hidden=!enabled;
    if(!enabled)this.clear();
  }
  add(point:Vector3){
    if(this.points.length===2)this.clear();
    this.points.push(point.clone());
  }
  clear(){this.points=[];this.overlay.replaceChildren();}
  render(camera:Camera){
    this.overlay.replaceChildren();
    if(!this.enabled||!this.points.length)return;
    camera.updateMatrixWorld();
    const projected=this.points.map(point=>point.clone().project(camera));
    if(projected.some(point=>point.z<-1||point.z>1))return;
    const pixels=projected.map(point=>({x:(point.x+1)*this.host.clientWidth/2,y:(1-point.y)*this.host.clientHeight/2}));
    const element=(className:string,x:number,y:number)=>{
      const item=document.createElement('div');item.className=className;
      item.style.left=x+'px';item.style.top=y+'px';this.overlay.append(item);return item;
    };
    const [a,b]=pixels;
    if(b){
      const dx=b.x-a.x,dy=b.y-a.y;
      const line=element('measure-line',a.x,a.y);
      line.style.width=Math.hypot(dx,dy)+'px';
      line.style.transform='rotate('+Math.atan2(dy,dx)+'rad)';
      const label=element('measure-distance',(a.x+b.x)/2,(a.y+b.y)/2);
      label.setAttribute('role','status');
      label.textContent=this.points[0].distanceTo(this.points[1]).toFixed(2)+' m';
    }
    for(const point of pixels)element('measure-point',point.x,point.y);
  }
  dispose(){this.overlay.remove();}
}
