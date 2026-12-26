import {expect,test,type Page} from '@playwright/test';
import {readFile} from 'node:fs/promises';

const button=(page:Page,name:string)=>page.getByRole('button',{name,exact:true});
// 3000 separate boxes in a 60 × 50 grid.
function assembly(){
  const position:number[]=[],normal:number[]=[],index:number[]=[];
  for(let axis=0;axis<3;axis++)for(const side of [-1,1]){
    const at=position.length/3;
    for(const [u,v] of [[-1,-1],[1,-1],[1,1],[-1,1]]){
      const p=[0,0,0],n=[0,0,0];
      p[axis]=side/2;p[(axis+1)%3]=u*side/2;p[(axis+2)%3]=v/2;n[axis]=side;
      position.push(...p);normal.push(...n);
    }
    index.push(at,at+1,at+2,at,at+2,at+3);
  }
  const bin=Buffer.concat([Buffer.from(new Float32Array([...position,...normal]).buffer),Buffer.from(new Uint16Array(index).buffer)]);
  const colors=[[.8,.1,.1],[.1,.6,.2],[.1,.2,.8],[.9,.7,.1],[.6,.2,.7],[.1,.7,.7]];
  const nodes=Array.from({length:3000},(_,i)=>({name:'Kutu '+i,mesh:Math.floor(i/60)%6,translation:[(i%60)/20,Math.floor(i/60)/20,0],scale:[.04,.04,.04]}));
  const json={asset:{version:'2.0'},scene:0,scenes:[{nodes:nodes.map((_,i)=>i)}],nodes,
    meshes:colors.map((_,material)=>({primitives:[{attributes:{POSITION:0,NORMAL:1},indices:2,material}]})),
    materials:colors.map(c=>({pbrMetallicRoughness:{baseColorFactor:[...c,1],metallicFactor:0,roughnessFactor:.5}})),
    accessors:[{bufferView:0,type:'VEC3',componentType:5126,count:24,min:[-.5,-.5,-.5],max:[.5,.5,.5]},
      {bufferView:0,byteOffset:288,type:'VEC3',componentType:5126,count:24},{bufferView:1,type:'SCALAR',componentType:5123,count:36}],
    bufferViews:[{buffer:0,byteLength:576},{buffer:0,byteOffset:576,byteLength:72}],
    buffers:[{byteLength:bin.length,uri:'data:application/octet-stream;base64,'+bin.toString('base64')}]};
  return {name:'Montaj.gltf',mimeType:'model/gltf+json',buffer:Buffer.from(JSON.stringify(json))};
}

test('500 parçadan fazla parçası olan modeli birleştirerek açar ve kaydeder',async({page},info)=>{
  const errors:string[]=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.addInitScript(()=>{
    localStorage.setItem('daire-planner-welcome-tour-v1','dismissed');
    Object.defineProperty(window,'showSaveFilePicker',{value:undefined,configurable:true});
  });
  await page.goto('/');
  await button(page,'Yeni Malzeme').click();
  await page.getByLabel('3D model dosyası').setInputFiles(assembly());
  await expect(button(page,'Montaj · Adı düzenle')).toBeVisible({timeout:20000});
  await expect(page.getByText('Küçük parçalar birleştirildi: 3.000 → 500 parça',{exact:true})).toBeVisible();
  await button(page,'Ortala').click();
  await page.waitForTimeout(700);
  await page.screenshot({path:info.outputPath('assembly.png')});
  await button(page,'Farklı Kaydet').click();
  const download=page.waitForEvent('download');
  await button(page,'İndir').click();
  const path=(await (await download).path())!,[item]=JSON.parse(await readFile(path,'utf8')).objects;
  expect(item.asset.parts).toHaveLength(500);
  const triangles=item.asset.parts.reduce((n:number,p:{data:string;index?:string})=>
    n+(p.index?Buffer.from(p.index,'base64').length/6:Buffer.from(p.data,'base64').length/96),0);
  expect(triangles).toBe(36000);
  expect(errors).toEqual([]);
});
