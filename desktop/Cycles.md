# Cycles Bake

Windows x64 üzerinde WebView2, .NET 10 SDK ve varsayılan konuma kurulmuş Blender 5.2 LTS ile test edildi. Uygulamayı derlemek için depo kökünde çalıştırın.

```powershell
npm ci
npm run build
dotnet publish desktop -c Release -r win-x64 --self-contained true -o desktop/publish/Cycles-win-x64
```

Çıktı klasöründeki DairePlanlayici.Desktop.exe dosyasını açın. Uygulamayı taşırken web klasörünü, cycles.py dosyasını ve diğer çalışma zamanı dosyalarını birlikte taşıyın. Blender ayrıca kurulmalıdır.

Bir proje açın ve tam ekran düğmesinin solundaki Cycles Bake simgesine tıklayın. Hesaplama sırasında gezinebilir veya durdurma simgesini kullanabilirsiniz. Sahneyi ya da güneşi düzenlediğinizde oynat simgesiyle yeniden hesaplayın. Son sonuç oturum boyunca bellekte tutulur.

Cycles, opak yüzeylerin temel renklerini, güneş yönünü ve rengini kullanır. Gökyüzü sabittir. Doğrudan ve dolaylı dağınık ışık 12 örnekle 512 veya 1024 piksel kare bir dokuya kaydedilir. Görüntüleyici yüzey kaplamalarını ayrı uygular. Cam kırılmaları, görüş açısına bağlı yansımalar ve hareketli gölgeler bu haritaya dahil değildir. Animasyon önizlemesi canlı aydınlatmaya döner.
