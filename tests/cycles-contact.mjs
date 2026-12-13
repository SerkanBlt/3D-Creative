import {BoxGeometry,CylinderGeometry,PlaneGeometry} from 'three';
import fs from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';

const blender=process.argv[2] ?? 'blender';
const parts=[];
function add(g,x,y,z){g.translate(x,y,z); parts.push({vertices:Array.from(g.toNonIndexed().attributes.position.array),color:[.6,.6,.6]})}
add(new BoxGeometry(8,.1,6),0,-.05,0);
add(new BoxGeometry(2,1,2),0,.5,0);
add(new BoxGeometry(2,1,2),1,.5,0);
add(new CylinderGeometry(.6,.6,1,32),-1,.5,0);
add(new PlaneGeometry(1,1).rotateX(-Math.PI/2),-3,1,0);
const dir=fs.mkdtempSync(join(tmpdir(),'cycles-contact-'));
try {
  fs.writeFileSync(join(dir,'scene.json'),JSON.stringify({parts,energy:2,sun:[1,1,1],direction:[0,1,0]}))
  execFileSync(blender,['-b','--factory-startup','--disable-autoexec','--python-exit-code','1',
    '--python',fileURLToPath(new URL('./cycles-contact.py',import.meta.url)),'--',dir],{stdio:'inherit'});
} finally {
  fs.rmSync(dir,{recursive:true,force:true});
}
