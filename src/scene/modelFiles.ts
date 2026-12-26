export const maxGltfBytes=256*1024*1024;
export const isModelFile=(file:File)=>/\.(glb|gltf|obj|stl)$/i.test(file.name);

// Show the name as it appears on disk rather than its URL encoding.
function readable(uri:string){
  try{return decodeURIComponent(uri);}catch{return uri;}
}
export class MissingFiles extends Error{
  constructor(files:string[]){
    files=files.map(readable);
    super('Eksik dosyalar: '+files.slice(0,3).join(', ')+(files.length>3?' ve '+(files.length-3)+' dosya daha':'')+'.');
  }
}

const filePath=(file:File)=>(file.webkitRelativePath||file.name).toLowerCase();
function normalize(uri:string){
  const path=readable(uri.replace(/[?#].*$/,''));
  const segments:string[]=[];
  // An absolute address cannot be fetched, but its file may have been downloaded beside the model.
  for(const part of (/^[a-z][a-z\d+.-]*:/i.test(path)?path.slice(path.lastIndexOf('/')+1):path).replace(/\\/g,'/').split('/')){
    if(part==='..')segments.pop();
    else if(part&&part!=='.')segments.push(part);
  }
  return segments.join('/').toLowerCase();
}

// File pickers hide folders, so prefer the full path but accept a unique file name.
export function findResource(uri:string,main:File,files:File[]):File|undefined{
  const copy=main.webkitRelativePath?main:files.find(f=>f.webkitRelativePath&&f.name===main.name&&f.size===main.size);
  const folder=copy?filePath(copy).split('/').slice(0,-1).join('/')+'/':'';
  const path=normalize(folder+uri),relative=normalize(uri);
  const exact=!/^[a-z][a-z\d+.-]*:/i.test(uri)&&files.find(f=>filePath(f)===path);
  if(exact)return exact;
  const nested=files.filter(f=>('/'+filePath(f)).endsWith('/'+relative)).sort((a,b)=>filePath(a).length-filePath(b).length);
  if(nested.length)return nested[0];
  const name=relative.split('/').pop();
  const named=files.filter(f=>f.name.toLowerCase()===name);
  return named.length===1?named[0]:undefined;
}
