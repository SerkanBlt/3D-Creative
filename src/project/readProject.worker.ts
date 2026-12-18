self.onmessage=async({data}:MessageEvent<File>)=>{
  try{
    const text=await data.text();
    self.postMessage({data:JSON.parse(text.replace(/^\uFEFF/,''))});
  }catch{self.postMessage({error:'Geçersiz proje JSON dosyası.'});}
};
export {};
