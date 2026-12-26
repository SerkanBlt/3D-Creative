import {expect,it} from 'vitest';
import {errorText} from './messages';
import {MissingFiles} from '../scene/modelFiles';

it('kullanıcı mesajlarını geçirir, tarayıcı ve kütüphane hatalarını çevirir',()=>{
  const text=(e:unknown)=>errorText(e,'Yedek.');
  for(const message of ['Model dokusu okunamadı.','GLB, glTF, OBJ veya STL seçin.','Model verisi 192 MB sınırını aşıyor.'])expect(text(Error(message))).toBe(message);
  expect(text(new MissingFiles(['a.bin']))).toBe('Eksik dosyalar: a.bin.');
  for(const error of [new SyntaxError('Beklenmeyen'),new TypeError('x'),Error('THREE.GLTFLoader: Unsupported asset.'),Error('Failed to load buffer'),Error('')])
    expect(text(error)).toBe('Yedek.');
});
