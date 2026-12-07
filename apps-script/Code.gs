/**
 * Davranış Kliniği Formları — Google Apps Script sürümü
 * Formu web uygulaması olarak açar, doldurulan formları Drive'daki
 * Terapilerim/Köpek ve Terapilerim/Kedi klasörlerine Google Dokümanı olarak kaydeder.
 *
 * El yazısını okuma isteğe bağlıdır. Proje Ayarları > Komut dosyası özellikleri altına
 *   ANTHROPIC_API_KEY  (Claude ile okuma)  veya
 *   VISION_API_KEY     (Google Cloud Vision ile okuma)
 * eklenirse açılır. İkisi de yoksa yazılar belgeye yalnızca resim olarak girer.
 * Claude modeli için isteğe bağlı MODEL özelliği eklenebilir (varsayılan claude-sonnet-5-5).
 *
 * Android uygulaması bu projeye doPost ile bağlanır. Bunun için:
 *   1. Düzenleyicide anahtarOlustur fonksiyonunu bir kere çalıştır; çıkan anahtarı not al.
 *   2. "Herkes" erişimli ikinci bir web uygulaması dağıtımı yap; adresini ve anahtarı uygulamaya gir.
 * Görüşme sırasında sesle doldurma ANTHROPIC_API_KEY ister. Canlı doldurma için MODEL_SES
 * (varsayılan claude-haiku-5-5), kayıt bitince yapılan son tarama için MODEL kullanılır.
 *
 * Google Gemini ek sağlayıcı olarak eklenebilir:
 *   GEMINI_API_KEY   Google AI Studio'dan alınan anahtar
 *   GEMINI_MODEL     (isteğe bağlı) varsayılan gemini-flash-latest
 *   AI_ONCELIK       claude (varsayılan) ya da gemini: önce hangisi denensin
 * İki anahtar da varsa önce AI_ONCELIK'teki denenir, hata verirse diğerine geçilir.
 *
 * Kaynak kütüphanesi (kitap, kılavuz, makale) Terapilerim/Kaynaklar klasöründedir.
 * Dosyalar uygulamadan yüklenebilir ya da klasöre doğrudan bırakılabilir.
 * Otomatik işleme için düzenleyicide otomatikIslemeKur fonksiyonunu bir kere çalıştır (saatte bir işler).
 */

const KLASOR = { kok: 'Terapilerim', alt: { kopek: 'Köpek', kedi: 'Kedi' } };

function doGet(e) {
  // "Herkes" erişimli dağıtımda formu yalnızca sahibine ya da anahtarı bilenlere aç
  const sahip = Session.getEffectiveUser().getEmail();
  const giren = Session.getActiveUser().getEmail();
  const anahtar = ozellikler_().getProperty('UYGULAMA_ANAHTARI');
  if (giren !== sahip && !(anahtar && e && e.parameter && e.parameter.k === anahtar)) {
    return HtmlService.createHtmlOutput('<p style="font:18px sans-serif;padding:24px">Bu sayfaya erişim izniniz yok.</p>');
  }
  return HtmlService.createHtmlOutputFromFile('Index')
    .setTitle('Davranış Kliniği Formları')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

/** Android uygulamasının kullandığı API. İstek: {"anahtar":"...","islem":"formuKaydet","args":[...]} */
function doPost(e) {
  let cevap;
  try {
    const istek = JSON.parse(e.postData.contents);
    const anahtar = ozellikler_().getProperty('UYGULAMA_ANAHTARI');
    if (!anahtar || istek.anahtar !== anahtar) throw new Error('Uygulama anahtarı hatalı');
    const islemler = { ayarlar: ayarlar, formuKaydet: formuKaydet, sonKayitlar: sonKayitlar,
      tabloyaYaz: tabloyaYaz, elYazisiOku: elYazisiOku, sesleDoldur: sesleDoldur,
      sesNotlari: sesNotlari, dosyaYukle: dosyaYukle, kaynakYukle: kaynakYukle,
      kaynakListesi: kaynakListesi, kaynaklariIsle: kaynaklariIsle, kararDestegi: kararDestegi,
      kaynakSorgu: kaynakSorgu };
    const f = islemler[istek.islem];
    if (!f) throw new Error('Bilinmeyen işlem: ' + istek.islem);
    cevap = { ok: true, sonuc: f.apply(null, istek.args || []) };
  } catch (err) {
    cevap = { ok: false, hata: String((err && err.message) || err) };
  }
  return ContentService.createTextOutput(JSON.stringify(cevap)).setMimeType(ContentService.MimeType.JSON);
}

/** Düzenleyicide bir kere çalıştır: uygulama anahtarını üretir ve Yürütme günlüğüne yazar. */
function anahtarOlustur() {
  const anahtar = Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, '').slice(0, 8);
  ozellikler_().setProperty('UYGULAMA_ANAHTARI', anahtar);
  Logger.log('Uygulama anahtarı: ' + anahtar);
  return anahtar;
}

function ozellikler_() {
  return PropertiesService.getScriptProperties();
}

function bulVeyaOlustur_(ust, ad) {
  const it = ust.getFoldersByName(ad);
  return it.hasNext() ? it.next() : ust.createFolder(ad);
}

function klasor_(tur) {
  if (!KLASOR.alt[tur]) throw new Error('Bilinmeyen form türü: ' + tur);
  const p = ozellikler_();
  const kayitli = p.getProperty('KLASOR_' + tur);
  if (kayitli) {
    try {
      const f = DriveApp.getFolderById(kayitli);
      if (!f.isTrashed()) return f;
    } catch (e) { /* klasör silinmiş olabilir, yeniden bul */ }
  }
  const kok = bulVeyaOlustur_(DriveApp.getRootFolder(), KLASOR.kok);
  const alt = bulVeyaOlustur_(kok, KLASOR.alt[tur]);
  p.setProperty('KLASOR_' + tur, alt.getId());
  return alt;
}

/** Sayfa açılırken çağrılır: okuma açık mı? */
function ayarlar() {
  const p = ozellikler_();
  const yz = !!(p.getProperty('ANTHROPIC_API_KEY') || p.getProperty('GEMINI_API_KEY'));
  return { ocr: yz || !!p.getProperty('VISION_API_KEY'), ses: yz, saglayicilar: saglayicilar_().map(x => x.ad) };
}

/** Tanımlı yapay zekâ sağlayıcıları, deneme sırasıyla. */
function saglayicilar_() {
  const p = ozellikler_();
  const liste = [];
  const claude = p.getProperty('ANTHROPIC_API_KEY'), gemini = p.getProperty('GEMINI_API_KEY');
  if (claude) liste.push({ ad: 'claude', anahtar: claude });
  if (gemini) liste.push({ ad: 'gemini', anahtar: gemini });
  if ((p.getProperty('AI_ONCELIK') || 'claude').toLowerCase() === 'gemini') liste.reverse();
  return liste;
}

/**
 * Metin (ve isteğe bağlı görüntüler) gönderip JSON cevap alır. Sırayla sağlayıcıları dener.
 * tur: 'hizli' (canlı), 'guclu' (son tarama, notlar, el yazısı)
 */
function yzJson_(istem, resimler, tur, enCok) {
  const p = ozellikler_();
  const liste = saglayicilar_();
  if (!liste.length) throw new Error('ANTHROPIC_API_KEY ya da GEMINI_API_KEY tanımlı değil');
  const hatalar = [];
  for (const s of liste) {
    try {
      if (s.ad === 'claude') {
        const model = tur === 'hizli' ? (p.getProperty('MODEL_SES') || 'claude-haiku-5-5') : (p.getProperty('MODEL') || 'claude-sonnet-5-5');
        const icerik = (resimler || []).map(b64 => ({ type: 'image', source: { type: 'base64', media_type: 'image/png', data: b64 } }));
        icerik.push({ type: 'text', text: istem });
        const r = claudeJson_(s.anahtar, model, icerik, enCok);
        r._kaynak = 'claude';
        return r;
      }
      const r = geminiJson_(s.anahtar, p.getProperty('GEMINI_MODEL') || 'gemini-flash-latest', istem, resimler, enCok);
      r._kaynak = 'gemini';
      return r;
    } catch (e) {
      hatalar.push(s.ad + ': ' + ((e && e.message) || e));
    }
  }
  throw new Error(hatalar.join(' | '));
}

function geminiJson_(anahtar, model, istem, resimler, enCok) {
  const parcalar = (resimler || []).map(b64 => ({ inline_data: { mime_type: 'image/png', data: b64 } }));
  parcalar.push({ text: istem });
  const yanit = UrlFetchApp.fetch('https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(model) + ':generateContent', {
    method: 'post',
    contentType: 'application/json',
    muteHttpExceptions: true,
    headers: { 'x-goog-api-key': anahtar },
    payload: JSON.stringify({
      contents: [{ role: 'user', parts: parcalar }],
      generationConfig: { responseMimeType: 'application/json', maxOutputTokens: enCok || 2000, temperature: 0.1 }
    })
  });
  if (yanit.getResponseCode() !== 200) {
    throw new Error('Gemini API ' + yanit.getResponseCode() + ': ' + yanit.getContentText().slice(0, 200));
  }
  const veri = JSON.parse(yanit.getContentText());
  const aday = (veri.candidates || [])[0];
  const metin = aday && aday.content && aday.content.parts ? aday.content.parts.map(x => x.text || '').join('') : '';
  if (!metin) throw new Error('Gemini boş cevap verdi' + (aday && aday.finishReason ? ' (' + aday.finishReason + ')' : ''));
  const m = metin.match(/\{[\s\S]*\}/);
  return m ? JSON.parse(m[0]) : {};
}

/** HTML formu Google Dokümanı olarak kaydeder. */
function formuKaydet(tur, baslik, html) {
  const f = klasor_(tur);
  const blob = Utilities.newBlob(html, 'text/html', 'form.html');
  const dosya = Drive.Files.create(
    { name: baslik, mimeType: MimeType.GOOGLE_DOCS, parents: [f.getId()] },
    blob
  );
  return { url: 'https://docs.google.com/document/d/' + dosya.id + '/edit' };
}

/** Klasördeki son 10 kaydı döndürür. */
function sonKayitlar(tur) {
  const it = klasor_(tur).getFiles();
  const liste = [];
  while (it.hasNext()) {
    const d = it.next();
    liste.push({ title: d.getName(), url: d.getUrl(), t: d.getLastUpdated().getTime() });
  }
  liste.sort((a, b) => b.t - a.t);
  return liste.slice(0, 10).map(x => ({ title: x.title, url: x.url }));
}

/** Terapilerim içindeki "Davranış Kliniği Verileri" tablosunu bulur, yoksa açar. */
function veriTablosu_() {
  const p = ozellikler_();
  const kayitli = p.getProperty('VERI_TABLOSU');
  if (kayitli) {
    try { return SpreadsheetApp.openById(kayitli); } catch (e) { /* silinmiş olabilir */ }
  }
  const kok = bulVeyaOlustur_(DriveApp.getRootFolder(), KLASOR.kok);
  const it = kok.getFilesByName('Davranış Kliniği Verileri');
  let ss;
  if (it.hasNext()) {
    ss = SpreadsheetApp.open(it.next());
  } else {
    ss = SpreadsheetApp.create('Davranış Kliniği Verileri');
    DriveApp.getFileById(ss.getId()).moveTo(kok);
  }
  p.setProperty('VERI_TABLOSU', ss.getId());
  return ss;
}

/**
 * Formdan gelen satırları ilgili sekmelere yazar.
 * liste: [{tab: "Köpek", rows: [{"Sütun adı": değer, ...}]}, ...]
 * Yeni sorular sütun olarak sona eklenir, eski kayıtlar bozulmaz.
 */
function tabloyaYaz(liste) {
  const kilit = LockService.getScriptLock();
  kilit.waitLock(20000);
  try {
    const ss = veriTablosu_();
    liste.forEach(parca => {
      if (!parca.rows || !parca.rows.length) return;
      let sh = ss.getSheetByName(parca.tab);
      if (!sh) { sh = ss.insertSheet(parca.tab); sh.setFrozenRows(1); }
      const sonSutun = sh.getLastColumn();
      const baslik = sonSutun ? sh.getRange(1, 1, 1, sonSutun).getValues()[0].map(String) : [];
      let degisti = false;
      parca.rows.forEach(r => Object.keys(r).forEach(k => {
        if (baslik.indexOf(k) < 0) { baslik.push(k); degisti = true; }
      }));
      if (baslik.length > sh.getMaxColumns()) sh.insertColumnsAfter(sh.getMaxColumns(), baslik.length - sh.getMaxColumns());
      if (degisti) sh.getRange(1, 1, 1, baslik.length).setValues([baslik]).setFontWeight('bold');
      const satirlar = parca.rows.map(r => baslik.map(k => (r[k] === undefined || r[k] === null) ? '' : r[k]));
      sh.getRange(sh.getLastRow() + 1, 1, satirlar.length, baslik.length).setValues(satirlar);
    });
    // Varsayılan boş "Sayfa1" sekmesini kaldır
    const bos = ss.getSheetByName('Sayfa1') || ss.getSheetByName('Sheet1');
    if (bos && ss.getSheets().length > 1 && bos.getLastRow() === 0) ss.deleteSheet(bos);
  } finally {
    kilit.releaseLock();
  }
}

/** El yazısı görüntülerini (base64 PNG) metne çevirir: {"1":"...","2":"..."} */
function elYazisiOku(istem, resimler) {
  const p = ozellikler_();
  if (saglayicilar_().length) return yzJson_(istem, resimler, 'guclu', 2000);
  const vision = p.getProperty('VISION_API_KEY');
  if (vision) return visionIleOku_(vision, resimler);
  throw new Error('El yazısı okuma için anahtar tanımlı değil');
}

function claudeJson_(anahtar, model, icerik, enCok) {
  const yanit = UrlFetchApp.fetch('https://api.anthropic.com/v1/messages', {
    method: 'post',
    contentType: 'application/json',
    muteHttpExceptions: true,
    headers: { 'x-api-key': anahtar, 'anthropic-version': '2023-06-01' },
    payload: JSON.stringify({ model: model, max_tokens: enCok || 2000, messages: [{ role: 'user', content: icerik }] })
  });
  if (yanit.getResponseCode() !== 200) {
    throw new Error('Claude API ' + yanit.getResponseCode() + ': ' + yanit.getContentText().slice(0, 200));
  }
  const metin = JSON.parse(yanit.getContentText()).content
    .filter(c => c.type === 'text').map(c => c.text).join('');
  const m = metin.match(/\{[\s\S]*\}/);
  return m ? JSON.parse(m[0]) : {};
}

function claudeIleOku_(anahtar, model, istem, resimler) {
  const icerik = resimler.map(b64 => ({ type: 'image', source: { type: 'base64', media_type: 'image/png', data: b64 } }));
  icerik.push({ type: 'text', text: istem });
  return claudeJson_(anahtar, model, icerik, 2000);
}

/**
 * Görüşme dökümünden formdaki boş sorulara cevap çıkarır.
 * dokum: görüşmenin yazıya dökülmüş metni (canlıda son birkaç dakika, son taramada tamamı)
 * sorular: [{id, s: soru, t: tür, o: seçenekler, u: birim}]  (yalnızca henüz boş olanlar)
 * son: true ise kayıt bitmiştir; daha güçlü model ve tüm döküm kullanılır.
 * Dönüş: {cevaplar: [{id, deger, alinti}]}
 */
function sesleDoldur(dokum, sorular, son) {
  if (!dokum || !sorular || !sorular.length) return { cevaplar: [] };
  const istem =
    'Aşağıda bir veteriner davranış kliniğinde hekim ile hayvan sahibi arasındaki görüşmenin otomatik yazıya dökülmüş metni var. ' +
    'Konuşmacılar ayrılmamıştır ve döküm hatalı kelimeler içerebilir.\n' +
    'Görevin: aşağıdaki form sorularından, dökümde AÇIKÇA cevaplananları doldurmak.\n' +
    'Kurallar:\n' +
    '- Dökümde cevabı olmayan soruyu atla. Tahmin etme, çıkarım yapma, genel bilgi ekleme.\n' +
    '- Tür yn: "Evet" ya da "Hayır". Tür r: seçeneklerden birini aynen yaz. Tür c: seçeneklerden uyanların dizisi.\n' +
    '- Tür num: sayı (ondalık için nokta). Birim (u) "yıl" ise ve süre ay ya da hafta olarak söylendiyse çevirme, "6 ay" biçiminde metin ver; yıl söylendiyse yalnızca sayı ver.\n' +
    '- Bazı soruların "m" alanında formda zaten yazılı olan değer var. Döküm aynı bilgiyi veriyorsa o soruyu atla; dökümde farklı ya da ek bilgi varsa yeni değeri ver.\n' +
    '- Tür t veya a: sahibinin söylediğini kısa ve aslına sadık yaz, yorum katma.\n' +
    '- Tür ehb: "E" (evet), "H" (hayır) ya da "B" (bilmiyorum).\n' +
    '- Tür tb: "satirlar" alanında sütun sırasına göre dizi dizisi ver.\n' +
    '- Görüşme tek ve uzun bir kayıttır; sorular sırayla sorulmamış olabilir, bilgiyi dökümün her yerinde ara.\n' +
    '- Tür d: YYYY-AA-GG biçiminde tarih.\n' +
    '- Her cevap için dökümden en fazla 8 kelimelik alıntı ver.\n' +
    'Yalnızca şu JSON nesnesini döndür: {"cevaplar":[{"id":"...","deger":...,"alinti":"..."}]}\n\n' +
    'SORULAR:\n' + JSON.stringify(sorular) + '\n\nDÖKÜM:\n' + dokum;
  const sonuc = yzJson_(istem, null, son ? 'guclu' : 'hizli', son ? 8000 : 2500);
  return { cevaplar: Array.isArray(sonuc.cevaplar) ? sonuc.cevaplar : [], kaynak: sonuc._kaynak };
}

/** Görüşme dökümünden hekim için önemli noktaları çıkarır: {ozet, notlar:[{baslik, madde}]} */
function sesNotlari(dokum, tur) {
  if (!dokum) return { ozet: '', notlar: [] };
  const istem =
    'Aşağıda bir veteriner davranış kliniğinde hekim ile ' + (tur === 'kedi' ? 'kedi' : 'köpek') +
    ' sahibi arasındaki görüşmenin otomatik yazıya dökülmüş metni var. Konuşmacılar ayrılmamıştır, döküm hatalı kelimeler içerebilir.\n' +
    'Hekim için kısa ve klinik notlar çıkar. Yalnızca dökümde geçen bilgileri yaz; tahmin, tanı ya da tedavi önerisi ekleme.\n' +
    'Kullanılabilecek başlıklar (dökümde bilgisi olmayanı atla): Başvuru nedeni, Problem davranış(lar), Tetikleyiciler, ' +
    'Sıklık ve şiddet, Başlangıç ve seyir, Önceki tedavi ve ilaçlar, Sağlık durumu, Ev ve bakım düzeni, ' +
    'Güvenlik riski (ısırma, çocuk, yaralanma), Sahibin beklentisi, Hekimin dikkatine.\n' +
    'Her madde tek cümle olsun.\n' +
    'Ayrıca "ayrinti" alanına görüşmenin yazılı bir özetini yaz: 2-4 paragraf, düz anlatım, üçüncü şahıs ("Sahip, köpeğin ... olduğunu belirtti"). ' +
    'Konuşmanın akışını koru, sahibin anlattıklarını ve hekimin sorduğu önemli noktaları aktar; dökümde olmayan bilgi ekleme. Paragrafları \\n ile ayır.\n' +
    'Yalnızca şu JSON nesnesini döndür: ' +
    '{"ozet":"2-3 cümlelik özet","ayrinti":"paragraflar","notlar":[{"baslik":"...","madde":"..."}]}\n\nDÖKÜM:\n' + String(dokum).slice(-150000);
  const sonuc = yzJson_(istem, null, 'guclu', 5000);
  return { ozet: String(sonuc.ozet || ''), ayrinti: String(sonuc.ayrinti || ''), notlar: Array.isArray(sonuc.notlar) ? sonuc.notlar : [], kaynak: sonuc._kaynak };
}

/** Önceki terapi dosyalarını Terapilerim/<Köpek|Kedi>/Ekler/<Kayıt No> klasörüne yükler. */
function dosyaYukle(tur, kayitNo, ad, mime, b64) {
  if (!kayitNo) throw new Error('Kayıt numarası yok');
  const ekler = bulVeyaOlustur_(klasor_(tur), 'Ekler');
  const hedef = bulVeyaOlustur_(ekler, String(kayitNo).replace(/[\\/:*?"<>|]/g, '-'));
  const blob = Utilities.newBlob(Utilities.base64Decode(b64), mime || 'application/octet-stream', ad || 'dosya');
  const d = hedef.createFile(blob);
  return { ad: d.getName(), url: d.getUrl(), klasor: hedef.getUrl() };
}

function visionIleOku_(anahtar, resimler) {
  const govde = {
    requests: resimler.map(b64 => ({
      image: { content: b64 },
      features: [{ type: 'DOCUMENT_TEXT_DETECTION' }],
      imageContext: { languageHints: ['tr'] }
    }))
  };
  const yanit = UrlFetchApp.fetch('https://vision.googleapis.com/v1/images:annotate?key=' + encodeURIComponent(anahtar), {
    method: 'post',
    contentType: 'application/json',
    muteHttpExceptions: true,
    payload: JSON.stringify(govde)
  });
  if (yanit.getResponseCode() !== 200) {
    throw new Error('Vision API ' + yanit.getResponseCode() + ': ' + yanit.getContentText().slice(0, 200));
  }
  const sonuc = {};
  (JSON.parse(yanit.getContentText()).responses || []).forEach((r, i) => {
    sonuc[String(i + 1)] = ((r.fullTextAnnotation && r.fullTextAnnotation.text) || '').trim();
  });
  return sonuc;
}

/* ===================== KAYNAK KÜTÜPHANESİ ===================== */

const PARCA_BOYU = 1800;     // her parçanın yaklaşık karakter sayısı
const PARCA_ORTUSME = 200;   // parçalar arası örtüşme

function kaynakKlasoru_() {
  return bulVeyaOlustur_(bulVeyaOlustur_(DriveApp.getRootFolder(), KLASOR.kok), 'Kaynaklar');
}

/** Kaynak dizini tablosu: "Parcalar" ve "Durum" sekmeleri. */
function dizin_() {
  const p = ozellikler_();
  let ss = null;
  const kayitli = p.getProperty('KAYNAK_DIZINI');
  if (kayitli) { try { ss = SpreadsheetApp.openById(kayitli); } catch (e) { ss = null; } }
  if (!ss) {
    const klasor = kaynakKlasoru_();
    const it = klasor.getFilesByName('_Kaynak Dizini (silmeyin)');
    if (it.hasNext()) ss = SpreadsheetApp.open(it.next());
    else {
      ss = SpreadsheetApp.create('_Kaynak Dizini (silmeyin)');
      DriveApp.getFileById(ss.getId()).moveTo(klasor);
    }
    p.setProperty('KAYNAK_DIZINI', ss.getId());
  }
  let parca = ss.getSheetByName('Parcalar');
  if (!parca) { parca = ss.insertSheet('Parcalar'); parca.appendRow(['dosyaId', 'kaynak', 'parca', 'metin', 'ara']); parca.setFrozenRows(1); }
  else if (parca.getRange(1, 5).getValue() !== 'ara') parca.getRange(1, 5).setValue('ara');
  let durum = ss.getSheetByName('Durum');
  if (!durum) { durum = ss.insertSheet('Durum'); durum.appendRow(['dosyaId', 'kaynak', 'surum', 'parca', 'durum', 'hata']); durum.setFrozenRows(1); }
  const bos = ss.getSheetByName('Sayfa1') || ss.getSheetByName('Sheet1');
  if (bos && ss.getSheets().length > 2) ss.deleteSheet(bos);
  return { ss: ss, parca: parca, durum: durum };
}

/** Uygulamadan gelen kaynağı Kaynaklar klasörüne kaydeder. */
function kaynakYukle(ad, mime, b64) {
  const blob = Utilities.newBlob(Utilities.base64Decode(b64), mime || 'application/octet-stream', ad || 'kaynak');
  const d = kaynakKlasoru_().createFile(blob);
  return { ad: d.getName(), url: d.getUrl() };
}

function kaynakDosyalari_() {
  const it = kaynakKlasoru_().getFiles(), liste = [];
  while (it.hasNext()) {
    const f = it.next();
    if (f.getName().indexOf('_Kaynak Dizini') === 0 || f.isTrashed()) continue;
    liste.push(f);
  }
  return liste;
}

/** Kaynakların listesi ve işlenme durumu. */
function kaynakListesi() {
  const dz = dizin_();
  const satirlar = dz.durum.getDataRange().getValues().slice(1);
  const durum = {};
  satirlar.forEach(r => { durum[r[0]] = { surum: String(r[2]), parca: r[3], durum: r[4], hata: r[5] }; });
  const dosyalar = kaynakDosyalari_().map(f => {
    const d = durum[f.getId()], surum = String(f.getLastUpdated().getTime());
    return { ad: f.getName(), url: f.getUrl(),
      durum: d && d.surum === surum ? d.durum : 'bekliyor', parca: d ? d.parca : 0, hata: d ? d.hata : '' };
  });
  const otomatik = ScriptApp.getProjectTriggers().some(t => t.getHandlerFunction() === 'kaynaklariIsle');
  return { dosyalar: dosyalar, otomatik: otomatik };
}

/** Düzenleyicide bir kere çalıştır: Kaynaklar klasörü saatte bir otomatik işlenir. */
function otomatikIslemeKur() {
  ScriptApp.getProjectTriggers().filter(t => t.getHandlerFunction() === 'kaynaklariIsle').forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('kaynaklariIsle').timeBased().everyHours(1).create();
  Logger.log('Otomatik işleme kuruldu: Kaynaklar klasörü saatte bir işlenecek.');
}

/** Dosyanın metnini çıkarır. PDF ve Word dosyaları geçici olarak Google Dokümanı'na çevrilir. */
function metinCikar_(f) {
  const mime = f.getMimeType();
  if (mime === MimeType.PLAIN_TEXT || /\.(txt|md)$/i.test(f.getName())) return f.getBlob().getDataAsString('UTF-8');
  if (mime === MimeType.GOOGLE_DOCS) return DocumentApp.openById(f.getId()).getBody().getText();
  const kopya = Drive.Files.copy({ name: '_gecici_' + f.getName(), mimeType: MimeType.GOOGLE_DOCS }, f.getId(), { ocrLanguage: 'en' });
  try {
    return DocumentApp.openById(kopya.id).getBody().getText();
  } finally {
    try { DriveApp.getFileById(kopya.id).setTrashed(true); } catch (e) { }
  }
}

function parcala_(metin) {
  const temiz = String(metin || '').replace(/\r/g, '').replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
  const parcalar = [];
  let i = 0;
  while (i < temiz.length) {
    let son = Math.min(temiz.length, i + PARCA_BOYU);
    if (son < temiz.length) {
      const k = temiz.lastIndexOf('\n', son);
      if (k > i + PARCA_BOYU * 0.6) son = k;
    }
    parcalar.push(temiz.slice(i, son).trim());
    if (son >= temiz.length) break;
    i = son - PARCA_ORTUSME;
  }
  return parcalar.filter(x => x.length > 40);
}

/**
 * Yeni ya da değişmiş kaynakları işler; silinen kaynakların parçalarını kaldırır.
 * Apps Script'in süre sınırı nedeniyle bir seferde ~4,5 dakika çalışır; kalan varsa tekrar çağrılır.
 */
function kaynaklariIsle() {
  const baslangic = Date.now();
  const kilit = LockService.getScriptLock();
  if (!kilit.tryLock(5000)) return { islenen: 0, kalan: -1, not: 'Başka bir işleme sürüyor' };
  try {
    const dz = dizin_();
    const dosyalar = kaynakDosyalari_();
    const mevcut = {};
    dosyalar.forEach(f => mevcut[f.getId()] = f);
    const durumVeri = dz.durum.getDataRange().getValues();
    const durum = {};
    durumVeri.slice(1).forEach((r, i) => durum[r[0]] = { satir: i + 2, surum: String(r[2]), durum: r[4] });

    // silinen ya da değişen dosyaların eski parçalarını temizle
    const yenilenecek = dosyalar.filter(f => !durum[f.getId()] || durum[f.getId()].surum !== String(f.getLastUpdated().getTime()));
    const silinecek = {};
    Object.keys(durum).forEach(id => { if (!mevcut[id]) silinecek[id] = true; });
    yenilenecek.forEach(f => silinecek[f.getId()] = true);
    if (Object.keys(silinecek).length) {
      const tum = dz.parca.getDataRange().getValues();
      const kalan = [tum[0]].concat(tum.slice(1).filter(r => !silinecek[r[0]]));
      if (kalan.length !== tum.length) {
        dz.parca.clearContents();
        dz.parca.getRange(1, 1, kalan.length, 5).setValues(kalan.map(r => r.slice(0, 5).concat(['', '', '', '', '']).slice(0, 5)));
      }
      const dKalan = [durumVeri[0]].concat(durumVeri.slice(1).filter(r => mevcut[r[0]]));
      if (dKalan.length !== durumVeri.length) {
        dz.durum.clearContents();
        dz.durum.getRange(1, 1, dKalan.length, 6).setValues(dKalan);
      }
    }

    let islenen = 0;
    for (const f of yenilenecek) {
      if (Date.now() - baslangic > 270000) break;
      const id = f.getId(), surum = String(f.getLastUpdated().getTime());
      let sonuc;
      try {
        const parcalar = parcala_(metinCikar_(f));
        if (!parcalar.length) throw new Error('Metin bulunamadı (taranmış resim olabilir)');
        const satirlar = parcalar.map((m, i) => [id, f.getName(), i + 1, m.slice(0, 45000), nrm_(m).slice(0, 45000)]);
        dz.parca.getRange(dz.parca.getLastRow() + 1, 1, satirlar.length, 5).setValues(satirlar);
        sonuc = [id, f.getName(), surum, parcalar.length, 'islendi', ''];
      } catch (e) {
        sonuc = [id, f.getName(), surum, 0, 'hata', String((e && e.message) || e).slice(0, 300)];
      }
      const tumDurum = dz.durum.getDataRange().getValues();
      const sira = tumDurum.findIndex((r, i) => i > 0 && r[0] === id);
      if (sira > 0) dz.durum.getRange(sira + 1, 1, 1, 6).setValues([sonuc]);
      else dz.durum.appendRow(sonuc);
      islenen++;
    }
    // eski sürümde işlenmiş parçaların arama sütununu doldur
    if (Date.now() - baslangic < 240000) {
      const son = dz.parca.getLastRow();
      if (son > 1) {
        const v = dz.parca.getRange(2, 4, son - 1, 2).getValues();
        if (v.some(r => r[0] && !r[1])) dz.parca.getRange(2, 5, son - 1, 1).setValues(v.map(r => [r[1] || nrm_(r[0]).slice(0, 45000)]));
      }
    }
    CacheService.getScriptCache().remove('dizin_surum');
    return { islenen: islenen, kalan: yenilenecek.length - islenen };
  } finally {
    kilit.releaseLock();
  }
}

const nrm_ = s => String(s || '').toLocaleLowerCase('tr').replace(/[^\p{L}\p{N}\s.-]/gu, ' ');

/** Basit puanlama ile en ilgili kaynak parçalarını bulur. */
function kaynakAra_(terimler, adet) {
  const dz = dizin_();
  const veri = dz.parca.getDataRange().getValues().slice(1);
  if (!veri.length) return [];
  const T = [...new Set(terimler.map(nrm_).map(t => t.trim()).filter(t => t.length > 2))];
  const df = {};
  const metinler = veri.map(r => r[4] ? String(r[4]) : nrm_(r[3]));
  T.forEach(t => { df[t] = metinler.reduce((n, m) => n + (m.indexOf(t) >= 0 ? 1 : 0), 0); });
  const N = veri.length;
  const puanli = veri.map((r, i) => {
    let p = 0;
    T.forEach(t => {
      if (!df[t]) return;
      const sayi = metinler[i].split(t).length - 1;
      if (sayi) p += (1 + Math.log(sayi)) * Math.log(1 + N / df[t]);
    });
    return { p: p, kaynak: r[1], parca: r[2], metin: String(r[3]) };
  }).filter(x => x.p > 0);
  puanli.sort((a, b) => b.p - a.p);
  return puanli.slice(0, adet || 14);
}

/**
 * Vaka özetine göre kaynaklardan öneri ve ilaç dozu üretir.
 * ozet: kimlik bilgisi içermeyen vaka özeti; tur: kopek/kedi; kilo: kg (yoksa null)
 */
function kararDestegi(ozet, tur, kilo) {
  if (!ozet) throw new Error('Vaka özeti boş');
  const hayvan = tur === 'kedi' ? 'kedi' : 'köpek';
  // 1) arama terimleri: yapay zekâya sormadan, yerel sözlükle (hızlı)
  const terimler = aramaTerimleri_(ozet, tur);
  const onbellek = CacheService.getScriptCache();
  const anahtar = 'kd_' + Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, tur + '|' + kilo + '|' + ozet)).slice(0, 22);
  const hazir = onbellek.get(anahtar);
  if (hazir) { try { return JSON.parse(hazir); } catch (e) {} }
  const parcalar = kaynakAra_(terimler, 10);
  const kaynakMetni = parcalar.map((x, i) => '[' + (i + 1) + '] ' + x.kaynak + ' — parça ' + x.parca + '\n' + x.metin).join('\n\n---\n\n');
  // 2) öneri
  const istem =
    'Sen bir veteriner davranış hekimine karar desteği veren yardımcısın. Kararı hekim verir.\n' +
    'Aşağıda bir ' + hayvan + ' vakasının özeti ve hekimin kendi kaynak kütüphanesinden bulunan parçalar var.\n' +
    'Kurallar:\n' +
    '- İlaç, doz, sıklık ve süre bilgisini YALNIZCA verilen kaynak parçalarından al. Kaynakta yoksa ilaç önerme; "bulunamayan" listesine yaz.\n' +
    '- Her ilacın kaynağını "[parça numarası] kaynak adı" biçiminde yaz.\n' +
    '- Doz kaynakta mg/kg ise ' + (kilo ? kilo + ' kg için' : 'kilo bilinmediği için yalnızca mg/kg olarak') + ' adım adım hesapla (ör. "1 mg/kg × 12 kg = 12 mg"). Aralık varsa aralığı koru.\n' +
    '- Türe (' + hayvan + ') uymayan doz verme. Kontrendikasyon, etkileşim ve izlem uyarılarını kaynaktan ekle.\n' +
    '- Değerlendirme ve yönetim önerileri vaka özetine ve kaynaklara dayansın; tıbbi nedenlerin (ağrı, endokrin vb.) dışlanması gerekiyorsa belirt.\n' +
    '- Türkçe yaz, kısa ve klinik ol.\n' +
    'Yalnızca şu JSON nesnesini döndür:\n' +
    '{"ozet":"1-2 cümle","degerlendirme":["..."],"yonetim":["..."],' +
    '"ilaclar":[{"ilac":"","endikasyon":"","doz":"kaynaktaki doz","hesap":"kiloya göre hesap","siklik":"","kaynak":"[n] kaynak","not":"uyarı/izlem"}],' +
    '"uyarilar":["..."],"bulunamayan":["kaynaklarda bulunamayan ama sorulması/bakılması gereken konu"],"kullanilan_kaynaklar":["[n] kaynak — parça"]}\n\n' +
    'VAKA ÖZETİ:\n' + String(ozet).slice(0, 14000) + '\n\nKAYNAK PARÇALARI:\n' + (kaynakMetni || '(kütüphanede ilgili parça bulunamadı)');
  const sonuc = yzJson_(istem, null, 'guclu', 3500);
  sonuc.kaynak_sayisi = parcalar.length;
  try { const j = JSON.stringify(sonuc); if (j.length < 90000) onbellek.put(anahtar, j, 21600); } catch (e) {}
  return sonuc;
}


/** Türkçe vaka özetinden kaynak araması için Türkçe ve İngilizce terimler çıkarır (yapay zekâ çağrısı yok). */
const TERIM_SOZLUGU_ = {
  'saldırgan': ['aggression', 'aggressive'], 'ısır': ['bite', 'biting', 'aggression'], 'hırla': ['growl', 'aggression'],
  'korku': ['fear', 'fearful'], 'kork': ['fear'], 'kaygı': ['anxiety'], 'anksiyete': ['anxiety'], 'stres': ['stress'],
  'ayrılık': ['separation anxiety', 'separation-related'], 'yalnız kal': ['separation', 'left alone'],
  'fobi': ['phobia'], 'gök gürültüsü': ['thunderstorm', 'noise phobia'], 'havai fişek': ['fireworks', 'noise aversion'], 'ses': ['noise'],
  'havla': ['barking', 'vocalization'], 'miyavla': ['vocalization', 'meowing'], 'uluma': ['howling', 'vocalization'],
  'tuvalet': ['house soiling', 'elimination'], 'idrar': ['urine', 'periuria', 'house soiling'], 'dışkı': ['feces', 'defecation', 'periuria'],
  'işaretle': ['marking', 'urine marking', 'spraying'], 'markala': ['marking', 'urine marking'], 'sprey': ['spraying', 'urine marking'],
  'tırmala': ['scratching'], 'yala': ['licking', 'acral lick'], 'tımar': ['overgrooming', 'psychogenic alopecia'], 'tüy yol': ['overgrooming', 'barbering'],
  'kuyruk kovala': ['tail chasing', 'compulsive'], 'kompulsif': ['compulsive disorder'], 'stereotip': ['stereotypic', 'compulsive'], 'takıntı': ['compulsive'],
  'çiğne': ['chewing', 'destructive'], 'yıkıcı': ['destructive'], 'kemir': ['chewing', 'destructive'], 'pika': ['pica'], 'yün em': ['wool sucking', 'pica'],
  'yabancı': ['stranger', 'unfamiliar people'], 'misafir': ['visitors', 'unfamiliar people'], 'çocuk': ['children', 'child'],
  'diğer köpek': ['dog-dog aggression', 'interdog'], 'köpeklere': ['dog-dog aggression', 'interdog'], 'diğer kedi': ['intercat aggression'], 'kedilere': ['intercat aggression'],
  'mama koru': ['food guarding', 'resource guarding'], 'kaynak koru': ['resource guarding'], 'eşya koru': ['possessive', 'resource guarding'],
  'oyun': ['play aggression', 'play'], 'okşa': ['petting-induced aggression'], 'yönlendir': ['redirected aggression'], 'territoryal': ['territorial'], 'bölge': ['territorial'],
  'tasma': ['leash reactivity', 'leash'], 'gezinti': ['walk', 'leash'], 'araba': ['car travel', 'motion sickness'], 'veteriner': ['veterinary visit', 'handling'],
  'tutul': ['handling', 'restraint'], 'tırnak kes': ['nail trimming', 'handling'], 'kovala': ['chasing', 'predatory'], 'av': ['predatory'],
  'ağrı': ['pain', 'pain-related'], 'yaşlı': ['senior', 'cognitive dysfunction'], 'bilişsel': ['cognitive dysfunction'], 'unutkan': ['cognitive dysfunction'],
  'gece': ['night waking', 'sleep'], 'uyku': ['sleep'], 'hiperaktif': ['hyperactivity', 'impulsivity'], 'dürtüsel': ['impulsivity'], 'dikkat': ['attention-seeking'],
  'iştah': ['appetite'], 'kilo': ['weight'], 'kısır': ['neutered', 'castration', 'spay'], 'kastrasyon': ['castration', 'neutered'], 'kızgın': ['estrus'],
  'hiperestezi': ['hyperesthesia'], 'nöbet': ['seizure'], 'epilep': ['epilepsy', 'seizure'], 'tiroid': ['thyroid', 'hypothyroidism'],
  'fluoksetin': ['fluoxetine'], 'klomipramin': ['clomipramine'], 'sertralin': ['sertraline'], 'paroksetin': ['paroxetine'], 'fluvoksamin': ['fluvoxamine'],
  'trazodon': ['trazodone'], 'gabapentin': ['gabapentin'], 'pregabalin': ['pregabalin'], 'klonidin': ['clonidine'], 'deksmedetomidin': ['dexmedetomidine'],
  'alprazolam': ['alprazolam'], 'lorazepam': ['lorazepam'], 'diazepam': ['diazepam'], 'klorazepat': ['clorazepate'], 'imipramin': ['imipramine'], 'amitriptilin': ['amitriptyline'],
  'selegilin': ['selegiline'], 'buspiron': ['buspirone'], 'melatonin': ['melatonin'], 'propranolol': ['propranolol'], 'mirtazapin': ['mirtazapine'],
  'fenobarbital': ['phenobarbital'], 'asepromazin': ['acepromazine'], 'venlafaksin': ['venlafaxine'], 'memantin': ['memantine'], 'fluoxetin': ['fluoxetine'],
  'feromon': ['pheromone'], 'feliway': ['feliway', 'pheromone'], 'adaptil': ['adaptil', 'pheromone'], 'kasozepin': ['alpha-casozepine'], 'zylkene': ['alpha-casozepine'],
  'triptofan': ['tryptophan'], 'diyet': ['diet'], 'ceza': ['punishment'], 'tasma şok': ['shock collar', 'punishment'], 'eğitim': ['training', 'behavior modification']
};
function aramaTerimleri_(ozet, tur) {
  const metin = nrm_(ozet);
  const out = [];
  const ara = ' ' + metin.replace(/\s+/g, ' ');
  Object.keys(TERIM_SOZLUGU_).forEach(k => { if (ara.indexOf(' ' + k) >= 0) out.push(k, ...TERIM_SOZLUGU_[k]); });
  // özetteki uzun kelimeler (Türkçe kaynaklar için); sık geçen form kelimeleri hariç
  const dur = new Set(['köpeğiniz', 'kediniz', 'evetse', 'hayırsa', 'herhangi', 'oluyor', 'olduğu', 'olarak', 'zaman', 'şekilde', 'durumda', 'genellikle', 'sırasında', 'tarihi', 'belirtiniz', 'açıklayınız']);
  const say = {};
  metin.split(/\s+/).forEach(w => { if (w.length >= 7 && !dur.has(w) && !/\d/.test(w)) say[w] = (say[w] || 0) + 1; });
  Object.keys(say).sort((a, b) => say[b] - say[a]).slice(0, 30).forEach(w => out.push(w));
  out.push(tur === 'kedi' ? 'feline' : 'canine', 'mg/kg', 'dose', 'treatment', 'behavior modification', 'desensitization', 'counterconditioning');
  return [...new Set(out)];
}

/**
 * Hekimin yazdığı ilaç ya da konuyu kaynak kütüphanesinde arar.
 * yz=false: yalnızca ilgili kaynak parçaları (hızlı). yz=true: parçalardan doz tablosu ve özet.
 */
function kaynakSorgu(soru, tur, kilo, yz) {
  soru = String(soru || '').trim().slice(0, 300);
  if (!soru) throw new Error('Aranacak bir şey yazın');
  const hayvan = tur === 'kedi' ? 'kedi' : 'köpek';
  const q = nrm_(soru).replace(/\s+/g, ' ').trim();
  const kelimeler = q.split(' ').filter(w => w.length >= 3);
  const terimler = kelimeler.slice();
  Object.keys(TERIM_SOZLUGU_).forEach(k => {
    if ((' ' + q).indexOf(' ' + k) >= 0 || kelimeler.some(w => w.length >= 5 && k.indexOf(w) === 0)) terimler.push(k, ...TERIM_SOZLUGU_[k]);
  });
  const anaTerimler = [...new Set(terimler)];
  // ana terimler ağır basar; tür ve doz kelimeleri yalnızca sıralamaya yardım eder
  let parcalar = kaynakAra_(anaTerimler, 40);
  const yardim = kaynakAra_([tur === 'kedi' ? 'feline' : 'canine', tur === 'kedi' ? 'kedi' : 'köpek', 'mg/kg', 'dose', 'doz'], 400);
  const puan = {};
  yardim.forEach(x => puan[x.kaynak + '#' + x.parca] = x.p);
  parcalar.forEach(x => x.p = x.p * 3 + (puan[x.kaynak + '#' + x.parca] || 0));
  parcalar.sort((a, b) => b.p - a.p);
  parcalar = parcalar.slice(0, 8);
  const ara = anaTerimler.map(t => nrm_(t).trim()).filter(Boolean);
  const alintilar = parcalar.map((x, i) => {
    const m = nrm_(x.metin);
    let yer = -1;
    ara.forEach(t => { const j = m.indexOf(t); if (j >= 0 && (yer < 0 || j < yer)) yer = j; });
    const bas = Math.max(0, yer - 200);
    return { no: i + 1, kaynak: x.kaynak, parca: x.parca, metin: (bas > 0 ? '…' : '') + x.metin.slice(bas, bas + 700) + (bas + 700 < x.metin.length ? '…' : '') };
  });
  const cevap = { soru: soru, terimler: anaTerimler.slice(0, 20), alintilar: alintilar };
  if (!yz || !parcalar.length) return cevap;

  const onbellek = CacheService.getScriptCache();
  const anahtar = 'ks_' + Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, tur + '|' + kilo + '|' + q)).slice(0, 22);
  const hazir = onbellek.get(anahtar);
  if (hazir) { try { cevap.sonuc = JSON.parse(hazir); return cevap; } catch (e) {} }
  const kaynakMetni = parcalar.map((x, i) => '[' + (i + 1) + '] ' + x.kaynak + ' — parça ' + x.parca + '\n' + x.metin).join('\n\n---\n\n');
  const istem =
    'Bir veteriner davranış hekimi kendi kaynak kütüphanesinde şunu arıyor: "' + soru + '". Hasta türü: ' + hayvan + '.\n' +
    'Aşağıda kütüphaneden bulunan parçalar var. Kurallar:\n' +
    '- YALNIZCA bu parçalardaki bilgiyi kullan. Parçalarda yoksa uydurma, "bulunamayan" listesine yaz.\n' +
    '- Aranan bir ilaçsa: endikasyonlar, ' + hayvan + ' için doz, sıklık, süre, kontrendikasyon, etkileşim ve izlem bilgisini ver. Başka türün dozunu bu türe aktarma; yalnızca diğer tür için verilmişse bunu açıkça yaz.\n' +
    '- Doz mg/kg ise ' + (kilo ? kilo + ' kg için' : 'kilo bilinmediği için yalnızca mg/kg olarak') + ' adım adım hesapla. Aralığı koru.\n' +
    '- Her bilginin kaynağını "[n] kaynak adı" biçiminde yaz. Türkçe, kısa ve klinik yaz.\n' +
    'Yalnızca şu JSON nesnesini döndür:\n' +
    '{"ozet":"1-3 cümle","ilaclar":[{"ilac":"","endikasyon":"","doz":"kaynaktaki doz","hesap":"kiloya göre hesap","siklik":"","kaynak":"[n] kaynak","not":"kontrendikasyon/etkileşim/izlem"}],' +
    '"degerlendirme":[],"yonetim":[],"uyarilar":["..."],"bulunamayan":["..."],"kullanilan_kaynaklar":["[n] kaynak — parça"]}\n\n' +
    'KAYNAK PARÇALARI:\n' + kaynakMetni;
  const sonuc = yzJson_(istem, null, 'hizli', 2500);
  try { const j = JSON.stringify(sonuc); if (j.length < 90000) onbellek.put(anahtar, j, 21600); } catch (e) {}
  cevap.sonuc = sonuc;
  return cevap;
}
