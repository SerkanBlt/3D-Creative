import type { Group } from 'three';
import { furnitureLeafOpen } from '../project/openingState';
import type { Project } from '../project/schema';
import { windowLayout, windowPanes } from '../project/windowLayout';
import type { OpeningMotion } from './openingAnimation';

// Assets and component sets are immutable. Compare references without
// serializing their potentially large embedded vertex and texture data.
const identities=new WeakMap<object,number>();
let serial=0;
function identify(value:object){
  if(!identities.has(value))identities.set(value,++serial);
  return identities.get(value);
}

// Only pose fields may change. In particular door.open is an angle, and
// the layout and hinge side of a window must still invalidate the bake.
function geometry(project:Project,ignoreItemPose=false){
  return JSON.stringify({
    height:project.view.wh, floors:project.floors, walls:project.walls,
    doors:project.doors.map(({isOpen,...door})=>door),
    objects:project.objects.map(({cabinetOpen,cabinetLeaves,applianceLeaves,...item})=>
      ignoreItemPose ? {...item,x:undefined,y:undefined,z:undefined,a:undefined} : item),
    windows:project.windows.map(window=>({
      ...window,isOpen:undefined,
      panes:windowPanes(window).map(({row,column,side})=>({row,column,side})),
    })),
  },(key,value)=>key==='motionTrack'||key==='rules'?undefined:
    (key==='asset'||key==='components')&&value?identify(value):value);
}

// Moving furniture changes its world matrix, but preserves triangle order
// and light-map UVs. Architectural edits can cut new openings into walls.
export function canRebindBake(previous:Project,next:Project){
  return geometry(previous,true)===geometry(next,true);
}

export function openingPoses(plan:Group,previous:Project,next:Project){
  if(geometry(previous)!==geometry(next))return;
  const objects=new Map(next.objects.map(item=>[item.id,item]));
  const motions:OpeningMotion[]=[];
  for(const mesh of plan.children){
    const {opening,selection,furnitureLeaf,windowPane}=mesh.userData;
    if(!opening)continue;
    let target:boolean;
    if(typeof selection==='number'){
      const item=objects.get(selection);
      if(!item || furnitureLeaf===undefined)return;
      target=furnitureLeafOpen(item,furnitureLeaf);
    }else if(selection?.kind==='doors'){
      target=next.doors[selection.index].isOpen!==false;
    }else if(selection?.kind==='windows'){
      const window=next.windows[selection.index];
      const columns=windowLayout(window).columns.length;
      const pane=windowPanes(window).find(p=>p.row*columns+p.column===windowPane);
      if(!pane)return;
      target=pane.open===true;
    }else return;
    motions.push({...opening,target:Number(target)});
  }
  return motions;
}
