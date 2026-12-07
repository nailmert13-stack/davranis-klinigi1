# EtoVet

Davranış kliniğinde köpek ve kedi davranış değerlendirme formlarını tabletten doldurmak için yazılmış Android uygulaması. Kalemle yazılanlar tablette okunur, görüşme sesle dinlenip sorulara öneri çıkarılır, kayıtlar Google Drive'daki Terapilerim klasörüne ve veri tablosuna gider. Kaynak kütüphanesinden ilaç ve öneri araması da uygulamanın içinde.

Proje Kotlin ile yazılmış standart bir Android Studio projesidir. Ekranlar `app/src/main/assets/index.html` içindeki sayfayla çizilir; el yazısı tanıma (Google ML Kit), konuşma tanıma, kamera ve sunucu bağlantısı Kotlin tarafındadır (`MainActivity.kt`).

## Klasörler

| Klasör | İçindekiler |
|---|---|
| `app/` | Android uygulaması (Kotlin + ekran sayfası) |
| `app/debug.keystore` | İmza anahtarı. **Silmeyin**: yeni sürümler eskinin üstüne bu anahtar sayesinde kurulur |
| `apps-script/` | Sunucu tarafı: `Code.gs`, `Index.html`, `appsscript.json` |
| `web-kaynak/` | Ekranların asıl kaynağı ve iki sürümü üreten betik |
| `.github/workflows/` | GitHub'a yüklenince APK'yı kendiliğinden derleyen ayar |

## Mac'te Android Studio ile derleme

1. **Android Studio'yu kurun.** developer.android.com/studio adresinden Mac sürümünü indirin. Apple çipli Mac'lerde "Mac with Apple chip", eski Mac'lerde "Mac with Intel chip" seçeneğini alın. İlk açılışta kurulum sihirbazında **Standard** seçin; gerekli Android SDK kendisi iner.
2. **Projeyi açın.** Zip'i açın. Android Studio'da **Open** deyip içinde `settings.gradle.kts` bulunan `EtoVet` klasörünü seçin. "Trust project" sorusuna **Trust** deyin.
3. **Senkronizasyonu bekleyin.** İlk açılışta Gradle gerekli parçaları indirir; internet hızına göre 5-15 dakika sürer. Altta "Gradle sync finished" yazınca hazırdır. "Android SDK Platform 34 yüklü değil" gibi bir uyarı çıkarsa yanındaki **Install** bağlantısına basın.
4. **Güncelleme önerisini şimdilik geçin.** Android Studio "Android Gradle Plugin'i yükselt" diye önerirse kapatın. Proje bu haliyle derleniyor; yükseltme ayrı bir iş.
5. **APK'yı derleyin.** Menüden **Build → Build App Bundle(s) / APK(s) → Build APK(s)**. Bitince sağ altta çıkan bildirimde **locate**'e basın. Dosya şurada olur: `app/build/outputs/apk/debug/app-debug.apk`

Terminal kullanmak isterseniz proje klasöründe `./gradlew assembleDebug` aynı işi yapar.

## Tablete kurma

En kolayı: `app-debug.apk` dosyasını Google Drive'a yükleyin, tablette Drive'dan açıp **Yükle / Güncelle** deyin. "Bilinmeyen kaynaklar" uyarısında Drive'a izin verin.

Tablet bağlıyken doğrudan kurmak da mümkün: tablette **Ayarlar → Tablet hakkında → Yapım numarası**'na yedi kez dokunup geliştirici seçeneklerini açın, **USB hata ayıklama**'yı açın, tableti USB ile Mac'e bağlayın ve Android Studio'da üstteki yeşil ▶ düğmesine basın.

Uygulama kimliği (`tr.edu.ankara.davranis`) ve imza anahtarı değişmediği sürece yeni APK eskisinin üstüne kurulur; tablette kayıtlı taslaklar ve ayarlar kalır.

## Ekranlarda değişiklik yapmak

Ekranların asıl kaynağı `web-kaynak/terapi-formlari.html`. Orada değişiklik yaptıktan sonra:

```
python3 web-kaynak/surumleri_uret.py
```

Bu komut hem tabletteki sayfayı (`app/src/main/assets/index.html`) hem web sürümünü (`apps-script/Index.html`) yeniden üretir. Sonra APK'yı yeniden derleyin.

## Sunucu tarafı (Apps Script)

Kayıtlar, Drive belgeleri, veri tablosu, yapay zekâ çağrıları ve kaynak kütüphanesi Apps Script üzerinden çalışır. Ayrı bir sunucuya gerek yoktur; her şey kliniğin Google hesabında ücretsiz kalır.

1. script.google.com'da projeyi açın (yeni klinikte **Yeni proje**).
2. `Code.gs` ve `Index.html` dosyalarını `apps-script/` klasöründekilerle değiştirin. Proje ayarlarında "appsscript.json dosyasını düzenleyicide göster"i açıp `appsscript.json`'ı da aynı şekilde yapıştırın.
3. İlk kurulumda fonksiyon listesinden `anahtarOlustur`'u bir kez çalıştırın ve günlükteki anahtarı not edin. Yapay zekâ anahtarlarını **Proje ayarları → Komut dosyası özellikleri**'ne ekleyin (`GEMINI_API_KEY`, isteğe bağlı `ANTHROPIC_API_KEY`).
4. **Dağıt → Dağıtımları yönet** ile web uygulamasını **Herkes** erişimiyle dağıtın. Güncellemelerde mevcut dağıtımın kalemine basıp **Yeni sürüm** seçin; adres değişmez.
5. Tablette uygulamanın Ayarlar ekranına web uygulaması adresini ve uygulama anahtarını girin.

## GitHub ile otomatik derleme

Proje GitHub'a yüklendiğinde `.github/workflows/apk.yml` APK'yı kendiliğinden derler ve "son-surum" adlı sürüme koyar. Bilgisayarda derlemek istemediğiniz zamanlar için bu yol açık kalıyor.

## Bilinmesi gerekenler

- `debug.keystore` herkesin bildiği bir parolayla korunur. Klinik içi kullanım için yeterlidir; Google Play'e konacaksa ayrı bir yayın anahtarı oluşturulmalıdır.
- Ücretsiz Gemini anahtarında Google gönderilen metinleri ürün geliştirmek için kullanabilir. Uygulama kimlik bilgilerini yapay zekâya göndermez.
- Ses kaydedilmez; yalnızca tabletin yazıya döktüğü metin kullanılır.
