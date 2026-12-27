// Rebuilds src/library/catalog.json from the metadata of the three Hugging Face sets and Poly Haven.
// node scripts/library-catalog.mjs
import {writeFile} from 'node:fs/promises';

const revisions={
  abo:['abo-glb','46f9e7acd0d07f0d032ba6e976185fc7512d116d'],
  scanned:['scanned-objects-glb','53801aee5c24031627a93ea4abd81aa8cb2018c6'],
  simready:['simready-glb','c8164c030c555b1fac02f4c4eebecb28e028d4d4'],
};
// The first match wins. Names of the source categories are in English and differ between the sets.
const groups=[
  ['Koltuk ve kanepe',/^(sofa|ottoman|bean bag chair)$/],
  ['Sandalye ve tabure',/^(chair|stool seating|stool|bench)$/],
  ['Masa',/^(table|desk|workstation)$/],
  ['Yatak',/^(bed|bed frame|headboard|mattress|bedding)$/],
  ['Dolap ve raf',/^(cabinet|shelf|shelve|dresser|storage rack|storage drawer|rack|clothes rack|bottle rack)$/],
  ['Halı',/^rug$/],
  ['Aydınlatma',/^(lamp|light|light fixture|lighting|home lighting and lamps|candle holder|pendant)$/],
  ['Ayna ve duvar süsü',/^(wall art|home mirror|mirror|picture frame|clock|pinboard|writing board)$/],
  ['Yastık ve tekstil',/^(pillow|curtain|blinds|blanket|furniture cover|placemat|drape)$/],
  ['Saksı ve dekorasyon',/^(planter|vase|artificial plant|sculpture|figurine|decor|prop)$/],
  ['Ev eşyası',/^(home|home furniture and decor|furniture|home bed and bath|household|appliance|refrigerator|toilet|sink|fauset|washBasin|electric fan|air conditioner|dehumidifier|humidifier|purifier|laundry hamper|basket|storage hook|freestanding shelter|outdoor living|climate)$/],
  ['Mutfak',/^(kitchen|kitchenware|dishware|dishware bowl|utensils?|saute fry pan|drinking cup|drink coaster|jar|bottle|bottles and cups|pump dispenser)$/],
  ['Yiyecek ve içecek',/^food/],
  ['Elektronik',/^(electronics|consumer electronics|computer|computer add on|monitor|tv|phone|screen|device|flat screen display mount|multiport hub|electronic|portable electronic|ce accessory|wireless accessory|cellular|battery|sound and|mouse pad|video|media$)/i],
  ['Oyuncak ve oyun',/^(toy|board game)$/],
  ['Ayakkabı, giyim ve çanta',/^(shoe|clothing|bag|handbag|clogs|carrying case|case$|jewelry|accessory$)/],
  ['Spor',/^(sporting goods|exercise mat|fitness bench|rowing machine)$/],
  ['Sağlık ve bakım',/^(health|professional healthcare|medic|bodyPart|instrument$|syringe|needle|iv$|blood|bandage|xray|ct$|anesthesia|ultrasound|cannulae|catheter|defibrillator|facemask|mask|hemodialysis|lung|oximeter|stethoscope|thermometer|warmer|wheelChair|body positioner|disinfectant|sanitary|biss|baby gear)/i],
  ['Kutu ve ambalaj',/^(box|crate|container|pallet$|drum|pail|bucket|tape|paperbag|pack$|storage|ibcTank|bin$|tray|unit)/],
  ['El aletleri ve atölye',/^(handTool|powerTool|serviceTool|testingTool|tireTool|tools?$|equipment|paint|workshop|ladder|stapler|screw|measurement|hardware|laser)/],
  ['Araç parçaları',/^(engine|suspension|vehicle|interiorPart|drivetrain|coolingSystem|fuelSystem|brakeSystem|electricalSystem|steering|exhaust|airSystem|wheelAssembly|carFrame|headlight|auto accessory|digitalSystem)/],
  ['Taşıma ve depo',/^(trolley|cart$|handTruck|palletJack|tiltTruck|utility cart wagon|conveyor|warehouse|hopper|ramp|robot|factory|machine)/],
  ['Güvenlik ve tabela',/^(sign|safety|ppe|fire|barrier|security|detector)/],
  ['Temizlik',/^(cleaning|janitorial supply|trash|waste|consumable)/],
  ['Ofis ve kırtasiye',/^(stationery|stationary|office products|paper|file folder|book|magazines)/],
  ['Yapı ve tesisat',/^(structure|fixture|building material|construction|hvac|ventilation|pipe|pump$|wire|socket|electrical$|panel|power$|drainage|water|scaffold|rail|extrusion|modular|facility|environment|electronic cable|grid)/],
];
// Poly Haven describes a model with a path such as Furniture/Seating/Stools & Bar Seating.
const paths=[
  ['Koltuk ve kanepe',/^Furniture.*(Sofas|Ottomans)/],['Sandalye ve tabure',/^Furniture\/Seating/],['Masa',/^Furniture\/Tables/],['Yatak',/^Furniture\/Beds/],
  ['Dolap ve raf',/^Furniture/],['Aydınlatma',/^Lighting/],['Yastık ve tekstil',/Cushions/],['Ayna ve duvar süsü',/Wall Decor|Clocks & Timepieces/],
  ['Saksı ve dekorasyon',/^Decor|Planter|Potted Plants/],['Bitki ve doğa',/^Nature/],
  ['Yiyecek ve içecek',/^Food.*(Produce|Prepared|Packaged)/],['Mutfak',/^Food|Kettles/],['Ev eşyası',/Home Appliances|Baskets|Buckets/],['Elektronik',/^Electronics/],
  ['Spor',/^Leisure\/Sports/],['Oyuncak ve oyun',/^Leisure\/Games/],['Sağlık ve bakım',/Medical/],['Ayakkabı, giyim ve çanta',/^Apparel/],
  ['Güvenlik ve tabela',/Traffic & Safety|Surveillance/],['Temizlik',/Cleaning|Trash|Waste/],['Kutu ve ambalaj',/^Containers/],['El aletleri ve atölye',/^Tools/],
  ['Ofis ve kırtasiye',/^Office/],['Araç parçaları',/^Vehicles.*Parts/],['Yapı ve tesisat',/^(Architecture|Industrial)/],
];
const other='Diğer',titles=[...groups.map(([title])=>title),'Bitki ve doğa',other];
const group=category=>groups.find(([,pattern])=>pattern.test(category))?.[0]??other;
// Lighter copies keep rooms with many models responsive. Files above the import limit are left out.
const comfortable=300000,importLimit=4000000;
const readable=id=>{
  const text=id.replace(/_/g,' ').replace(/([a-z])([A-Z])/g,'$1 $2').toLowerCase();
  return text[0].toUpperCase()+text.slice(1);
};

const brands=[],brandIds=new Map(),sources={};
const brandId=name=>{
  const brand=name?.trim();
  if(!brand)return -1;
  // Spellings such as adidas and Adidas belong together.
  const key=brand.toLowerCase();
  if(!brandIds.has(key))brandIds.set(key,brands.push(brand)-1);
  return brandIds.get(key);
};
for(const [source,[repo,revision]] of Object.entries(revisions)){
  const response=await fetch(`https://huggingface.co/datasets/codepawl/${repo}/resolve/${revision}/metadata.jsonl`);
  if(!response.ok)throw Error(repo+' '+response.status);
  const rows=(await response.text()).trim().split('\n').map(line=>JSON.parse(line));
  const items=[];
  for(const row of rows){
    const id=row.id??row.asset,path=source==='simready'?`glb/${id}.glb`:`objects/${id}/${id}.glb`;
    if((row.file??row.glb)!==path)throw Error('Unexpected path for '+id);
    let {triangles}=row,lod=0;
    if(triangles>comfortable&&row.lods){
      const index=row.lods.findIndex(l=>l.triangles<=comfortable);
      lod=index<0?row.lods.length:index+1;
      triangles=row.lods[lod-1].triangles;
      if(row.lods[lod-1].file!==`lods/${id}/${id}_lod${lod}.glb`)throw Error('Unexpected lod path for '+id);
    }
    if(triangles>importLimit)continue;
    const category=group(row.product_type??row.category);
    items.push([id,(row.name??readable(id)).slice(0,100),titles.indexOf(category),brandId(row.brand),triangles,...(lod?[lod]:[])]);
  }
  sources[source]={revision,items};
  console.log(source,items.length,'of',rows.length);
}
// Only this script calls the API of Poly Haven. The app downloads the files listed here directly.
const headers={'user-agent':'Frexi'};
const read=async url=>{
  for(let attempt=0;;attempt++){
    const response=await fetch(url,{headers});
    if(response.ok)return response.json();
    if(attempt===4)throw Error(url+' '+response.status);
    await new Promise(done=>setTimeout(done,1000*2**attempt));
  }
};
// An item is at most 10 m long. Heavy trees would also take too long to download and open.
const maxLength=10000,maxDownload=50e6;
const assets=await read('https://api.polyhaven.com/assets?t=models'),ids=Object.keys(assets).sort(),items=[];
const root='https://dl.polyhaven.org/file/ph-assets/Models/';
let next=0;
await Promise.all(Array.from({length:8},async()=>{
  while(next<ids.length){
    const id=ids[next++],asset=assets[id];
    if(Math.max(...asset.dimensions)>maxLength)continue;
    const file=(await read('https://api.polyhaven.com/files/'+id)).gltf?.['1k']?.gltf;
    if(!file)continue;
    // The app builds these addresses itself. Geometry is the same at every resolution.
    if(file.url!==root+`gltf/1k/${id}/${id}_1k.gltf`)throw Error('Unexpected path for '+id);
    for(const [path,{url}] of Object.entries(file.include)){
      const name=path.split('/').pop(),type=name.split('.').pop();
      if(type==='bin'?!url.endsWith(`/${id}/${name}`):url!==root+type+`/1k/${id}/${name}`)throw Error('Unexpected path for '+id+': '+path);
    }
    const gltf=await read(file.url);
    let triangles=0;
    const visit=i=>{
      const {mesh,children=[]}=gltf.nodes[i];
      if(mesh!==undefined)for(const p of gltf.meshes[mesh].primitives)triangles+=gltf.accessors[p.indices??p.attributes.POSITION].count/3;
      children.forEach(visit);
    };
    gltf.scenes[gltf.scene??0].nodes.forEach(visit);
    const size=Object.values(file.include).reduce((sum,f)=>sum+f.size,file.size);
    if(triangles>importLimit||size>maxDownload)continue;
    if(!/^[0-9a-f]{40}$/.test(asset.files_hash))throw Error('Unexpected hash for '+id);
    const category=paths.find(([,pattern])=>pattern.test(asset.category??''))?.[0]??other;
    items.push([id,asset.name.slice(0,100),titles.indexOf(category),-1,triangles,0,asset.files_hash]);
  }
}));
items.sort((a,b)=>a[1].localeCompare(b[1],'en'));
sources.polyhaven={items};
console.log('polyhaven',items.length,'of',ids.length);
const count=titles.map((title,i)=>title+' '+Object.values(sources).reduce((n,s)=>n+s.items.filter(row=>row[2]===i).length,0));
console.log(count.join(' | '));
await writeFile(new URL('../src/library/catalog.json',import.meta.url),JSON.stringify({categories:titles,brands,sources})+'\n');
