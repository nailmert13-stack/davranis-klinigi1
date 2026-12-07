"""terapi-formlari.html'den Apps Script ve Android sürümlerini üretir (yalnızca bağlantı katmanı değişir)."""
import os, re

BURASI = os.path.dirname(os.path.abspath(__file__))
KOK = os.path.dirname(BURASI)
SRC = os.path.join(BURASI, "terapi-formlari.html")
s = open(SRC, encoding="utf-8").read()

GAS = '''<script id="backend">
/* Apps Script sürümü: Drive, tablo ve el yazısı okuma Code.gs üzerinden */
const gs=(fn,...a)=>new Promise((ok,no)=>google.script.run.withSuccessHandler(ok).withFailureHandler(no)[fn](...a));
window.BK={drive:true,ocrOn:false,maxImages:8,noDrive:"Drive bağlantısı kurulamadı",
  async init(){const c=await gs("ayarlar");this.ocrOn=!!(c&&c.ocr)},
  save:(kind,title,html)=>gs("formuKaydet",kind,title,html),
  recent:kind=>gs("sonKayitlar",kind),
  writeSheets:list=>gs("tabloyaYaz",list),
  uploadFile:(kind,rid,name,mime,b64)=>gs("dosyaYukle",kind,rid,name,mime,b64),
  sesNotlari:(d,tur)=>gs("sesNotlari",d,tur),
  kaynakYukle:(ad,mime,b64)=>gs("kaynakYukle",ad,mime,b64),
  kaynakListesi:()=>gs("kaynakListesi"),
  kaynaklariIsle:()=>gs("kaynaklariIsle"),
  kararDestegi:(ozet,tur,kilo)=>gs("kararDestegi",ozet,tur,kilo),
  kaynakSorgu:(soru,tur,kilo,yz)=>gs("kaynakSorgu",soru,tur,kilo,yz),
  ocr:(prompt,canvases)=>gs("elYazisiOku",prompt,canvases.map(c=>c.toDataURL("image/png").split(",")[1])),
  errKind(e){return(e&&e.message||"hata").slice(0,120)}};
</script>'''

ANDROID = r'''<script id="backend">
/* Android uygulaması sürümü: el yazısı ve ses cihazda, kayıt ve tablo Apps Script üzerinden */
(()=>{const B=window.AndroidBridge,pend={},H={final:[],partial:[],state:[],status:[]};let n=0,cfg=null;
  if(B)B.onmessage=ev=>{let m;try{m=JSON.parse(ev.data)}catch(e){return}
    if(m.type==="event"){(H[m.kind]||[]).forEach(f=>{try{f(m)}catch(e){}});return}
    const p=pend[m.id];if(!p)return;delete pend[m.id];m.ok?p.ok(m.result):p.no(new Error(m.error||"hata"))};
  const nat=(op,args)=>new Promise((ok,no)=>{if(!B)return no(new Error("Uygulama köprüsü yok"));const id=++n;pend[id]={ok,no};B.postMessage(JSON.stringify({id,op,args}))});
  const api=async(islem,...args)=>{if(!cfg||!cfg.url)throw new Error("Apps Script adresi girilmemiş (Ayarlar)");
    const t=String(await nat("api",JSON.stringify({anahtar:cfg.key,islem,args}))||"");let j;
    try{j=JSON.parse(t)}catch(e){
      if(/accounts\.google|ServiceLogin|Sign in|Oturum aç/i.test(t))throw new Error("Bu adres Google girişi istiyor: «Herkes» erişimli dağıtımın adresini girin");
      if(/doPost/i.test(t))throw new Error("Apps Script'te doPost bulunamadı: yeni Code.gs'i yapıştırıp yeni sürüm dağıtın");
      throw new Error("Apps Script yanıtı okunamadı: "+t.replace(/<[^>]+>/g," ").replace(/\s+/g," ").trim().slice(0,120))}
    if(!j.ok)throw new Error(j.hata||"hata");return j.sonuc};
  window.BK={drive:false,ocrOn:!!B,sesOn:false,maxImages:30,noDrive:"Apps Script adresi ve anahtarı girilmemiş: Ayarlar'a dokunun",
    on:(k,f)=>{(H[k]=H[k]||[]).push(f)},
    settings:()=>nat("settings"),
    async init(){cfg=await nat("config");if(!cfg||!cfg.url)return;const a=await api("ayarlar");this.drive=true;this.sesOn=!!(a&&a.ses)},
    save:(kind,title,html)=>api("formuKaydet",kind,title,html),
    recent:kind=>api("sonKayitlar",kind),
    writeSheets:list=>api("tabloyaYaz",list),
    recognizeInk:items=>nat("ink",items),
    sesleDoldur:(d,q,son)=>api("sesleDoldur",d,q,!!son),
    sesNotlari:(d,tur)=>api("sesNotlari",d,tur),
    uploadFile:(kind,rid,name,mime,b64)=>api("dosyaYukle",kind,rid,name,mime,b64),
    kaynakYukle:(ad,mime,b64)=>api("kaynakYukle",ad,mime,b64),
    kaynakListesi:()=>api("kaynakListesi"),
    kaynaklariIsle:()=>api("kaynaklariIsle"),
    kararDestegi:(ozet,tur,kilo)=>api("kararDestegi",ozet,tur,kilo),
    kaynakSorgu:(soru,tur,kilo,yz)=>api("kaynakSorgu",soru,tur,kilo,yz),
    speech:{start:()=>nat("speechStart"),stop:()=>nat("speechStop")},
    errKind(e){return(e&&e.message||"hata").slice(0,140)}};
})();
</script>'''

def variant(adapter, extra_head=""):
    out = re.sub(r'<script id="backend">.*?</script>', lambda m: adapter, s, count=1, flags=re.S)
    assert out != s
    if extra_head:
        out = out.replace('<meta charset="utf-8">', '<meta charset="utf-8">\n' + extra_head, 1)
    return out

open(os.path.join(KOK, "apps-script", "Index.html"), "w", encoding="utf-8").write(variant(GAS, '<base target="_top">'))
open(os.path.join(KOK, "app", "src", "main", "assets", "index.html"), "w", encoding="utf-8").write(variant(ANDROID))
print("ok")
