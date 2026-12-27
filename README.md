# Frexi V7.3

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

## Windows masaüstü sürümü

Masaüstü sürümü aynı React ve Three.js arayüzünü C# ile yazılmış bir WPF penceresinde çalıştırır. Uygulama kurulduktan sonra 2D/3D sahne ve proje dosyaları çevrimdışı kullanılabilir. Kullanıcının Windows dosya penceresinde seçtiği V7 JSON dosyaları bilgisayarda kalır. **Dosya Aç** seçilen projeyi yükler, **Kaydet** aynı dosyaya yazar, **Farklı Kaydet** yeni bir konum seçtirir.

Windows x64 üzerinde derlemek için .NET 10 veya üzeri SDK, Node.js ve WebView2 gerekir. Visual Studio’da `desktop/DairePlanlayici.Desktop.csproj` dosyasını açabilirsiniz. Projeyi Visual Studio’dan çalıştırmadan önce depo kökünde `npm.cmd run build` ile ortak web çıktısını hazırlayın. [WPF ve WebView2](https://learn.microsoft.com/en-us/microsoft-edge/webview2/get-started/wpf)

```powershell
npm.cmd ci
npm.cmd run desktop:dev
npm.cmd run desktop:build
```

Yayımlanan Windows x64 uygulaması `desktop/publish/win-x64/` altında oluşur. Bu klasör .NET çalışma zamanını ve web dosyalarını içerir. Klasörü bütün olarak taşıyıp `Frexi.exe` dosyasını açın. WebView2 çalışma zamanı Windows’ta kurulu olmalıdır. NSIS’in `makensis` komutu erişilebilirse `npm.cmd run desktop:installer` ile `desktop/publish/Frexi-Windows-x64-Setup.exe` oluşturulur. Kurulum dosyası mevcut WebView2 çalışma zamanını kullanır. Web sürümü için `npm.cmd run build` ve GitHub Pages akışı kullanılmaya devam eder.

## Proje yapısı

- `src/project/` proje modeli, JSON okuma/yazma ve geçiş kuralları.
- `src/scene/` geometri, WebGL sahnesi, kameralar, Orbit kontrolleri ve kaynak temizliği.
- `src/ui/` React arayüzü, proje özeti ve dosya işlemleri.
- `desktop/` C# WPF uygulaması, WebView2 ve yerel dosya işlemleri.
- `src/**/*.test.ts` Vitest birim testleri. `tests/` Playwright tarayıcı testleri.

## Kayıt biçimi

V6.8, proje JSON'unda 1–4 arası şema sürümlerini kullanır. V7 bunları metre birimiyle `format: "daire-project"` ve `version: 7` içeren kayıtlara dönüştürür. Eski sürümlerde eksik mimari listeler V6.8 varsayılanlarıyla tamamlanır. V4'te açıkça boş bırakılan listeler korunur. Mobilyanın merkez koordinatı, zemin ve duvarın köşe koordinatı olarak yorumlanır. Eski XY plan düzlemi, Three.js XZ düzlemine eşlenir.

Pencere kanatları, grup bilgileri, oda etiketleri ve ek görünüm alanları JSON'da taşınır. Yüklenen projenin kaynağı değiştirilmeden V7 dosyası indirilir. V6.8'de düzenlemeye devam etmek için orijinal JSON'u kullanın. Uçuş kayıtları ayrı bir kayıt biçimidir.

## Düzenleme ve dosya kaydı

Öğeyi seçip **Dönüştür** aracını açın. Kenar tutamaçları karşı kenarı sabit tutar. Renkli tutamaçlarla döndürebilir, öğeyi yükseltebilir veya yüksekliğini değiştirebilirsiniz. Mobilyalar ve kapılar serbestçe döner. Duvar, zemin ve bağımsız pencereler 90° adımlarla döner. Duvara bağlı pencere, duvarla birlikte döner. **Taşı** modunda döndürme tutamacı görünür. **Shift + tıklama** ile sahnede veya listede birden fazla öğe seçip birlikte taşıyabilirsiniz. Duvara bağlı bir açıklık tek başına seçilirse grubu duvar doğrultusunda sınırlar. Duvar da seçiliyse açıklık duvarla birlikte taşınır. **Snap** konumu 5 cm aralıklarına yuvarlar. Kenardan boyutlandırırken yakın bir kenar bulursa öğeyi o kenara hizalar. **Cling** yakındaki öğe kenarlarına hizalar ve kehribar çizgi gösterir. Ctrl basılıyken iki hizalama da geçici olarak devre dışı kalır. Snap kapalıyken öğeler 1 cm, Ctrl de basılıysa 1 mm hassasiyetle taşınır, yükseltilir ve boyutlandırılır. Tutamaç seçiliyken Ctrl + ok tuşu 1 mm ilerletir. Snap kapalıyken özellik alanlarına da milimetre yazabilirsiniz. Üstteki panel simgesi sağ paneli gizler veya geri açar. Araç çubuğundaki **Sahne İçeriği** panelinden bir öğe seçmek kamerayı o öğeye taşır ve Orbit görünümünde hafifçe döndürür. Sahne odaktayken **1–7**, sol üst araç çubuğundaki ilk yedi düğmeyi sırayla çalıştırır. **4** tuşunu basılı tutup **Alt+Ok** tuşuna basarak otomatik uçuşu başlatabilirsiniz. **Ctrl+C** seçili öğeleri kopyalar, **Ctrl+V** kopyaları 25 cm ötede oluşturur. **Ctrl+Z** geri alır, **Ctrl+Y** veya **Ctrl+Shift+Z** yineleme yapar.

**Kaydet** mevcut dosya bağlantısını kullanır. **Farklı Kaydet** yeni dosya seçmenizi sağlar. Dosya yazma erişimi sunmayan tarayıcılarda kayıt, benzer adla yeni bir JSON indirmesi olarak yapılır. Öğeye özel kaplama seçenekleri özellik panelinin **Malzeme** bölümündedir.

## V7.3 uçuş ve animasyon

2D planda ok tuşları veya **W A S D** ile görünümü kaydırın. **Q** ile yakınlaştırın, **E** ile uzaklaştırın. 3D Orbit ve uçuşta **↑ / ↓** ile ileri veya geri gidin, **← / →** ile dönün. **W / S** ile yukarı veya aşağı bakın, **A / D** ile yana kayın, **Q / E** ile alçalın ve yükselin.

**Uçuş** simgesiyle birinci şahıs kameraya geçin. 2D Plan, 3D Orbit ve uçuşta klavyeyle gezinirken hızlanmak için **Shift** tuşunu basılı tutun. Bakmak için sahnede fareyi de sürükleyebilirsiniz. Uçuşta kapı, pencere kanadı, dolap kapağı veya beyaz eşya kapağına çift tıklayarak açıp kapatabilirsiniz. **Uçuş** ikonunun altında görünen **Otomatik uçuş** düğmesi, mevcut konumdan dönerek yükselir, oda etiketi veya zemin üzerinden erişilebilir bölümleri gezer ve kenardan 90° tarar. Esc otomatik turu durdurur. Manuel uçuşta Esc ile Orbit'e dönün. Uçuşta kamera duvar, zemin, kapı, pencere ve mobilya yüzeylerinde durur ve uygun olduğunda yüzey boyunca kayar.

Uçuş zaman çizelgesinde kaydı başlatın, hareket edin ve kaydı durdurun. **Oynat** ve **Duraklat** ile izleyebilir veya imleci sürükleyip istediğiniz zamana gidebilirsiniz. Rota dosyası kameranın konumunu ve bakışını içerir. Aynı sahneyle oynatmak için proje JSON'unu ve uçuş JSON'unu ayrı ayrı açın.

**Kamera animasyonu** için Orbit veya uçuşta istediğiniz görünümü kurup çizelgedeki **Kamera noktası ekle** düğmesine basın; görünümü değiştirip yeniden basmak 2 saniye sonrasına yeni nokta koyar. **Kamera** satırındaki noktaların süresini, beklemesini, rotasını ve hız geçişini ayarlayabilirsiniz. **Kameradan izle** açıkken oynatmak ve zamanda gezinmek görünümü kamera yolunda taşır. Kamera noktaları proje dosyasında saklanır; 2D planda nokta alınamaz. Kamera yolu duvarlarda durmaz.

**Video olarak indir** düğmesi zaman çizelgesini baştan sona bir kez 1× hızda oynatıp kaydeder; tarayıcı destekliyorsa MP4, yoksa WebM dosyası iner. Kamera noktaları varsa video kamera yolunu kullanır, yoksa o anki görünümü kaydeder. Videoda rota çizgileri, tutamaçlar ve seçim çerçevesi yer almaz. Çözünürlük görünüm alanının boyutudur (en uzun kenar en fazla 1920 piksel). Kayıt sırasında pencereyi gizlemeyin; gizlenirse kayıt iptal edilir.

**Animasyon** zaman çizelgesi uçuşta da açık kalır ve oynatmayı sürdürür; kamera hareket eden öğeleri çizildikleri yerde engel sayar. Otomatik uçuş rotası ise başladığı andaki konumlara göre hesaplanır. Hareket noktalarını sağ panelden düzenlemek için Plan veya Orbit görünümüne dönün.

Kapı, pencere ve kapaklı öğelerde sağ paneldeki **Açıklık (%)** alanı seçili zamana bir açılma noktası ekler; 0 kapalı, 100 tam açıktır. Örneğin zamanı 3 saniyeye getirip 100 yazmak, kapıyı tasarımdaki durumundan 3 saniyede açar. Noktalar **Açıklık** satırında düzenlenir; bir süre kapalı beklemesi için ilk noktaya **Bekle** verin. Öğenin tüm kanatları birlikte hareket eder. Açıklık animasyonu olan öğede çift tıklama görüntüyü değiştirmez.

Kapı ve pencereleri sahnede çift tıklayarak veya özellik panelindeki **Aç / Kapat** simgesiyle çalıştırın. Duvar seçiliyken kapı veya pencere ekleyin. Açıklık duvardaki boş alana yerleşir ve duvarla taşınır. Kapı ve pencerede sürgülü veya menteşeli hareket seçilebilir. Kapıların açılma tarafını ve pencerenin hangi hücrelerinin sabit veya açılır olacağını ayarlayabilirsiniz. Her açılır kanat kendi tarafını kullanır. Satır ve sütun sayısını, her bölümün oranını ayrı ayrı ayarlayabilirsiniz. Örneğin 2 ve 1 oranındaki iki sütun, genişliği üçte iki ve üçte bir olarak paylaşır. Satırlar yukarıdan aşağıya numaralanır. Dolapta her kapağı tek tıklamayla ayrı ayrı açıp kapatabilirsiniz. Model ayarlarında dolap için 1–4 kapı, yatak için tek veya çift kişilik boyut seçebilirsiniz. Tarayıcınız azaltılmış hareket tercihine ayarlıysa değişiklik anında uygulanır.

## V7.2 görüntüleme

Ahşap, seramik, halı ve taş zeminlerin metre ölçekli dokuları bulunur. Sahnede seçim yokken sağdaki **Sahne özellikleri** paneli arka plan ve ışık rengini, gölge yönünü ve yüksekliğini, gölge görünürlüğünü, Snap ve Cling ayarlarını gösterir. Duvar yüksekliği kaydırıcısı en yüksek duvardan başlayarak sahnedeki görünür duvar yüksekliğini sınırlar. Kısa duvarlar, sınır kendi yüksekliklerinin altına inene kadar aynı kalır. Pencere ve cam kapılar ışığı geçiren ayrı bir malzeme kullanır. Sahne ayarları proje dosyasında saklanır.

**Mobilya kataloğu** koltuk, masa, sandalye, yatak ve dolap modellerini içerir. Katalogdan eklenen mobilyaların genişlik, derinlik, yükseklik ve rengini mevcut özellik panelinden düzenleyebilirsiniz. Araç çubuğundaki **Yeni Malzeme** düğmesi katalogları ve temel öğe ekleme araçlarını açar. Kataloglar başlangıçta kapalıdır. Modelin üzerine gelerek varsayılan ölçülerini görebilir, modeli sahnedeki konuma sürükleyip bırakabilirsiniz. Klavyeyle eklemek için modele odaklanıp Enter veya Boşluk tuşuna basın. Model türü V7 JSON kaydında saklanır. Beyaz eşya ve elektronik ile banyo öğeleri kendi katalog gruplarından eklenir. Banyo kataloğunda küvet, mobilya kataloğunda 1–8 satır ve sütunlu ayarlanabilir raf vardır.

## Model kütüphanesi

**Yeni Malzeme** panelindeki **Model Kütüphanesi** sekmesi, Hugging Face üzerindeki üç açık setten 11.578, Poly Haven'dan 491 modeli arayıp sahneye eklemenizi sağlar. Modelin adına tıklayın veya modeli sahneye sürükleyin. Resmin üzerine gelince ya da resme dokununca büyük hâli açılır.

- Model listesi `src/library/catalog.json` dosyasındadır ve sekme ilk açıldığında yüklenir. Modeller ve küçük resimler depoda bulunmaz; seçilince `codepawl/abo-glb`, `codepawl/scanned-objects-glb` ve `codepawl/simready-glb` setlerinin sabit bir sürümünden veya doğrudan Poly Haven'dan indirilir.
- Poly Haven modelleri 1K dokularla iner. Ayrı dosyalar tek GLB'de birleştirilip önbelleğe alınır; yaprak ve cam saydamlığı bu sırada eklenir. Poly Haven yalnızca güncel dosyayı sunar, bu yüzden bu modellerin sürümü sabitlenemez. 10 metreden uzun veya 50 MB'tan büyük modeller listede yer almaz.
- Listeyi yenilemek için `scripts/library-catalog.mjs` içindeki sürümleri güncelleyip `node scripts/library-catalog.mjs` çalıştırın. Eski projeler kendi sürümlerini kullanmayı sürdürür.
- Taranmış ürünlerden markalı olanlar başlangıçta gizlidir.
- İndirilen modeller cihazdaki önbellekte saklanır. Sınır başlangıçta 500 MB'tır; dolunca en uzun süredir kullanılmayan modeller silinir.
- Proje dosyası yalnızca modelin kaynağını, kimliğini ve sürümünü saklar. **Modelleri projeye göm** seçeneği modelin tamamını dosyaya yazar. Parçaları Material Studio'da değiştirilen modeller her zaman tam saklanır. Yüklenemeyen modelin yerinde aynı boyutta bir kutu görünür.
- Modeller Amazon (Amazon Berkeley Objects), Google Research (Scanned Objects) ve NVIDIA (SimReady) tarafından [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) lisansıyla yayımlanmış, CodePawl tarafından yeniden kodlanmıştır. [Poly Haven](https://polyhaven.com) modelleri [CC0](https://creativecommons.org/publicdomain/zero/1.0/) ile yayımlanır. Sahnedeki modellerin atıf listesi proje dosyasında ve **Hakkında** penceresindedir.

## Model siteleri

**Yeni Malzeme** panelindeki **Model Siteleri** sekmesi Sketchfab, Poly Pizza, Kenney ve Poly Haven'a bağlantı verir. Frexi bu sitelerin modellerini listelemez veya barındırmaz; modeli kullanıcı sitenin kendisinden indirir.

- Tarayıcıda site yeni sekmede açılır. İndirilen dosyayı sahneye sürükleyin veya **3D model içe aktar** ile seçin.
- Masaüstü uygulamasında site sahnenin yanındaki panelde açılır ve indirilen model sahneye kendiliğinden eklenir. Panel ayrı bir tarayıcı profili kullanır, uygulamanın dosya işlemlerine erişemez ve yalnızca GLB, glTF, OBJ, STL ve ZIP dosyalarını kabul eder. Dosya sınırı 256 MB'tır.
- ZIP dosyaları doğrudan açılır. İçinde birden fazla model varsa seçim listesi görünür.
- Modelin sayfa adresi proje dosyasında ve **Hakkında** penceresinde saklanır. Tarayıcıda adresi isterseniz kendiniz girersiniz. Lisansı modelin sayfasından kontrol edin.
- **Site ekle** ile kendi bulduğunuz siteleri ekleyebilirsiniz. Yalnızca `https://` adresleri kabul edilir. Liste cihazda saklanır, proje dosyasına yazılmaz.
- Hazır listeye yeni site eklemek için `src/library/modelSites.ts` dosyasını ve masaüstündeki `CreditHosts` listesini birlikte güncelleyin.

## V7.1 modelleme

V7.1 modelleme çalışmasının ilk adımı, mobilyaları eklemeyi, listeden veya 2D/3D sahneden seçmeyi, sayısal konum ve boyut girmeyi, döndürmeyi, silmeyi ve değişiklikleri geri almayı veya yinelemeyi sağlar. Açıkken konum ızgarası X, Y ve Z değerlerini en yakın 5 cm adımına taşır. Duvar, zemin, kapı ve pencere ekleme, seçme ve sayısal düzenleme aynı işlem geçmişini kullanır. Duvar seçiliyken eklenen pencere duvara bağlanır ve duvarla birlikte konumlanır. Duvar silindiğinde pencere mevcut konumuyla sahnede kalır. 2D Plan veya 3D Orbit'te **Taşı** aracını açıp öğeyi yatay düzlemde sürükleyin. Ctrl hizalamayı geçici olarak kapatır, Esc sürüklemeyi iptal eder. Bir duvar taşınırsa bağlı pencereleri de taşınır. Bağlı bir pencere kendi duvarı boyunca kayar ve açıklık fare bırakıldığında güncellenir.

## V7.0 görüntüleme

V7 şu anda JSON içe/dışa aktarma, sahne özeti ve temel 2D/3D görüntüleme sağlar. Mobilyalar blok veya silindir, kapılar ve pencereler sadeleştirilmiş geometriyle gösterilir. Oda etiketleri, ölçüler ve eski 2D kaydırma görünümü ekrana aktarılmayı bekliyor. Otomatik yerel kayıt sonraki aşamaya ait.

Otomatik testler tests/fixtures/sentetik-plan.json dosyasını kullanır. Kişisel proje JSON dosyalarınızı yerelde tutun. Eski şemalar için varsayılanlar src/project/legacy-defaults.json dosyasında bulunur.
