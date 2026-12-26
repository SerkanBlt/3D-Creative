import {migrateProject,parseProject} from './project';
import {decodeTextures} from './modelTextures';

export async function readProject(file:File){
  const project=await readDocument(file);
  await decodeTextures(project.objects.map(item=>item.asset));
  return project;
}

// For small plans a worker startup costs more than parsing the document.
// Large files are read and parsed off the UI thread before one atomic open.
async function readDocument(file:File){
  if(file.size<512*1024 || typeof Worker==='undefined')return parseProject(await file.text());
  let worker:Worker|undefined;
  try{
    worker=new Worker(new URL('./readProject.worker.ts',import.meta.url),{type:'module'});
    const task=worker;
    const result=await new Promise<{data?:unknown;error?:string}>((resolve,reject)=>{
      task.onmessage=e=>resolve(e.data);
      task.onerror=e=>{e.preventDefault();reject(e);};
      task.onmessageerror=reject;
      task.postMessage(file);
    }).catch(()=>null);
    if(!result)return parseProject(await file.text());
    if(result.error)throw Error(result.error);
    return migrateProject(result.data);
  }catch(e){
    if(!worker)return parseProject(await file.text());
    throw e;
  }finally{worker?.terminate();}
}
