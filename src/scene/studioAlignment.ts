import {Box3,Vector3,type Group} from 'three/webgpu';

const axes=['x','y','z'] as const;
export function dragBounds(plan:Group,ids:number[]){
  const moving=new Box3(),others:Box3[]=[],selected=new Set(ids);
  plan.children.forEach((mesh,i)=>{
    if(selected.has(i))moving.expandByObject(mesh);
    else others.push(new Box3().setFromObject(mesh));
  });
  return {moving,others};
}
export function alignMove(position:Vector3,start:Vector3,axis:string,{moving,others}:ReturnType<typeof dragBounds>,snap:boolean,cling:boolean){
  const guides:{axis:typeof axes[number];value:number;target:Box3}[]=[];
  const raw=position.clone().sub(start);
  for(const k of axes){
    if(!axis.includes(k.toUpperCase()))continue;
    const min=moving.min[k]+raw[k],max=moving.max[k]+raw[k];
    let correction=Infinity;
    if(cling)for(const box of others){
      if(axes.some(a=>a!==k&&(moving.max[a]+raw[a]<box.min[a]-.13||moving.min[a]+raw[a]>box.max[a]+.13)))continue;
      const a=box.min[k],b=box.max[k];
      for(const [d,value] of [[a-max,a],[b-min,b],[a-min,a],[b-max,b],[(a+b-min-max)/2,(a+b)/2]]){
        if(Math.abs(d)<=.03&&Math.abs(d)<Math.abs(correction)){
          if(Number.isFinite(correction))guides.pop();
          correction=d;
          guides.push({axis:k,value,target:box});
        }
      }
    }
    if(Number.isFinite(correction))position[k]+=correction;
    else if(snap)position[k]=Math.round(position[k]*20)/20;
  }
  return guides;
}
export function snapScale(scale:Vector3,size:Vector3,uniform:boolean){
  if(uniform){
    const length=Math.max(size.x,size.y,size.z);
    if(length>0)scale.setScalar(Math.max(.05,Math.round(length*scale.x*20)/20)/length);
  }else for(const k of axes){
    if(scale[k]!==1&&size[k]>0)scale[k]=Math.max(.05,Math.round(size[k]*scale[k]*20)/20)/size[k];
  }
}
