import {afterEach,expect,test,vi} from 'vitest';
import {siteAddress,userSites,withSite} from './userSites';

afterEach(()=>vi.unstubAllGlobals());

test('accepts only public https addresses',()=>{
  expect(siteAddress(' ornek.com/a?b=1 ')).toBe('https://ornek.com/a?b=1');
  expect(siteAddress('https://ad:sifre@ornek.com')).toBe('https://ornek.com/');
  for(const bad of ['','http://ornek.com','javascript:alert(1)','file:///C:/a','localhost','https://ornek.com:8443','iki kelime'])
    expect(()=>siteAddress(bad),bad).toThrow('https://');
});
test('adds, edits and refuses repeated sites',()=>{
  const one=withSite([],'','https://www.ornek.com');
  expect(one).toEqual([{name:'ornek.com',url:'https://www.ornek.com/'}]);
  expect(()=>withSite(one,'x','www.ornek.com')).toThrow('listede var');
  expect(()=>withSite(one,'x','https://poly.pizza/')).toThrow('listede var');
  expect(withSite(one,'Yeni','www.ornek.com',one[0].url)).toEqual([{name:'Yeni',url:'https://www.ornek.com/'}]);
  const many=Array.from({length:50},(_,i)=>({name:'a',url:`https://a${i}.com/`}));
  expect(()=>withSite(many,'','b.com')).toThrow('En fazla 50');
});
test('ignores damaged saved sites',()=>{
  const read=(text:string|null)=>{vi.stubGlobal('localStorage',{getItem:()=>text});return userSites();};
  expect(read(null)).toEqual([]);
  expect(read('{')).toEqual([]);
  expect(read('{"a":1}')).toEqual([]);
  expect(read(JSON.stringify([null,{name:'a',url:'javascript:alert(1)'},{name:'b',url:'https://b.com/'}]))).toEqual([{name:'b',url:'https://b.com/'}]);
});
