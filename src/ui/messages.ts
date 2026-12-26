// The browser's own dialogs, form hints and error texts are replaced by these.
function open(message:string,confirm:string,value?:string){
  const dialog=document.createElement('dialog'),form=document.createElement('form'),label=document.createElement('label');
  const actions=document.createElement('div'),cancel=document.createElement('button'),accept=document.createElement('button');
  dialog.className='save-dialog app-dialog';
  dialog.setAttribute('aria-label',message);
  label.textContent=message;
  const input=value===undefined?undefined:document.createElement('input');
  if(input){input.value=value!;input.required=true;input.maxLength=100;label.append(input);}
  actions.className='actions';
  cancel.type='button';cancel.textContent='Vazgeç';
  accept.type='submit';accept.className='primary';accept.textContent=confirm;
  actions.append(cancel,accept);form.append(label,actions);dialog.append(form);
  return new Promise<string|undefined>(resolve=>{
    const focused=document.activeElement;
    let result:string|undefined;
    cancel.onclick=()=>dialog.close();
    form.onsubmit=e=>{e.preventDefault();result=input?.value.trim()??'';dialog.close();};
    // Scene shortcuts must not react to keys typed here.
    for(const type of ['keydown','keyup'])dialog.addEventListener(type,e=>e.stopPropagation());
    dialog.onclose=()=>{
      dialog.remove();
      if(focused instanceof HTMLElement)focused.focus();
      resolve(result);
    };
    document.body.append(dialog);
    dialog.showModal();
    if(input)input.select();else accept.focus();
  });
}
export const askConfirm=async(message:string,confirm='Devam et')=>await open(message,confirm)!==undefined;
export const askText=(message:string,value:string)=>open(message,'Tamam',value);

// Errors written for users pass through. Browser and library errors are technical and in English.
export function errorText(cause:unknown,fallback:string){
  if(typeof cause==='string')cause=new Error(cause);
  if(!(cause instanceof Error)||!cause.message)return fallback;
  // The app's own subclasses may quote file names in any language.
  const technical=cause instanceof DOMException||[TypeError,SyntaxError,RangeError,ReferenceError,URIError].some(type=>cause instanceof type)||
    cause.constructor===Error&&/^THREE\.|\b(the|is|are|not|no|of|to|for|with|failed|invalid|error|unexpected|cannot|could|unsupported|unknown|missing|undefined|malformed|must)\b/i.test(cause.message);
  return technical?fallback:cause.message;
}

type Field=HTMLInputElement|HTMLSelectElement|HTMLTextAreaElement;
function hint(field:Field){
  const {validity:v}=field,{min='',max='',step=''}=field as Partial<HTMLInputElement>;
  const number=(value:string)=>Number(value).toLocaleString('tr-TR',{maximumFractionDigits:6});
  if(v.badInput)return 'Geçerli bir sayı girin.';
  if(v.valueMissing)return 'Bu alanı doldurun.';
  if(v.rangeUnderflow)return 'En az '+number(min)+' girin.';
  if(v.rangeOverflow)return 'En fazla '+number(max)+' girin.';
  if(v.stepMismatch&&(step===''||step==='1'))return 'Tam sayı girin.';
  return 'Geçerli bir değer girin.';
}
let current:(()=>void)|undefined;
export function replaceFieldMessages(){
  document.addEventListener('invalid',e=>{
    e.preventDefault();
    const field=e.target as Field;
    // The browser reports every invalid field in order. Show the first one.
    if(field.form?.querySelector(':is(input,select,textarea):invalid')!==field&&field.form)return;
    current?.();
    const note=document.createElement('p'),box=field.getBoundingClientRect();
    note.className='message field-message';
    note.setAttribute('role','alert');
    note.textContent=hint(field);
    (field.closest('dialog')??document.fullscreenElement??document.body).append(note);
    // Dialogs may be transformed, so measure where the note landed before moving it.
    const origin=note.getBoundingClientRect();
    note.style.left=Math.max(8,Math.min(box.left,innerWidth-origin.width-8))-origin.left+'px';
    note.style.top=(box.bottom+origin.height+8>innerHeight?box.top-origin.height-4:box.bottom+4)-origin.top+'px';
    const timer=setTimeout(()=>current?.(),5000);
    const close=()=>{
      clearTimeout(timer);note.remove();current=undefined;
      field.removeEventListener('input',close);field.removeEventListener('blur',close);
    };
    current=close;
    field.focus();
    field.addEventListener('input',close);field.addEventListener('blur',close);
  },true);
}
