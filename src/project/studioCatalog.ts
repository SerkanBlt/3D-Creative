import type {Furniture} from './schema';
import {migrateProject,newProject} from './project';
import {decodeTextures} from './modelTextures';

function access<T>(write:boolean,request:(store:IDBObjectStore)=>IDBRequest<T>){
  return new Promise<T>((resolve,reject)=>{
    const db=indexedDB.open('daire-material-studio',1);
    db.onupgradeneeded=()=>db.result.createObjectStore('models');
    db.onerror=()=>reject(db.error);
    db.onsuccess=()=>{
      const tx=db.result.transaction('models',write?'readwrite':'readonly');
      const result=request(tx.objectStore('models'));
      tx.oncomplete=()=>resolve(result.result);
      tx.onabort=()=>reject(tx.error);
      db.result.close();
    };
  });
}
export const catalogNames=async()=>(await access(false,s=>s.getAllKeys())).map(String);
export const removeModel=(name:string)=>access(true,s=>s.delete(name));
export function storeModel(item:Furniture){
  const copy=template(item);
  return access(true,s=>s.put(copy,copy.name));
}
export function template(item:Furniture):Furniture{
  return {...item,id:1,x:0,y:0,z:0,a:0,hidden:false,locked:false,cabinetOpen:false,cabinetLeaves:undefined,applianceLeaves:undefined};
}
export async function loadModel(name:string){
  const raw=await access(false,s=>s.get(name));
  if(!raw)throw Error('Malzeme bulunamadı.');
  const item=migrateProject({...newProject(),objects:[raw]}).objects[0];
  await decodeTextures([item.asset]);
  const {id,x,y,z,a,...fields}=item;
  return fields;
}
