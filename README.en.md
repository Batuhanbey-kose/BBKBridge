<p align="center"><img src="docs/icon.png" width="84" alt="BBK Bridge"></p>
<h1 align="center">BBK Bridge</h1>
<p align="center">Share files, text and links between a phone and a PC on the same network.</p>
<p align="center"><a href="README.md">Türkçe</a> · <b>English</b> · <a href="https://github.com/Batuhanbey-kose/BBKBridge/releases/tag/v1.0.0">v1.0.0</a></p>

| Android 10+ | Windows 10/11 x64 | Verify files |
| :---: | :---: | :---: |
| [**Download APK**](https://github.com/Batuhanbey-kose/BBKBridge/releases/download/v1.0.0/BBKBridge.apk) | [**Download EXE**](https://github.com/Batuhanbey-kose/BBKBridge/releases/download/v1.0.0/BBKBridge.exe) | [SHA-256](SHA256SUMS.txt) |

The sender creates a QR code and a link. **Recipients can open the link in a browser without installing Bridge.** Both routes share the same expiry and access count. The content stays on the sender's device until requested.

| Windows · Send | Android · Send |
| :---: | :---: |
| <img src="docs/screenshots/windows.png" width="620" alt="File selection and sharing rules"> | <img src="docs/screenshots/android.png" width="190" alt="Creating a share on a phone"> |

<details>
<summary>Recipient PIN screen in a browser</summary>

<img src="docs/screenshots/viewer.png" width="270" alt="Enter the sender's PIN">

</details>

*Screenshots are interface previews with sample data. The app interface is in Turkish.*

## First transfer

1. Connect both devices to the same trusted local network. Pick the sender's Wi-Fi or Ethernet address. `127.0.0.1` only works on the same device.
2. In **Gönder** (Send), pick a file or use **Metin** (Text). Windows also accepts drag and drop.
3. Choose **Bağlantı ve QR oluştur** (Create link and QR code). The default is **one opening within 15 minutes**. If you set a PIN, share it separately.
4. Open the link or choose **Al → QR kodu tara** (Receive → Scan QR code). An opening counts when the sender accepts a request for the content. Previews and incorrect PINs leave the count unchanged.

Keep the sender awake and Bridge open. On Android, keep it in the foreground. Closing the sender invalidates all links, including scheduled ones. Revoke access early from **Bağlantılar** (Links).

## Limits and privacy

- Up to 32 MB per file, 64 MB across active shares, 12 active links and 60,000 characters per text share.
- Schedule up to seven days ahead. Choose a lifetime of up to seven days and 1–100 openings or unlimited access until expiry.
- AES-256-GCM protects the payload. The link contains the key after `#`. Keep the link private. The browser page arrives over local HTTP, so use the app's **Al** screen for sensitive transfers.
- An interrupted transfer still consumes an opening. Revoking access cannot remove copies already saved. The camera is only needed to scan QR codes.

## Install and build

Open the APK in your Android file manager or run the EXE on Windows 10 version 2004 or later with [Edge WebView2 Runtime](https://developer.microsoft.com/microsoft-edge/webview2/). Windows may warn you about the unsigned EXE. If prompted by the firewall, allow access on private networks only.

Build on Windows with .NET 10 SDK, JDK 21, Android SDK platform 36, Build Tools 35.0.0, Node.js 22.12+ and Python 3.11+. Set `JAVA_HOME` and `ANDROID_SDK_ROOT` or use the default Android Studio JBR and SDK locations.

```powershell
python -m pip install Pillow zxing-cpp
npm.cmd ci --ignore-scripts
python -I -B build.py all
npm.cmd test
```

Outputs appear in `out/release`. The first Android build creates a local signing key. Keep the key and password private. Tests use Chrome, the local JVM and .NET to check transfers in both directions, PINs, timing, concurrent access and QR decoding. Physical Android device testing is still pending.

[Third-party notices](THIRD_PARTY_NOTICES.txt)
