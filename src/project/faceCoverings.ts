export const facePatterns={
  smooth:'Düz',wood:'Ahşap',widePlank:'Geniş tahta',herringbone:'Balıksırtı',fabric:'Kumaş',
  leather:'Deri',metal:'Fırçalanmış metal',marble:'Mermer',stone:'Taş',tile:'Karo',
  brick:'Tuğla',concrete:'Beton',plaster:'Sıva'
};
export type FacePattern=keyof typeof facePatterns;
export type FaceCovering={pattern:FacePattern;width:number;height:number;angle:number;x:number;y:number};
export const defaultPlacement={width:100,height:100,angle:0,x:0,y:0};
export function validFaceCovering(c:FaceCovering){
  return !!c&&typeof c.pattern==='string'&&Object.hasOwn(facePatterns,c.pattern)&&
    [c.width,c.height].every(n=>Number.isFinite(n)&&n>=.1&&n<=10000)&&
    [c.x,c.y].every(n=>Number.isFinite(n)&&Math.abs(n)<=10000)&&Number.isFinite(c.angle)&&Math.abs(c.angle)<=360;
}

// Topology edits can reorder polygons. Preserve the original face's settings on its descendants.
export function remapFaces<T>(values:Record<number,T>|undefined,ids:(number|undefined)[]){
  if(!values)return;
  const result:Record<number,T>={};
  ids.forEach((id,i)=>{if(id!==undefined&&values[id]!==undefined)result[i]=values[id];});
  return Object.keys(result).length?result:undefined;
}
