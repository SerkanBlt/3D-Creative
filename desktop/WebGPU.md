# WebGPU Bake

Web ve masaüstü sürümlerinde Photorealistic simgesinin sağındaki çip düğmesi WebGPU Bake'i çalıştırır. Tarayıcıda HTTPS veya localhost ve kullanılabilir bir WebGPU adaptörü gerekir. İşlem yereldir. Blender ve harici bir hesaplama sunucusu gerekmez.

WebGPU önce 4 örnekli önizlemeyi, ardından duvarlarda 64 ve diğer yüzeylerde 24 örnekli ışık haritasını üretir. Bir yüzeyden yansıyan ışığı izler ve sonraki yansımaları gökyüzü ışığıyla yaklaşık hesaplar. Doğrudan güneş gölgelerini canlı gölge haritası oluşturur. 65.536 üçgeni aşan sahnelerde küçük üçgenlerin her biri tek bir ışık değeri alır. Son harita oturum belleğinde tutulur. Hareket sırasında canlı gölgeler değişir, dolaylı ışık ilk hesaplandığı haliyle kalır. GPU bağlantısı kesilirse uygulama Solid görünümüne döner.

## Windows paketini hazırlama

WebView2 ve .NET 10 SDK ile depo kökünde çalıştırın.

```powershell
npm ci
npm run build
dotnet publish desktop -c Release -r win-x64 --self-contained true -o desktop/publish/win-x64
```

Çıktı klasörünü tüm içeriğiyle taşıyın ve Frexi.exe dosyasını açın.

## Dokular ve yansımalar

Seçilen kaplama önceliklidir. Kaplaması belirtilmemiş katalog parçalarında modelin türüne göre fırçalanmış metal, ahşap, kumaş veya seramik gibi yüzeyler kullanılır. Bu ayarlar proje dosyasını değiştirmez.

Görüntüleyici ışık haritasını aldıktan sonra en fazla dört noktadan çevreyi kaydeder. Her parlak parça en yakın noktadaki yansımayı kullanır. Yansımanın yönü bakış açısıyla değişir. Yakın nesnelerin konumu ve başka odalardan görünen yansımalar yaklaşık olabilir. Kamera hareketi ışık hesabını veya çevre kaydını tekrarlamaz.
