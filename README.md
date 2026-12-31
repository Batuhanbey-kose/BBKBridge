<p align="center"><img src="docs/icon.png" width="84" alt="BBK Bridge"></p>
<h1 align="center">BBK Bridge</h1>
<p align="center">Aynı ağdaki telefon ve bilgisayar arasında dosya, metin ve bağlantı paylaş.</p>
<p align="center"><b>Türkçe</b> · <a href="README.en.md">English</a> · <a href="https://github.com/Batuhanbey-kose/BBKBridge/releases/tag/v1.0.0">v1.0.0</a></p>

| Android 10+ | Windows 10/11 x64 | Dosya doğrulama |
| :---: | :---: | :---: |
| [**APK indir**](https://github.com/Batuhanbey-kose/BBKBridge/releases/download/v1.0.0/BBKBridge.apk) | [**EXE indir**](https://github.com/Batuhanbey-kose/BBKBridge/releases/download/v1.0.0/BBKBridge.exe) | [SHA-256](SHA256SUMS.txt) |

Gönderici bir QR kod ve bir bağlantı oluşturur. **Alıcı uygulama kurmadan tarayıcıdan da açabilir.** İki yöntem aynı süreyi ve açılış hakkını kullanır. İçerik bir bulut sunucusuna yüklenmez.

| Windows · Gönder | Android · Gönder |
| :---: | :---: |
| <img src="docs/screenshots/windows.png" width="620" alt="Dosya seçimi ve erişim kuralları"> | <img src="docs/screenshots/android.png" width="190" alt="Telefonda paylaşım oluşturma"> |

<details>
<summary>Alıcının tarayıcısında PIN ekranı</summary>

<img src="docs/screenshots/viewer.png" width="270" alt="PIN ile içeriği açma">

</details>

*Ekran görüntüleri örnek verilerle hazırlanmış arayüz önizlemeleridir. Uygulama dili Türkçedir.*

## İlk paylaşım

1. İki cihazı güvendiğin aynı yerel ağa bağla. Göndericide Wi-Fi veya Ethernet adresini seç. `127.0.0.1` yalnızca aynı cihazda çalışır.
2. **Gönder** ekranında dosya seç veya **Metin** alanına yaz. Windows'ta dosyayı sürükleyip bırakabilirsin.
3. **Bağlantı ve QR oluştur** düğmesine bas. Varsayılan bağlantı **15 dakika** geçerlidir ve **bir kez** açılır. PIN koyduysan ayrı bir kanaldan ilet.
4. Alıcı bağlantıyı açsın veya **Al → QR kodu tara** seçeneğini kullansın. **İçeriği aç** isteği kabul edildiğinde hak düşer. Sayfa önizlemesi ve yanlış PIN hak tüketmez.

Gönderici cihaz uyanık, Bridge açık kalmalı. Android'de uygulamayı ön planda tut. Gönderici kapanırsa planlanmış bağlantılar da geçersiz olur. **Bağlantılar** ekranından erişimi erken iptal edebilirsin.

## Sınırlar ve gizlilik

- Dosya başına 32 MB, etkin paylaşımlarda toplam 64 MB ve en fazla 12 bağlantı. Metin sınırı 60.000 karakter.
- Başlangıcı 7 gün ileriye planlayabilir, 7 güne kadar geçerlilik ve 1–100 açılış veya süre boyunca sınırsız erişim seçebilirsin.
- İçerik AES-256-GCM ile şifrelenir. Anahtar bağlantının `#` bölümündedir. Bağlantıyı özel tut. Tarayıcı sayfası yerel HTTP ile geldiği için hassas aktarımlarda **Al** ekranını tercih et.
- Kesilen aktarımın hakkı geri verilmez. İptal işlemi önceden kaydedilmiş kopyaları silemez. Kameraya yalnızca QR taramak için ihtiyaç duyulur.

## Kurulum ve geliştirme

Android'de APK'yı dosya yöneticisinden aç. Windows'ta EXE'yi çalıştır. Windows 10 sürüm 2004 veya sonrası ve [Edge WebView2 Runtime](https://developer.microsoft.com/microsoft-edge/webview2/) gerekir. EXE'nin yayıncı imzası yoktur; Windows uyarı gösterebilir. Güvenlik duvarı sorarsa yalnızca özel ağlara izin ver.

Windows'ta .NET 10 SDK, JDK 21, Android SDK platform 36, Build Tools 35.0.0, Node.js 22.12+ ve Python 3.11+ kullan. `JAVA_HOME` ve `ANDROID_SDK_ROOT` belirtilmezse Android Studio JBR ve standart kullanıcı SDK dizini kullanılır.

```powershell
python -m pip install Pillow zxing-cpp
npm.cmd ci --ignore-scripts
python -I -B build.py all
npm.cmd test
```

Çıktılar `out/release` altındadır. İlk Android derlemesi bu bilgisayarda yerel bir imzalama anahtarı oluşturur. Anahtarı ve parolasını paylaşma. Testler Chrome, yerel JVM ve .NET kullanır. İki yönlü aktarım, PIN, süre, eşzamanlı açılış ve QR kontrol edilir. Fiziksel Android cihazında doğrulama henüz yapılmadı.

[Üçüncü taraf bildirimleri](THIRD_PARTY_NOTICES.txt)
