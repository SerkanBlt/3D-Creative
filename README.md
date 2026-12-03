# 3D Daire Planlayıcı V7.2

React, TypeScript, Vite ve Three.js ile çalışan plan görüntüleyici. Uygulama boş bir sahneyle başlar. JSON aç düğmesiyle kendi proje dosyanızı yükleyebilir, 2D plan ve 3D Orbit arasında geçebilir ve ayrı bir V7 proje dosyası indirebilirsiniz. 3D Orbit'te sol tuşla döndürün, sağ tuşla kaydırın ve tekerlekle yakınlaştırın.

## Kurulum ve komutlar

Node.js 20.19+ veya 22.12+ ve WebGL 2 destekli bir tarayıcı gerekir. Windows PowerShell'de aşağıdaki komutlar `npm.cmd` kullanır.

```powershell
npm.cmd ci
npm.cmd run dev
npm.cmd test
npm.cmd run build
npm.cmd run preview
```

Üretim çıktısı `dist/` klasöründedir. Bu klasör bir statik HTTP sunucusundan kökte veya alt dizinde sunulabilir. `preview` yerel derleme kontrolü içindir.

Tarayıcı testi için Playwright Chromium kurabilir veya kurulu Chrome'u seçebilirsiniz.

```powershell
npx.cmd playwright install chromium
npm.cmd run test:e2e
```

```powershell
$env:PLAYWRIGHT_CHROME = '1'
npm.cmd run test:e2e
```

## Proje yapısı

- `src/project/` proje modeli, JSON okuma/yazma ve geçiş kuralları.
- `src/scene/` geometri, WebGL sahnesi, kameralar, Orbit kontrolleri ve kaynak temizliği.
- `src/ui/` React arayüzü, proje özeti ve dosya işlemleri.
- `src/**/*.test.ts` Vitest birim testleri. `tests/` Playwright tarayıcı testleri.

## Kayıt biçimi

V6.8, proje JSON'unda 1–4 arası şema sürümlerini kullanır. V7 bunları metre birimiyle `format: "daire-project"` ve `version: 7` içeren kayıtlara dönüştürür. Eski sürümlerde eksik mimari listeler V6.8 varsayılanlarıyla tamamlanır. V4'te açıkça boş bırakılan listeler korunur. Mobilyanın merkez koordinatı, zemin ve duvarın köşe koordinatı olarak yorumlanır. Eski XY plan düzlemi, Three.js XZ düzlemine eşlenir.

Pencere kanatları, grup bilgileri, oda etiketleri ve ek görünüm alanları JSON'da taşınır. Yüklenen projenin kaynağı değiştirilmeden V7 dosyası indirilir. V6.8'de düzenlemeye devam etmek için orijinal JSON'u kullanın. Uçuş kayıtları ayrı bir kayıt biçimidir.

## V7.2 görüntüleme

Ahşap, seramik, halı ve taş zeminlerin metre ölçekli dokuları bulunur. 3D Orbit görünümünde **Gölgeler** aracı güneş yönündeki gölgeleri açıp kapatır. Pencere ve cam kapılar ışığı geçiren ayrı bir malzeme kullanır. Bu görüntüleme ayarları için proje dosyası değişikliği gerekmez.

## V7.1 modelleme

V7.1 modelleme çalışmasının ilk adımı, mobilyaları eklemeyi, listeden veya 2D/3D sahneden seçmeyi, sayısal konum ve boyut girmeyi, döndürmeyi, silmeyi ve değişiklikleri geri almayı veya yinelemeyi sağlar. Açıkken konum ızgarası X, Y ve Z değerlerini en yakın 5 cm adımına taşır. Duvar, zemin, kapı ve pencere ekleme, seçme ve sayısal düzenleme aynı işlem geçmişini kullanır. Duvar seçiliyken eklenen pencere duvara bağlanır ve duvarla birlikte konumlanır. Duvar silindiğinde pencere mevcut konumuyla sahnede kalır. 2D Plan veya 3D Orbit'te **Taşı** aracını açıp öğeyi yatay düzlemde sürükleyin. Ctrl hizalamayı geçici olarak kapatır, Esc sürüklemeyi iptal eder. Bir duvar taşınırsa bağlı pencereleri de taşınır. Bağlı bir pencere kendi duvarı boyunca kayar ve açıklık fare bırakıldığında güncellenir.

## V7.0 görüntüleme

V7 şu anda JSON içe/dışa aktarma, sahne özeti ve temel 2D/3D görüntüleme sağlar. Mobilyalar blok veya silindir, kapılar ve pencereler sadeleştirilmiş geometriyle gösterilir. Oda etiketleri, ölçüler ve eski 2D kaydırma görünümü ekrana aktarılmayı bekliyor. Kapı ve pencere animasyonları, çarpışmalı uçuş, uçuş kaydı ve otomatik yerel kayıt sonraki aşamalara ait.

Otomatik testler tests/fixtures/sentetik-plan.json dosyasını kullanır. Kişisel proje JSON dosyalarınızı yerelde tutun. Eski şemalar için varsayılanlar src/project/legacy-defaults.json dosyasında bulunur.
