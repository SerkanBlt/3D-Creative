import type {Project} from '../project/schema';
import {cacheKey,modelUrl,sources,type LibraryRef} from './sources';

export const license={name:'CC BY 4.0',url:'https://creativecommons.org/licenses/by/4.0/'};
export const reencoded='CodePawl tarafından yeniden kodlandı';

// Every library model used in the project, including parts taken into other items.
export function usedModels(project:Project):LibraryRef[]{
  const refs=project.objects.flatMap(item=>[...item.library?[item.library]:[],...item.credits??[]]);
  return [...new Map(refs.map(ref=>[cacheKey(ref),ref])).values()];
}
export const attributions=(project:Project)=>usedModels(project).map(ref=>({
  title:ref.title,author:sources[ref.source].author,dataset:sources[ref.source].dataset,source:sources[ref.source].url,
  file:modelUrl(ref),license:license.name,licenseUrl:license.url,changes:reencoded+'. Frexi dokuları ve geometriyi küçültmüş olabilir.',
}));
export const creditText=(project:Project)=>['Bu sahnede kullanılan 3D modeller','',
  ...attributions(project).map(a=>`"${a.title}" · ${a.author} (${a.dataset})\nLisans: ${a.license}, ${a.licenseUrl}\nKaynak: ${a.source}\nDosya: ${a.file}\nDeğişiklik: ${a.changes}\n`)].join('\n');
