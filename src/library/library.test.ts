import {readFileSync} from 'node:fs';
import {afterEach,beforeEach,expect,it,vi} from 'vitest';
import {createEditor,updateEditor} from '../project/editor';
import {newProject,parseProject,serializeProject} from '../project/project';
import type {Furniture} from '../project/schema';
import {readCatalog,searchCatalog,type CatalogFile} from './catalog';
import {creditText,usedModels} from './credits';
import {packPolyHaven} from './polyhaven';
import {cacheKey,modelUrl,readRef,sources,thumbUrl,type LibraryRef} from './sources';
import {cacheUsage,clearCache,fetchModel,retryDelay,setCacheLimit} from './store';

const revision='46f9e7acd0d07f0d032ba6e976185fc7512d116d';
const ref:LibraryRef={source:'abo',id:'B07124WMX5',revision,title:'Kanepe'};
const file=JSON.parse(readFileSync(new URL('./catalog.json',import.meta.url),'utf8')) as CatalogFile;
const base='https://huggingface.co/datasets/codepawl/';

it('katalog satırlarını modele dönüştürür',()=>{
  const items=readCatalog({categories:['Masa','Oyuncak ve oyun'],brands:['Rivet'],sources:{
    abo:{revision:'a'.repeat(40),items:[['A1','Yemek masası',0,0,1200,2]]},
    scanned:{revision:'b'.repeat(40),items:[['Dog','Köpek',1,-1,900]]},
    simready:{revision:'c'.repeat(40),items:[]},
    polyhaven:{items:[['sofa_03','Sofa 03',0,-1,8000,0,'d'.repeat(40)]]}}});
  expect(items).toEqual([
    {source:'abo',id:'A1',revision:'a'.repeat(40),title:'Yemek masası',category:'Masa',brand:'Rivet',triangles:1200,lod:2},
    {source:'scanned',id:'Dog',revision:'b'.repeat(40),title:'Köpek',category:'Oyuncak ve oyun',triangles:900},
    {source:'polyhaven',id:'sofa_03',revision:'d'.repeat(40),title:'Sofa 03',category:'Masa',triangles:8000}]);
});

it('yayımlanan katalog geçerli ve benzersiz kayıtlardan oluşur',()=>{
  const items=readCatalog(file);
  expect(items.length).toBeGreaterThan(11000);
  expect(items.filter(i=>i.source==='polyhaven').length).toBeGreaterThan(400);
  expect(new Set(items.map(cacheKey)).size).toBe(items.length);
  for(const item of items){
    if(!item.category||!item.title||item.triangles>4000000)throw Error(item.id);
    readRef(item);
  }
});

it('arama yapar ve markalı taramaları istenmedikçe gizler',()=>{
  const items=readCatalog(file),all={query:'',source:'',category:'',branded:false};
  const shown=searchCatalog(items,all);
  expect(shown.some(i=>i.source==='scanned'&&i.brand)).toBe(false);
  expect(shown.some(i=>i.source==='abo'&&i.brand)).toBe(true);
  expect(searchCatalog(items,{...all,query:'adidas'})).toEqual([]);
  expect(searchCatalog(items,{...all,query:'ADIDAS',branded:true}).length).toBeGreaterThan(20);
  expect(searchCatalog(items,{...all,query:'rivet sofa'}).length).toBeGreaterThan(5);
  expect(searchCatalog(items,{...all,source:'simready',category:'Masa'}).every(i=>i.source==='simready'&&i.category==='Masa')).toBe(true);
});

it('dosya adreslerini sabit sürümle kurar',()=>{
  expect(modelUrl(ref)).toBe(base+`abo-glb/resolve/${revision}/objects/B07124WMX5/B07124WMX5.glb`);
  expect(modelUrl({...ref,lod:2})).toBe(base+`abo-glb/resolve/${revision}/lods/B07124WMX5/B07124WMX5_lod2.glb`);
  expect(modelUrl({...ref,source:'scanned',id:'Pokémon_X'})).toBe(base+`scanned-objects-glb/resolve/${revision}/objects/Pok%C3%A9mon_X/Pok%C3%A9mon_X.glb`);
  expect(modelUrl({...ref,source:'simready',id:'rack_l01'})).toBe(base+`simready-glb/resolve/${revision}/glb/rack_l01.glb`);
  expect(modelUrl({...ref,source:'polyhaven',id:'sofa_03'})).toBe('https://dl.polyhaven.org/file/ph-assets/Models/gltf/1k/sofa_03/sofa_03_1k.gltf');
  expect(thumbUrl({...ref,source:'polyhaven',id:'sofa_03'})).toMatch(/^https:\/\/cdn\.polyhaven\.com\/asset_img\/thumbs\/sofa_03\.png\?/);
  expect(thumbUrl({...ref,lod:2})).toBe(base+`abo-glb/resolve/${revision}/thumbs/B07124WMX5.webp`);
});

it('önbellek anahtarı kaynak, kimlik, sürüm ve ayrıntı düzeyine bağlıdır',()=>{
  const keys=[ref,{...ref,lod:1},{...ref,id:'X'},{...ref,source:'scanned' as const},{...ref,revision:'0'.repeat(40)}].map(cacheKey);
  expect(new Set(keys).size).toBe(5);
  expect(cacheKey({...ref,title:'Başka ad'})).toBe(cacheKey(ref));
  expect(keys[0]).toContain('/abo/B07124WMX5/'+revision);
});

it.each([null,{...ref,source:'other'},{...ref,source:'toString'},{...ref,id:'../x'},{...ref,id:'..'},{...ref,revision:'main'},{...ref,lod:4},{...ref,source:'simready',lod:1}])(
  'geçersiz referansı reddeder %#',value=>expect(()=>readRef(value)).toThrow('Geçersiz kütüphane modeli'));

const triangle={parts:[{name:'Üçgen',data:new Float32Array([0,0,0,0,0,1,0,0,1,0,0,0,0,1,1,0,0,1,0,0,0,0,1,0]),color:'#ffffff',roughness:.5,metalness:0,opacity:1}]};
// Reuse the encoding of the app itself so that the asset passes validation.
async function asset(){
  const {packMesh,weld}=await import('../project/modelMesh');
  const {data,...rest}=triangle.parts[0];
  return {parts:[{...rest,...packMesh(weld({data,index:new Uint32Array([0,1,2])}))}]};
}
async function scene(item:Partial<Furniture>={}){
  return updateEditor(createEditor(newProject()),{type:'add',imported:{asset:await asset(),library:ref,name:'Kanepe',color:'#ffffff',w:2,d:.9,h:.004,...item}});
}

it('proje yalnızca referans saklar, istenirse modeli gömer',async()=>{
  const {project}=(await scene()).current;
  const text=serializeProject(project),saved=JSON.parse(text);
  expect(saved.objects[0].asset).toBeUndefined();
  expect(saved.objects[0].library).toEqual(ref);
  expect(saved.attributions).toHaveLength(1);
  expect(saved.attributions[0]).toMatchObject({title:'Kanepe',author:'Amazon',license:'CC BY 4.0',changes:expect.stringContaining('CodePawl')});
  const opened=parseProject(text);
  expect(opened.objects[0]).toMatchObject({library:ref,w:2,d:.9,h:.004});
  expect(opened.objects[0].asset).toBeUndefined();
  expect(parseProject(serializeProject(opened))).toEqual(opened);

  const embedded=parseProject(serializeProject({...project,embedModels:true}));
  expect(embedded.embedModels).toBe(true);
  expect(embedded.objects[0].asset).toEqual(project.objects[0].asset);
  expect(embedded.objects[0].library).toEqual(ref);
});

it('parçaları değiştirilen model tam olarak saklanır',async()=>{
  const {project}=(await scene()).current;
  const objects=project.objects.map(o=>({...o,components:{0:{kind:'rounded' as const}}}));
  expect(parseProject(serializeProject({...project,objects})).objects[0].asset).toBeDefined();
});

it('kütüphanesiz projeye alan eklemez ve bozuk referansı açmaz',async()=>{
  const text=serializeProject(newProject());
  expect(text).not.toMatch(/library|attributions|embedModels/);
  const saved=JSON.parse(serializeProject((await scene()).current.project));
  saved.objects[0].library.revision='main';
  expect(()=>parseProject(JSON.stringify(saved))).toThrow('Geçersiz kütüphane modeli');
});

it('indirilen modeli geri alma adımı eklemeden bütün geçmişe yerleştirir',async()=>{
  let editor=createEditor(parseProject(serializeProject((await scene()).current.project)));
  editor=updateEditor(editor,{type:'rename',id:1,name:'Yeni ad'});
  editor=updateEditor(editor,{type:'delete'});
  editor=updateEditor(editor,{type:'undo'});
  const model=await asset();
  const next=updateEditor(editor,{type:'hydrate',assets:new Map([[cacheKey(ref),model]])});
  expect(next.past).toHaveLength(editor.past.length);
  expect(next.future).toHaveLength(editor.future.length);
  expect(next.current.project.objects[0].asset).toBe(model);
  const undone=updateEditor(next,{type:'undo'}).current.project.objects[0];
  expect(undone).toMatchObject({name:'Kanepe',asset:model});
});

it('atıf listesinde her model bir kez ve lisansıyla yer alır',async()=>{
  const {project}=(await scene()).current,dog={...ref,source:'scanned' as const,id:'Dog',title:'Köpek'};
  const objects=[project.objects[0],{...project.objects[0],id:2},{...project.objects[0],id:3,library:undefined,credits:[dog]}];
  expect(usedModels({...project,objects})).toEqual([ref,dog]);
  const text=creditText({...project,objects});
  for(const part of ['Kanepe','Köpek','Amazon','Google Research','creativecommons.org/licenses/by/4.0','CodePawl tarafından yeniden kodlandı',sources.scanned.url])expect(text).toContain(part);
  const own=creditText({...project,objects:[{...project.objects[0],library:{...ref,source:'polyhaven',id:'sofa_03'}}]});
  for(const part of ['Poly Haven','CC0 1.0','https://polyhaven.com/a/sofa_03'])expect(own).toContain(part);
  expect(own).not.toMatch(/CodePawl|CC BY/);
});

// A small stand-in for the browser's Cache API.
class MemoryCache{
  files=new Map<string,Response>();
  async match(key:string){return this.files.get(key)?.clone();}
  async put(key:string,response:Response){this.files.set(key,response);}
  async delete(key:string|Request){return this.files.delete(typeof key==='string'?key:key.url);}
  async keys(){return [...this.files.keys()].map(url=>new Request(url));}
}
const glb=(megabytes=0)=>{
  const bytes=new Uint8Array(4+megabytes*1048576);
  bytes.set(new TextEncoder().encode('glTF'));
  return new Response(bytes,{headers:{'content-length':String(bytes.length)}});
};
let stores:Map<string,MemoryCache>;
beforeEach(()=>{
  stores=new Map();
  const values=new Map<string,string>();
  vi.stubGlobal('localStorage',{getItem:(k:string)=>values.get(k)??null,setItem:(k:string,v:string)=>values.set(k,v),removeItem:(k:string)=>values.delete(k)});
  vi.stubGlobal('caches',{open:async(name:string)=>{
    if(!stores.has(name))stores.set(name,new MemoryCache());
    return stores.get(name);
  },delete:async(name:string)=>stores.delete(name)});
});
afterEach(()=>{vi.useRealTimers();vi.unstubAllGlobals();});

it('modeli bir kez indirir ve geçici adresi saklamaz',async()=>{
  const fetched=vi.fn(async(_url:string)=>Object.defineProperty(glb(),'url',{value:'https://cdn.example/gecici?imza=1'}));
  vi.stubGlobal('fetch',fetched);
  await fetchModel(ref);
  expect((await fetchModel(ref)).size).toBe(4);
  expect(fetched).toHaveBeenCalledTimes(1);
  expect(fetched.mock.calls[0][0]).toBe(modelUrl(ref));
  const store=stores.get('frexi-library-models')!;
  expect([...store.files.keys()]).toEqual([cacheKey(ref)]);
  expect(JSON.stringify([...store.files].map(([k,r])=>[k,...r.headers]))).not.toContain('cdn.example');
  await clearCache();
  expect(await cacheUsage()).toBe(0);
  await fetchModel(ref);
  expect(fetched).toHaveBeenCalledTimes(2);
});

it('sınır aşılınca en uzun süredir kullanılmayan modeli siler',async()=>{
  vi.useFakeTimers({toFake:['Date']});
  vi.stubGlobal('fetch',async()=>glb(100));
  await setCacheLimit(250);
  const [a,b,c]=['A','B','C'].map(id=>({...ref,id}));
  for(const model of [a,b,a,c]){vi.advanceTimersByTime(1000);await fetchModel(model);}
  expect([...stores.get('frexi-library-models')!.files.keys()].sort()).toEqual([cacheKey(a),cacheKey(c)].sort());
});

it('429 yanıtında sunucunun istediği kadar bekler',async()=>{
  vi.useFakeTimers();
  const busy=()=>new Response('',{status:429,headers:{'retry-after':'7'}});
  const fetched=vi.fn().mockImplementationOnce(async()=>busy()).mockImplementation(async()=>glb());
  vi.stubGlobal('fetch',fetched);
  const phases:string[]=[],result=fetchModel(ref,undefined,p=>phases.push(p.phase));
  await vi.advanceTimersByTimeAsync(6900);
  expect(fetched).toHaveBeenCalledTimes(1);
  await vi.advanceTimersByTimeAsync(200);
  expect((await result).size).toBe(4);
  expect(fetched).toHaveBeenCalledTimes(2);
  expect(phases).toContain('wait');
  expect(retryDelay(new Headers({ratelimit:'"resolvers";r=0;t=42'}),0)).toBe(42000);
  expect(retryDelay(new Headers(),2)).toBe(8000);
  expect(retryDelay(new Headers({'retry-after':'9999'}),0)).toBe(300000);
});

const plant:LibraryRef={...ref,source:'polyhaven',id:'plant'};
const picture=(text:string)=>new Blob([new Uint8Array([0xff,0xd8]),text]);
const plantFiles=()=>({
  'gltf/1k/plant/plant_1k.gltf':new Blob([JSON.stringify({asset:{version:'2.0'},
    buffers:[{uri:'plant.bin',byteLength:6}],bufferViews:[{buffer:0,byteOffset:2,byteLength:4}],
    images:['leaf_diff','leaf_nor_gl','pot_diff','pot_rough'].map(n=>({uri:`textures/${n}_1k.jpg`,mimeType:'image/jpeg'})),
    textures:[0,1,2,3].map(source=>({source})),materials:[
      {name:'leaf',alphaMode:'BLEND',normalTexture:{index:1},pbrMetallicRoughness:{baseColorTexture:{index:0}}},
      {name:'stem',pbrMetallicRoughness:{baseColorTexture:{index:0}}},
      {name:'pot',pbrMetallicRoughness:{baseColorTexture:{index:2},metallicRoughnessTexture:{index:3}}},
      {name:'pot_glass',alphaMode:'BLEND',pbrMetallicRoughness:{baseColorTexture:{index:2}}}]})]),
  'gltf/1k/plant/plant.bin':new Blob([new Uint8Array([1,2,3,4,5,6])]),
  'jpg/1k/plant/leaf_diff_1k.jpg':picture('yaprak'),'jpg/1k/plant/leaf_opacity_1k.jpg':picture('biçim'),
  'jpg/1k/plant/pot_diff_1k.jpg':picture('saksı'),'jpg/1k/plant/pot_rough_1k.jpg':picture('pürüz'),
} as Record<string,Blob>);

it('Poly Haven dosyalarını saydamlığıyla tek GLB yapar',async()=>{
  const files=plantFiles(),asked:string[]=[];
  const glb=await packPolyHaven(plant,async url=>{
    const path=url.replace('https://dl.polyhaven.org/file/ph-assets/Models/','');
    asked.push(path);
    if(!files[path])throw new Error('yok',{cause:404});
    return files[path];
  },async(color,alpha)=>new Blob([color,await alpha.slice(2).text()]));
  const buffer=await glb.arrayBuffer(),view=new DataView(buffer),length=view.getUint32(12,true);
  expect([view.getUint32(0,true),view.getUint32(8,true)]).toEqual([0x46546c67,buffer.byteLength]);
  const json=JSON.parse(new TextDecoder().decode(new Uint8Array(buffer,20,length)));
  expect(json.buffers).toEqual([{byteLength:view.getUint32(20+length,true)}]);
  const bytes=(i:number)=>{const v=json.bufferViews[i];return new Uint8Array(buffer,28+length+v.byteOffset,v.byteLength);};
  expect([...bytes(0)]).toEqual([3,4,5,6]);
  const color=(i:number)=>new TextDecoder().decode(bytes(json.images[json.textures[json.materials[i].pbrMetallicRoughness.baseColorTexture.index].source].bufferView).slice(2));
  expect([0,1,2,3].map(color)).toEqual(['yaprakbiçim','yaprak','saksı','saksı']);
  expect(json.materials[0]).toMatchObject({alphaMode:'MASK',alphaCutoff:.5});
  expect(json.materials[2].pbrMetallicRoughness.metallicFactor).toBe(0);
  expect(json.materials[3]).toMatchObject({alphaMode:'BLEND',pbrMetallicRoughness:{baseColorFactor:[1,1,1,.25]}});
  // Unused files stay on the server and no address is left in the model.
  expect(asked.some(path=>path.includes('nor_gl'))).toBe(false);
  expect(JSON.stringify(json)).not.toContain('uri');
});

it('Poly Haven dosyası eksik veya yanlışsa modeli saklamaz',async()=>{
  vi.useFakeTimers({now:Date.now()+30000,toFake:['Date']});
  vi.stubGlobal('fetch',async()=>new Response('<html>'));
  await expect(fetchModel(plant)).rejects.toThrow('geçerli bir model');
  const files=plantFiles();
  vi.stubGlobal('fetch',async(url:string)=>/plant_1k|_diff_|rough|opacity/.test(url)?new Response(files[url.split('Models/')[1]]):new Response('',{status:404}));
  await expect(fetchModel(plant)).rejects.toThrow('bulunamadı');
  expect(stores.get('frexi-library-models')!.files.size).toBe(0);
});

it('kısa süreli sunucu hatasında yeniden dener',async()=>{
  vi.useFakeTimers({now:Date.now()+60000});
  const fetched=vi.fn().mockImplementationOnce(async()=>new Response('',{status:500})).mockImplementation(async()=>glb());
  vi.stubGlobal('fetch',fetched);
  const result=fetchModel(ref);
  await vi.advanceTimersByTimeAsync(1100);
  expect((await result).size).toBe(4);
  expect(fetched).toHaveBeenCalledTimes(2);
});

it('beklerken iptal edilebilir ve yanlış içeriği saklamaz',async()=>{
  // All requests share one pause, so start after the pause of the previous test.
  vi.useFakeTimers({now:Date.now()+120000});
  vi.stubGlobal('fetch',async()=>new Response('',{status:429,headers:{'retry-after':'1'}}));
  const controller=new AbortController(),waiting=fetchModel(ref,controller.signal,p=>{if(p.phase==='wait')controller.abort();});
  await expect(waiting).rejects.toMatchObject({name:'AbortError'});
  await vi.advanceTimersByTimeAsync(1100);
  vi.stubGlobal('fetch',async()=>new Response('<html>giriş</html>'));
  await expect(fetchModel(ref)).rejects.toThrow('geçerli bir model');
  expect(stores.get('frexi-library-models')!.files.size).toBe(0);
  vi.stubGlobal('fetch',async()=>{throw new TypeError('Failed to fetch');});
  await expect(fetchModel(ref)).rejects.toThrow('İnternet bağlantınızı');
});
