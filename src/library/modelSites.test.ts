import {expect,test} from 'vitest';
import {newProject,parseProject,serializeProject} from '../project/project';
import {creditText} from './credits';
import {mergeOrigins,modelSites,pageAddress,readOrigin,siteName} from './modelSites';

test('keeps only the page of a model address',()=>{
  expect(pageAddress(' https://sketchfab.com/3d-models/koltuk-1?token=gizli#download ')).toBe('https://sketchfab.com/3d-models/koltuk-1');
  expect(pageAddress('https://ad:sifre@poly.pizza/m/a')).toBe('https://poly.pizza/m/a');
  for(const bad of ['','sketchfab.com','http://poly.pizza/m/a','javascript:alert(1)'])expect(()=>pageAddress(bad)).toThrow('https://');
});
test('names known and other sites',()=>{
  expect(siteName('https://www.kenney.nl/assets/x')).toBe('Kenney');
  expect(siteName('https://www.ornek.com/x')).toBe('ornek.com');
  expect(modelSites.every(site=>site.url.startsWith('https://'))).toBe(true);
});
test('stores origins and lists each page once',()=>{
  const origin={url:'https://poly.pizza/m/a',title:'Koltuk'};
  expect(mergeOrigins([origin],undefined,[{...origin}])).toEqual([origin]);
  const project=newProject();
  const item={id:1,name:'Koltuk',x:0,y:0,z:0,w:1,d:1,h:1,a:0,color:'#ffffff',origins:[origin]};
  project.objects=[item,{...item,id:2}];
  const text=serializeProject(project),saved=JSON.parse(text) as {attributions:object[]};
  expect(saved.attributions).toEqual([expect.objectContaining({title:'Koltuk',dataset:'Poly Pizza',source:origin.url})]);
  expect(parseProject(text).objects[0].origins).toEqual([origin]);
  expect(creditText(project)).toContain('"Koltuk" · Poly Pizza\nLisans ve sahibi: https://poly.pizza/m/a');
});
test('rejects unusable origins',()=>{
  expect(()=>readOrigin({title:'a'})).toThrow('Geçersiz model kaynağı.');
  expect(()=>readOrigin({url:'javascript:alert(1)',title:'a'})).toThrow();
});
