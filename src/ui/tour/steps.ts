import type { IconName } from '../IconButton';
import targets from './targets.json';
import hero from './hero.jpg';
import workspace from './workspace.jpg';
import catalog from './catalog.jpg';
import contents from './contents.jpg';
import editing from './editing.jpg';
import measure from './measure.jpg';
import studio from './studio.jpg';
import motion from './motion.jpg';
import flight from './flight.jpg';
import realistic from './realistic.jpg';
import bake from './bake.jpg';
import photo from './photo.jpg';

// scripts/tour-images.mjs creates the pictures and targets.json.
const images = { hero, workspace, catalog, contents, editing, measure, studio, motion, flight, realistic, bake, photo };
export type Preview = keyof typeof images;
export const previewImage = (name: Preview) => images[name];
export const previewTarget = (name: keyof typeof targets) => targets[name];

interface TourStep {
  title: string;
  detail: string;
  icon: IconName;
  preview: Preview;
  target?: keyof typeof targets;
}

export const tourSteps: TourStep[] = [
  { title: 'Frexi’ye hoş geldin', detail: 'Daireni çiz, döşe ve ışığıyla birlikte 3D olarak gör. Bu görüntü Frexi’nin ışın izlemeli render çıktısıdır.', icon: 'cube', preview: 'hero' },
  { title: 'Projeni aç ve kaydet', detail: 'Boş bir sahneyle başla veya proje dosyanı aç. Kaydet aynı dosyaya yazar, Farklı Kaydet yeni bir kopya oluşturur. Son düğme sağ paneli gizler.', icon: 'folder', preview: 'workspace', target: 'files' },
  { title: '2D Plan ve 3D Orbit', detail: 'Yerleşimi üstten incele veya sahnenin etrafında dön. Sol tuş döndürür, sağ tuş kaydırır, tekerlek yakınlaştırır. Ortala sahneyi yeniden kadraja alır.', icon: 'plan', preview: 'workspace', target: 'views' },
  { title: 'Kataloglar', detail: 'Yeni Malzeme panelinden duvar, zemin, kapı ve pencere ekle. Mobilya, beyaz eşya ve banyo öğelerini ara, sonra sahneye sürükle.', icon: 'furniture', preview: 'catalog', target: 'catalog' },
  { title: 'Kendi 3D modelini ekle', detail: 'GLB, glTF, OBJ ve STL dosyalarını içe aktar. Dokular ve köşe renkleri korunur. Çok ağır modeller istersen otomatik sadeleştirilir.', icon: 'importModel', preview: 'catalog', target: 'import' },
  { title: 'Sahne İçeriği', detail: 'Sahnedeki her öğeyi listede bul. Seçtiğin öğeye kamera yaklaşır. Göz simgesi öğeyi gizler, kilit simgesi yerinde tutar.', icon: 'sceneList', preview: 'contents', target: 'contents' },
  { title: 'Düzenle', detail: 'Taşı ve Dönüştür araçlarıyla öğeyi sahnede sürükle. Kesin ölçü, renk ve kaplama için sağ paneli kullan. Shift ile birden çok öğe seçebilirsin.', icon: 'transform', preview: 'editing', target: 'editing' },
  { title: 'Ölçüm', detail: 'İki noktaya tıkla, aradaki mesafe sahnede görünsün. Esc ölçümü temizler.', icon: 'measure', preview: 'measure', target: 'measure' },
  { title: 'Material Studio', detail: 'Bir öğeyi parçalarına kadar düzenle. Köşe, kenar ve yüzleri değiştir, kaplama görseli yükle ve sonucu kataloğa kaydet.', icon: 'studio', preview: 'studio' },
  { title: 'Animasyon', detail: 'Öğeye zaman çizelgesinde hareket noktaları ekle. Konum, dönüş ve ölçü bu noktalar arasında değişir.', icon: 'animation', preview: 'motion', target: 'motion' },
  { title: 'Uçuş', detail: 'Daireyi göz hizasından gez, kapıları çift tıklayarak aç. Uçuş düğmesinin altındaki simge otomatik turu başlatır. Rotanı kaydedip yeniden oynatabilirsin.', icon: 'flight', preview: 'flight', target: 'flight' },
  { title: 'Render modları', detail: 'Wireframe, Solid ve Realistic arasında geç. Realistic kaplamaları, yumuşak ışığı ve yansımaları gösterir.', icon: 'realistic', preview: 'realistic', target: 'levels' },
  { title: 'WebGPU Bake', detail: 'Işığın odalardaki yayılımını bir kez hesaplar, sonra sahnede akıcı biçimde gezersin. WebGPU destekli bir ekran kartı gerekir.', icon: 'webgpu', preview: 'bake', target: 'bake' },
  { title: 'Photorealistic çıktı', detail: 'Ortamı, pozlamayı ve örnek sayısını seç. Işın izlemeli görüntüyü 4K’ya kadar PNG veya EXR olarak indir.', icon: 'photorealistic', preview: 'photo', target: 'photo' },
  { title: 'Tasarlamaya hazırsın', detail: 'Sahne odaktayken 1–7 tuşları araçları sırayla açar. Ctrl+Z geri alır, Ctrl+C ve Ctrl+V öğeleri çoğaltır. Bu turu Frexi logosunun yanındaki bilgi simgesinden yeniden açabilirsin.', icon: 'apply', preview: 'hero' },
];
