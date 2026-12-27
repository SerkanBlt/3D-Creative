import {pageAddress} from '../library/modelSites';
import {desktopView,invoke} from './desktopProjectFiles';

export interface SiteDownload{file:File;page?:string}
interface SharedBufferEvent extends Event{getBuffer():ArrayBuffer;additionalData:{name?:unknown;page?:unknown}}

// The desktop app shows model sites beside the scene and hands over the files downloaded there.
export function desktopSites(){
  const webView=desktopView();
  if(!webView)return;
  return {
    open:(url:string)=>invoke<null>(webView,'open_model_site',{url}),
    listen(receive:(download:SiteDownload)=>void){
      const read=(e:Event)=>{
        const event=e as SharedBufferEvent,buffer=event.getBuffer(),{name,page}=event.additionalData;
        // The file copies the bytes, so the memory shared with the desktop app can be freed.
        const file=new File([buffer],typeof name==='string'?name:'model');
        webView.releaseBuffer?.(buffer);
        let address:string|undefined;
        try{if(typeof page==='string')address=pageAddress(page);}catch{/* The model is still usable without its page. */}
        receive({file,page:address});
      };
      webView.addEventListener('sharedbufferreceived',read);
      return ()=>webView.removeEventListener('sharedbufferreceived',read);
    },
  };
}
