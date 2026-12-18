type Point={x:number;y:number};

// Reserve room for both the button and the measurement above it. Work in
// CSS pixels, independently of the render resolution and camera zoom.
export function handleLayout(width:number,height:number,center?:Point){
  const used:Point[]=[];
  const top=Math.min(width<760?144:96,Math.max(40,height-246));
  const bottom=Math.max(top,height-66);
  const right=Math.max(32,width-32);
  return (x:number,y:number)=>{
    x=Math.min(right,Math.max(32,x));
    y=Math.min(bottom,Math.max(top,y));
    let best={x,y},cost=Infinity;
    for(let ring=0;ring<=8;ring++){
      for(let i=-ring;i<=ring;i++)for(let j=-ring;j<=ring;j++){
        if(Math.max(Math.abs(i),Math.abs(j))!==ring)continue;
        const px=x+i*32,py=y+j*30;
        if(px<32||px>right||py<top||py>bottom)continue;
        if(center && Math.abs(px-center.x)<34 && Math.abs(py-center.y)<32)continue;
        if(used.some(p=>Math.abs(px-p.x)<60 && Math.abs(py-p.y)<55))continue;
        const distance=(px-x)**2+(py-y)**2;
        if(distance<cost){best={x:px,y:py};cost=distance;}
      }
      if(cost<((ring+1)*30)**2)break;
    }
    used.push(best);
    return best;
  };
}
