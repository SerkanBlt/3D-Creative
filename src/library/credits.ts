import type {Project} from '../project/schema';
import {cacheKey,modelUrl,sources,type LibraryRef} from './sources';

export const reencoded='CodePawl tarafından yeniden kodlandı';

// Every library model used in the project, including parts taken into other items.
export function usedModels(project:Project):LibraryRef[]{
  const refs=project.objects.flatMap(item=>[...item.library?[item.library]:[],...item.credits??[]]);
  return [...new Map(refs.map(ref=>[cacheKey(ref),ref])).values()];
}
const resized='Frexi dokuları ve geometriyi küçültmüş olabilir.';
export const attributions=(project:Project)=>usedModels(project).map(ref=>{
  const {author,dataset,url,license}=sources[ref.source],own=ref.source==='polyhaven';
  // The page of a Poly Haven model names its artist.
  return {title:ref.title,author,dataset,source:own?'https://polyhaven.com/a/'+encodeURIComponent(ref.id):url,
    file:modelUrl(ref),license:license.name,licenseUrl:license.url,changes:own?resized:reencoded+'. '+resized};
});
export const creditText=(project:Project)=>['Bu sahnede kullanılan 3D modeller','',
  ...attributions(project).map(a=>`"${a.title}" · ${a.author} (${a.dataset})\nLisans: ${a.license}, ${a.licenseUrl}\nKaynak: ${a.source}\nDosya: ${a.file}\nDeğişiklik: ${a.changes}\n`)].join('\n');
