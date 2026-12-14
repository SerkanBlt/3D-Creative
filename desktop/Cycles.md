# Cycles Bake

## WebGPU Bake ile karşılaştırma

Web ve masaüstü sürümlerinde Photorealistic simgesinin sağındaki çip düğmesi WebGPU Bake'i çalıştırır. Tarayıcıda HTTPS veya localhost ve kullanılabilir bir WebGPU adaptörü gerekir. İşlem yereldir. Blender ve harici bir hesaplama sunucusu gerekmez.

WebGPU önce 4 örnekli önizlemeyi, ardından duvarlarda 64 ve diğer yüzeylerde 24 örnekli ışık haritasını üretir. Bir yüzeyden yansıyan ışığı izler ve sonraki yansımaları gökyüzü ışığıyla yaklaşık hesaplar. Doğrudan güneş gölgelerini canlı gölge haritası oluşturur. Opak yüzey sınırı 65.536 üçgendir. Son harita oturum belleğinde tutulur. Hareket sırasında canlı gölgeler değişir, dolaylı ışık ilk hesaplandığı haliyle kalır. GPU bağlantısı kesilirse uygulama Solid görünümüne döner.

Windows'ta aynı kameradan iki motoru karşılaştırmak için çip düğmesiyle sağındaki Cycles düğmesi arasında geçiş yapın. İlk seçim ortak görüntüleme kaynaklarını hazırlar. İlk hesaplama sürelerini karşılaştırırken uygulamayı yeniden açıp seçim sırasını tersine çevirin.

## Cycles kurulumu

Windows x64 üzerinde WebView2, .NET 10 SDK ve varsayılan konuma kurulmuş Blender 5.2 LTS ile test edildi. Uygulamayı derlemek için depo kökünde çalıştırın.

```powershell
npm ci
npm run build
dotnet publish desktop -c Release -r win-x64 --self-contained true -o desktop/publish/Cycles-win-x64
```

Çıktı klasöründeki DairePlanlayici.Desktop.exe dosyasını açın. Uygulamayı taşırken web klasörünü, cycles.py dosyasını ve diğer çalışma zamanı dosyalarını birlikte taşıyın. Blender ayrıca kurulmalıdır.

Bir proje açın ve tam ekran düğmesinin solundaki Cycles Bake simgesine tıklayın. Hesaplama sırasında gezinebilir veya durdurma simgesini kullanabilirsiniz. Sahneyi ya da güneşi düzenlediğinizde oynat simgesiyle yeniden hesaplayın. Son sonuç oturum boyunca bellekte tutulur.

Cycles, opak yüzeylerin temel renklerini, güneş yönünü ve rengini kullanır. Gökyüzü sabittir. Gökyüzü ışığı ve güneşin %32’si 12 örnekle 512 veya 1024 piksel kare bir dokuya kaydedilir. Görüntüleyici kalan güneş ışığını 2048 piksel kare gölge haritasıyla uygular. Gölgeleri göster seçeneği canlı güneş ve temas gölgelerini denetler. Dokuya kaydedilen gölgeler korunur. Camlarda gün ışığı benzetimi kullanılır. Animasyon ve zaman çizelgesi düzenlemelerinde Cycles Bake korunur. Canlı gölgeler hareketi izler. Dolaylı ışık ve yansımalar hesaplandıkları sahneye dayanır.

## Dokular ve yansımalar

Seçilen kaplama önceliklidir. Kaplaması belirtilmemiş katalog parçalarında modelin türüne göre fırçalanmış metal, ahşap, kumaş veya seramik gibi yüzeyler kullanılır. Bu ayarlar proje dosyasını değiştirmez.

Görüntüleyici ışık haritasını aldıktan sonra en fazla dört noktadan çevreyi kaydeder. Her parlak parça en yakın noktadaki yansımayı kullanır. Yansımanın yönü bakış açısıyla değişir. Yakın nesnelerin konumu ve başka odalardan görünen yansımalar yaklaşık olabilir. Kamera hareketi Blender hesabını veya çevre kaydını tekrarlamaz.
