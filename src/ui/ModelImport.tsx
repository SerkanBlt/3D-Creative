import {useRef,useState} from 'react';
import {IconButton} from './IconButton';
import type {importModel} from '../scene/importModel';

export function ModelImport({add,full}:{add:(model:Awaited<ReturnType<typeof importModel>>)=>void;full:boolean}){
  const ref=useRef<HTMLInputElement>(null);
  const [busy,setBusy]=useState(false),[error,setError]=useState('');
  return <>
    <IconButton label="3D model içe aktar" title="3D model içe aktar · GLB, gömülü glTF, OBJ, STL" icon="importModel"
      loading={busy} disabled={busy||full} onClick={()=>ref.current?.click()}/>
    <input hidden ref={ref} type="file" aria-label="3D model dosyası" accept=".glb,.gltf,.obj,.stl" onChange={async e=>{
      const input=e.currentTarget,file=input.files?.[0];
      if(!file)return;
      input.value='';
      setError('');setBusy(true);
      try{
        const {importModel}=await import('../scene/importModel');
        const model=await importModel(file);
        if(input.isConnected)add(model);
      }catch(err){setError(err instanceof Error?err.message:'Model okunamadı.');}
      finally{setBusy(false);}
    }}/>
    {error&&<p className="message scene-error" role="alert">{error}</p>}
  </>;
}
