import { errorText } from './messages';
import {useRef,useState,type ChangeEvent} from 'react';
import {IconButton} from './IconButton';
import type {importModel} from '../scene/importModel';

export function ModelImport({add,full}:{add:(model:Awaited<ReturnType<typeof importModel>>['model'],notice?:string)=>void;full:boolean}){
  const ref=useRef<HTMLInputElement>(null),folder=useRef<HTMLInputElement>(null);
  // A glTF waits here until its missing files are selected.
  const waiting=useRef<{main:File;files:File[]}>(undefined);
  const [busy,setBusy]=useState(false),[error,setError]=useState(''),[incomplete,setIncomplete]=useState(false);
  const [simplify,setSimplify]=useState(()=>localStorage.getItem('import-simplify')!=='false');
  async function load(e:ChangeEvent<HTMLInputElement>){
    const input=e.currentTarget,picked=[...input.files??[]],folderPicked=input===folder.current;
    if(!picked.length)return;
    input.value='';
    setError('');setIncomplete(false);setBusy(true);
    try{
      const [{importModel},{MissingFiles,isModelFile}]=await Promise.all([import('../scene/importModel'),import('../scene/modelFiles')]);
      const models=folderPicked?[]:picked.filter(isModelFile);
      if(models.length>1)throw Error('Tek seferde bir model seçin.');
      const previous=models.length?undefined:waiting.current;
      const main=models[0]??previous?.main;
      if(!main)throw Error('GLB, glTF, OBJ veya STL seçin.');
      const files=[...previous?.files??[],...picked];
      waiting.current=undefined;
      try{
        const {model,triangles,pieces}=await importModel(main,files,simplify);
        const count=(n:number)=>n.toLocaleString('tr-TR');
        const notice=[triangles.after<triangles.before&&'Model sadeleştirildi: '+count(triangles.before)+' → '+count(triangles.after)+' üçgen',
          pieces.after<pieces.before&&'Küçük parçalar birleştirildi: '+count(pieces.before)+' → '+count(pieces.after)+' parça'].filter(Boolean).join(' · ');
        if(input.isConnected)add(model,notice||undefined);
      }catch(err){
        if(err instanceof MissingFiles){waiting.current={main,files};setIncomplete(true);}
        throw err;
      }
    }catch(err){setError(errorText(err,'Model okunamadı. Dosya bozuk veya desteklenmiyor.'));}
    finally{setBusy(false);}
  }
  return <>
    <IconButton label="3D model içe aktar" title="3D model içe aktar · GLB, glTF, OBJ, STL. glTF için .bin ve doku dosyalarını birlikte seçin." icon="importModel"
      loading={busy} disabled={busy||full} onClick={()=>ref.current?.click()}/>
    <input hidden multiple ref={ref} type="file" aria-label="3D model dosyası" onChange={load}
      accept=".glb,.gltf,.obj,.stl,.bin,.png,.jpg,.jpeg,.webp,.avif,.ktx2"/>
    <input hidden ref={folder} type="file" webkitdirectory="" aria-label="Model klasörü" onChange={load}/>
    <label className="import-option" title="1 milyon üçgenden büyük modelleri görünümü koruyarak küçültür. Tam ayrıntı için kapatın.">
      <input type="checkbox" checked={simplify} disabled={busy} onChange={e=>{
        setSimplify(e.target.checked);
        localStorage.setItem('import-simplify',String(e.target.checked));
      }}/>
      Ağır modelleri sadeleştir
    </label>
    {error&&<p className="message scene-error" role="alert">{error}
      {incomplete&&<button type="button" className="message-action" disabled={busy||full} onClick={()=>folder.current?.click()}>Model klasörünü seç</button>}
    </p>}
  </>;
}
