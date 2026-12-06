import type { IconName } from '../IconButton';
import targets from './targets.json';
import workspace from './workspace.jpg';
import catalog from './catalog.jpg';
import contents from './contents.jpg';
import editing from './editing.jpg';
import flight from './flight.jpg';

const images = { workspace, catalog, contents, editing, flight };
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
  { title: '3D Daire Planlayıcı’ya hoş geldin', detail: 'Planını oluştur, mobilyaları yerleştir ve tasarımını 3D olarak keşfet. Turda araçları uygulamanın kendi görüntüsü üzerinde göreceksin.', icon: 'cube', preview: 'workspace' },
  { title: 'Yeni sahne', detail: 'Boş bir projeyle başla. Açık sahnede çalışmaların varsa devam etmeden önce onay istenir.', icon: 'newScene', preview: 'workspace', target: 'button0' },
  { title: 'Dosya Aç', detail: 'Bilgisayarından bir proje JSON dosyası seçip sahnesini yükle.', icon: 'folder', preview: 'workspace', target: 'button1' },
  { title: 'Kaydet', detail: 'Değişikliklerini bağlı proje dosyasına yaz. Yeni bir sahneyi ilk kez kaydederken dosya adını seç.', icon: 'save', preview: 'workspace', target: 'button2' },
  { title: 'Farklı Kaydet', detail: 'Projenin başka bir adla veya konuma kaydedilmiş kopyasını oluştur.', icon: 'saveAs', preview: 'workspace', target: 'button3' },
  { title: 'Sağ panel', detail: 'Sahneye daha fazla yer açmak için özellik panelini gizle. Aynı düğmeyle yeniden aç.', icon: 'panel', preview: 'workspace', target: 'button4' },
  { title: 'Yeni Malzeme', detail: 'Duvar, zemin, kapı ve pencere ekle. Kataloglarda ara, kategori seç ve mobilyaları sahneye sürükle. Şekiller bölümünde kutu ve silindir var.', icon: 'furniture', preview: 'catalog', target: 'catalog' },
  { title: 'Sahne İçeriği', detail: 'Sağdaki «Malzeme seçiniz...» kutusu Sahne İçeriği listesini hemen altında ayrı bir panel olarak açar. Bir öğeyi seçerek kamerayı ona yönelt. Göz ve kilit simgeleri listede ve öğenin özelliklerinde bulunur.', icon: 'sceneList', preview: 'contents', target: 'contents' },
  { title: '2D Plan', detail: 'Yerleşimi üstten incele. Fare tekerleğiyle sahnenin içinde yakınlaş ve uzaklaş.', icon: 'plan', preview: 'workspace', target: 'button7' },
  { title: '3D Orbit', detail: 'Fareyle sahnenin etrafında dön ve yakınlaş. Taban ızgarası ölçüleri ve eksenleri takip etmene yardımcı olur.', icon: 'cube', preview: 'workspace', target: 'button8' },
  { title: 'Uçuş', detail: 'Sahneyi göz hizasından keşfet. Kapı ve açılabilir öğeleri çift tıklayarak hareket ettir.', icon: 'flight', preview: 'workspace', target: 'button9' },
  { title: 'Otomatik uçuş', detail: 'Uçuş düğmesinin altındaki otomatik tur simgesini aç. Kamera odalarda durup balık gözü görünümüyle çevreyi tarar.', icon: 'autoFlight', preview: 'flight', target: 'button9' },
  { title: 'Uçuş kaydı', detail: 'Rotanı kaydet, zaman çizelgesinde tekrar oynat veya JSON olarak saklayıp sonradan aç.', icon: 'record', preview: 'flight', target: 'flight' },
  { title: 'Ortala', detail: 'Kamera çok yaklaştığında veya uzaklaştığında sahneyi yeniden kadraja al.', icon: 'frame', preview: 'workspace', target: 'button10' },
  { title: 'Taşı', detail: 'Seçili öğeyi sürükle. Birden çok öğeyi birlikte taşımak için Shift ile seçime ekle.', icon: 'move', preview: 'workspace', target: 'button11' },
  { title: 'Dönüştür', detail: 'Tutamaçlarla genişliği, derinliği veya yüksekliği değiştir. Döndürme simgesiyle 90° çevir ya da Ctrl basılıyken sürükle.', icon: 'transform', preview: 'editing', target: 'handle' },
  { title: 'Kopyala ve Yapıştır', detail: 'Tek bir öğeyi veya seçili grubu kopyala ve sahnede çoğalt. Ctrl+C ve Ctrl+V de kullanılabilir.', icon: 'copy', preview: 'workspace', target: 'button13' },
  { title: 'Geri al ve Yinele', detail: 'Son değişikliği geri al veya tekrar uygula. Klavyeden Ctrl+Z ve Ctrl+Y tuşlarını da kullanabilirsin.', icon: 'undo', preview: 'workspace', target: 'button15' },
  { title: 'Öğe ve ortak özellikler', detail: 'Sağ panelde öğe adına tıklayarak adını değiştir. Enter veya alanın dışına tıklama yeni adı kaydeder, Esc düzenlemeyi iptal eder. Diğer alanlardaki geçerli değişiklikler anında sahneye yansır. Kilitli öğelerin özelliklerini görüntüleyebilirsin.', icon: 'material', preview: 'editing', target: 'editing' },
  { title: 'Sahne', detail: 'Sahnenin boş bir alanına tıklayıp seçimi kaldırınca arka planı, ışığı, gölgeyi, duvar yüksekliği sınırını, Snap ve Cling ayarlarını düzenleyebilirsin.', icon: 'sun', preview: 'workspace', target: 'settings' },
  { title: 'Tam ekran', detail: 'Sahneyi pencerenin tamamına yay. Çıkmak için aynı denetimi ya da Esc tuşunu kullan.', icon: 'fullscreen', preview: 'workspace', target: 'button17' },
  { title: 'Tasarlamaya hazırsın', detail: 'Sahne odaktayken 1–7 tuşları sahne araçlarını sırayla açar. 4 tuşunu basılı tutup Alt ve bir ok tuşuna basarak otomatik uçuşu başlatabilirsin. Bu turu başlığın yanındaki bilgi simgesinden yeniden başlatabilirsin.', icon: 'apply', preview: 'workspace' },
];
