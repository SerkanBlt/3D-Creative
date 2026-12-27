import {useRef,type ChangeEvent} from 'react';
import {IconButton} from './IconButton';
import type {ImportOptions,ModelImports} from './useModelImport';

export function ModelImport({imports:{busy,error,incomplete,simplify,load,changeSimplify},full,options}:
  {imports:ModelImports;full:boolean;options?:()=>ImportOptions}){
  const ref=useRef<HTMLInputElement>(null),folder=useRef<HTMLInputElement>(null);
  function pick(e:ChangeEvent<HTMLInputElement>){
    const input=e.currentTarget,picked=[...input.files??[]];
    if(!picked.length)return;
    input.value='';
    void load(picked,{...options?.(),folder:input===folder.current});
  }
  return <>
    <IconButton label="3D model içe aktar" title="3D model içe aktar · GLB, glTF, OBJ, STL, ZIP. glTF için .bin ve doku dosyalarını birlikte seçin." icon="importModel"
      loading={busy} disabled={busy||full} onClick={()=>ref.current?.click()}/>
    <input hidden multiple ref={ref} type="file" aria-label="3D model dosyası" onChange={pick}
      accept=".glb,.gltf,.obj,.stl,.zip,.bin,.png,.jpg,.jpeg,.webp,.avif,.ktx2"/>
    <input hidden ref={folder} type="file" webkitdirectory="" aria-label="Model klasörü" onChange={pick}/>
    <label className="import-option" title="1 milyon üçgenden büyük modelleri görünümü koruyarak küçültür. Tam ayrıntı için kapatın.">
      <input type="checkbox" checked={simplify} disabled={busy} onChange={e=>changeSimplify(e.target.checked)}/>
      Ağır modelleri sadeleştir
    </label>
    {error&&<p className="message scene-error" role="alert">{error}
      {incomplete&&<button type="button" className="message-action" disabled={busy||full} onClick={()=>folder.current?.click()}>Model klasörünü seç</button>}
    </p>}
  </>;
}
