// admin.html yönetim paneli.
// Tek şifreyle giriş; Faaliyet, Blog, Duyuru, Çalışmalarım, Yer ve Rota kayıtlarını ekle, düzenle, sil.
// Yer ve rota alanlarının haritası harita.js'ten gelir (DenDenHarita.temelHarita).
// Fotoğraflar telefonda küçültülüp yüklenir. Her kayıt GitHub'a tek commit olarak gider
// (api/icerik.js); Vercel siteyi 1-2 dakikada günceller. Çizimler sekmesi: editor/yonetim.js
import { BOLUMLER, benzersiz, markdownResimleri, tarihYaz, haritaKategorileri } from './bolumler.js';
import { fotoHazirla, base64Yap, kapakKopyalariHazirla, kapakKopyaYollari } from './foto.js';

const API = '/api/icerik';
// Bu sekmedeki kimlik (şifre ya da oturum anahtarı); Çizimler ve İstatistik de buradan okur.
const OTURUM = 'dendenYonetimSifresi';
// "Beni hatırla": 30 gün geçerli imzalı oturum anahtarı (api/oturum.js). Şifre hiçbir zaman localStorage'a yazılmaz.
const HATIRLA = 'dendenPanelAnahtari';
const ANAHTAR_ONEK = 'dd1.';
const anahtarMi = (kimlik) => typeof kimlik === 'string' && kimlik.startsWith(ANAHTAR_ONEK);
const SEKME = 'dendenYonetimSekme';
const SEKMELER = [...BOLUMLER.map((b) => b.anahtar), 'cizim', 'istatistik'];
const ID_KALIBI = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const ES_ZAMANLI_YUKLEME = 2;
const MARKED = 'https://cdn.jsdelivr.net/npm/marked/marked.min.js';
const KAYDEDILDI = 'Kaydedildi. Site 1-2 dakika içinde güncellenir.';

const SINIF = {
  girdi: 'w-full bg-bg text-text rounded-lg px-3 py-2.5 text-base border border-white/10 focus:border-accent focus:outline-none',
  etiket: 'block text-heading text-sm font-semibold mb-1',
  ipucu: 'text-text/60 text-xs mt-1',
  ana: 'bg-accent text-bg font-semibold px-4 py-2.5 rounded-lg hover:opacity-90 transition disabled:opacity-60',
  ikinci: 'bg-card text-text font-semibold px-4 py-2.5 rounded-lg border border-white/10 hover:bg-card/70 transition disabled:opacity-60',
  kucuk: 'bg-bg/70 text-text text-sm font-semibold px-3 py-2 rounded-lg border border-white/10 hover:border-accent transition',
  tehlike: 'text-danger-yazi text-sm font-semibold px-3 py-2 rounded-lg border border-danger/60 hover:bg-danger/10 transition'
};

const $ = (id) => document.getElementById(id);
const durum = { sifre: '', veriler: {}, icerikHatasi: '', sekme: 'faaliyetler', duzen: null, yukleniyor: false };
const onizlemeler = new Map(); // bu oturumda yüklenen fotoğraflar: yol -> yerel adres

// ---------------------------------------------------------------- yardımcılar

function h(etiket, ozellik = {}, ...cocuklar) {
  const dugum = document.createElement(etiket);
  for (const [ad, deger] of Object.entries(ozellik)) {
    if (deger === undefined || deger === null || deger === false) continue;
    if (ad === 'class') dugum.className = deger;
    else if (ad === 'text') dugum.textContent = deger;
    else if (ad === 'value') dugum.value = deger;
    else if (ad === 'checked') dugum.checked = Boolean(deger);
    else if (ad.startsWith('on')) dugum.addEventListener(ad.slice(2), deger);
    else dugum.setAttribute(ad, deger === true ? '' : deger);
  }
  for (const cocuk of cocuklar.flat()) {
    if (cocuk === null || cocuk === undefined || cocuk === false) continue;
    dugum.append(cocuk.nodeType ? cocuk : String(cocuk));
  }
  return dugum;
}

// replaceChildren, null'ı "null" yazısı olarak ekler; boş olanları atla.
function doldur(dugum, ...cocuklar) {
  dugum.replaceChildren(...cocuklar.flat().filter((c) => c !== null && c !== undefined && c !== false));
}

function bekle(ms) {
  return new Promise((coz) => setTimeout(coz, ms));
}

function bosMu(deger) {
  return deger === '' || deger === false || deger === null || deger === undefined ||
    (Array.isArray(deger) && deger.length === 0);
}

function kopya(deger) {
  return JSON.parse(JSON.stringify(deger));
}

function resimAdresi(yol) {
  return onizlemeler.get(yol) || yol;
}

function oturumOku() {
  try {
    return sessionStorage.getItem(OTURUM) || '';
  } catch (err) {
    return '';
  }
}

function anahtarOku() {
  try {
    const anahtar = localStorage.getItem(HATIRLA) || '';
    return anahtarMi(anahtar) ? anahtar : '';
  } catch (err) {
    return '';
  }
}

function anahtarYaz(deger) {
  try {
    if (deger) localStorage.setItem(HATIRLA, deger);
    else localStorage.removeItem(HATIRLA);
  } catch (err) {
    // Depolama kapalıysa hatırlanmaz; giriş yine bu sekmede çalışır.
  }
}

// Şifreyle 30 günlük oturum anahtarı alır; alınamazsa null (giriş yine şifreyle sürer).
async function anahtarAl(sifre) {
  try {
    const yanit = await fetch('/api/oturum', { method: 'POST', headers: { Authorization: 'Bearer ' + sifre } });
    const sonuc = await yanit.json().catch(() => null);
    return yanit.ok && sonuc && sonuc.ok && anahtarMi(sonuc.anahtar) ? sonuc.anahtar : null;
  } catch (err) {
    return null;
  }
}

function oturumYaz(deger) {
  try {
    if (deger) sessionStorage.setItem(OTURUM, deger);
    else sessionStorage.removeItem(OTURUM);
  } catch (err) {
    // Depolama kapalıysa şifre yalnızca bu sayfada kalır.
  }
}

let bildirimZamani = null;
function bildir(metin, hataMi = false, sure = 0) {
  const kutu = $('bildirim');
  kutu.textContent = metin;
  kutu.className = 'fixed left-4 right-4 bottom-5 z-[60] mx-auto max-w-md rounded-xl px-4 py-3 text-sm font-semibold shadow-lg ' +
    (hataMi ? 'bg-danger text-white' : 'bg-highlight text-bg');
  clearTimeout(bildirimZamani);
  bildirimZamani = setTimeout(() => kutu.classList.add('hidden'), sure || (hataMi ? 8000 : 4500));
}

async function api(yontem, { govde, sorgu = '' } = {}) {
  let yanit;
  try {
    yanit = await fetch(API + sorgu, {
      method: yontem,
      headers: {
        Authorization: 'Bearer ' + durum.sifre,
        ...(govde ? { 'Content-Type': 'application/json' } : {})
      },
      body: govde ? JSON.stringify(govde) : undefined
    });
  } catch (err) {
    throw new Error('Sunucuya ulaşılamadı. İnternet bağlantını kontrol edip tekrar dene.');
  }
  let sonuc = null;
  try {
    sonuc = await yanit.json();
  } catch (err) {
    sonuc = null;
  }
  if (!yanit.ok || !sonuc || !sonuc.ok) {
    const hata = new Error((sonuc && sonuc.hata) || `İşlem yapılamadı (${yanit.status}).`);
    hata.durum = yanit.status;
    hata.cakisma = Boolean(sonuc && sonuc.cakisma);
    throw hata;
  }
  return sonuc;
}

// Fotoğraf hazırlama + yükleme sırası: telefon belleği için aynı anda en fazla iki fotoğraf.
const kuyruk = [];
let aktifIs = 0;
function siraya(is) {
  return new Promise((coz, reddet) => {
    kuyruk.push({ is, coz, reddet });
    kuyrukIsle();
  });
}
function kuyrukIsle() {
  while (aktifIs < ES_ZAMANLI_YUKLEME && kuyruk.length) {
    const { is, coz, reddet } = kuyruk.shift();
    aktifIs++;
    is().then(coz, reddet).finally(() => {
      aktifIs--;
      kuyrukIsle();
    });
  }
}

let fotoSayaci = 0;
// Seçilen dosya için yükleme kaydı: { no, durum: sirada|yukleniyor|hazir|hata, sha, uzanti, onizleme }
// secenek.kopyalar: kapak için -kucuk.webp ve -paylasim.jpg de yüklenir (foto.kopyalar = { kucuk, paylasim } sha'ları).
function yeniFoto(dosya, guncelle, secenek = {}) {
  const foto = {
    no: ++fotoSayaci, dosya, durum: 'sirada', sha: '', uzanti: '', onizleme: '', hata: '', bitti: null,
    kopyaIste: Boolean(secenek.kopyalar), kopyalar: null
  };
  foto.bitti = fotoIsle(foto, guncelle);
  return foto;
}

async function blobYukle(blob) {
  const sonuc = await api('POST', { govde: { islem: 'foto', veri: await base64Yap(blob) } });
  return sonuc.sha;
}

// Kapak kopyaları üretilemez ya da yüklenemezse kapak yine kaydedilir; site o zaman kapağın kendisini gösterir.
async function kopyalariYukle(blob) {
  try {
    const { kucuk, paylasim } = await kapakKopyalariHazirla(blob);
    return {
      kucuk: kucuk ? await blobYukle(kucuk) : null,
      paylasim: paylasim ? await blobYukle(paylasim) : null
    };
  } catch (hata) {
    if (hata.durum === 401) throw hata;
    console.warn('Kapak kopyaları hazırlanamadı:', hata);
    return { kucuk: null, paylasim: null };
  }
}

// Bölümün kopyalı kapak alanlarındaki kopya yolları (silinirken onlar da gider)
function kapakKopyalari(bolum, kayit) {
  return bolum.alanlar
    .filter((a) => a.tur === 'kapak' && a.kopyalar)
    .flatMap((a) => kapakKopyaYollari(kayit && kayit[a.anahtar]));
}

function fotoIsle(foto, guncelle) {
  foto.durum = 'sirada';
  foto.hata = '';
  return siraya(async () => {
    foto.durum = 'yukleniyor';
    guncelle();
    if (!foto.blob) {
      const hazir = await fotoHazirla(foto.dosya);
      foto.blob = hazir.blob;
      foto.uzanti = hazir.uzanti;
      foto.onizleme = URL.createObjectURL(hazir.blob);
      guncelle();
    }
    if (!foto.sha) foto.sha = await blobYukle(foto.blob);
    if (foto.kopyaIste && !foto.kopyalar) foto.kopyalar = await kopyalariYukle(foto.blob);
    foto.durum = 'hazir';
  }).catch((hata) => {
    foto.durum = 'hata';
    foto.hata = hata.message;
    if (hata.durum === 401) oturumDustu();
  }).finally(guncelle);
}

function fotoTekrarDene(foto, guncelle) {
  foto.bitti = fotoIsle(foto, guncelle);
  guncelle();
}

function fotoDurumYazisi(foto) {
  if (foto.durum === 'sirada') return 'Sırada…';
  if (foto.durum === 'yukleniyor') return 'Yükleniyor…';
  if (foto.durum === 'hata') return 'Yüklenemedi';
  return '';
}

function dosyaSecici(cokluMu, secilince) {
  const girdi = h('input', { type: 'file', accept: 'image/*', class: 'sr-only', tabindex: '-1', multiple: cokluMu });
  girdi.addEventListener('change', () => {
    const dosyalar = [...girdi.files];
    girdi.value = '';
    if (dosyalar.length) secilince(dosyalar);
  });
  return girdi;
}

// ---------------------------------------------------------------- giriş / çıkış

function girisGoster(mesaj = '') {
  $('panel').classList.add('hidden');
  $('cikisBtn').classList.add('hidden');
  $('girisFormu').classList.remove('hidden');
  $('girisHata').textContent = mesaj;
  $('girisBtn').disabled = false;
  $('girisBtn').textContent = 'Giriş';
}

async function icerigiGetir() {
  durum.yukleniyor = true;
  durum.icerikHatasi = '';
  BOLUMLER.forEach(listeCiz);
  try {
    const sonuc = await api('GET');
    durum.veriler = sonuc.dosyalar;
  } catch (hata) {
    if (hata.durum === 401) {
      oturumDustu();
      return;
    }
    durum.icerikHatasi = hata.message;
  } finally {
    durum.yukleniyor = false;
  }
  BOLUMLER.forEach(listeCiz);
}

// kimlik: şifre ya da hatırlanan oturum anahtarı. hatirla: şifreyle girildiyse 30 günlük anahtar alınıp saklanır.
async function girisYap(kimlik, { hatirla = false } = {}) {
  let sifre = kimlik;
  durum.sifre = kimlik;
  let sonuc = null;
  let icerikHatasi = '';
  try {
    sonuc = await api('GET');
  } catch (hata) {
    // Şifre, GitHub'a bakılmadan önce kontrol edilir: 5xx ise şifre doğrudur, sorun GitHub ayarındadır.
    if (!hata.durum || hata.durum < 500 || /YONETIM_SIFRESI/.test(hata.message)) {
      durum.sifre = '';
      oturumYaz('');
      if (anahtarMi(kimlik)) anahtarYaz(''); // süresi dolmuş ya da geçersiz anahtar unutulur
      throw hata;
    }
    icerikHatasi = hata.message;
  }
  if (!anahtarMi(kimlik)) {
    const anahtar = hatirla ? await anahtarAl(kimlik) : null;
    anahtarYaz(anahtar || '');
    if (anahtar) sifre = anahtar; // bundan sonra istekler şifreyle değil anahtarla gider
  }
  durum.sifre = sifre;
  oturumYaz(sifre);
  durum.veriler = sonuc ? sonuc.dosyalar : {};
  durum.icerikHatasi = icerikHatasi;
  $('girisFormu').classList.add('hidden');
  $('panel').classList.remove('hidden');
  $('cikisBtn').classList.remove('hidden');
  $('girisSifre').value = '';
  BOLUMLER.forEach(listeCiz);
  sekmeAc(durum.sekme, { zorla: true });
  document.dispatchEvent(new CustomEvent('yonetim:giris', { detail: { sifre } }));
}

function cikisYap(mesaj = '') {
  durum.sifre = '';
  durum.veriler = {};
  durum.duzen = null;
  oturumYaz('');
  anahtarYaz('');
  document.dispatchEvent(new CustomEvent('yonetim:cikis'));
  girisGoster(mesaj);
}

function oturumDustu() {
  cikisYap('Oturum düştü, şifreni tekrar gir.');
}

// ---------------------------------------------------------------- sekmeler

function sekmeAc(sekme, { zorla = false } = {}) {
  if (!SEKMELER.includes(sekme)) sekme = 'faaliyetler';
  if (!zorla && sekme === durum.sekme) return;
  if (durum.duzen && durum.duzen.kirli && !window.confirm('Kaydedilmemiş değişiklikler silinsin mi?')) return;
  if (durum.duzen) {
    const eskiBolum = durum.duzen.bolum;
    durum.duzen = null;
    listeCiz(eskiBolum);
  }
  durum.sekme = sekme;
  try {
    sessionStorage.setItem(SEKME, sekme);
  } catch (err) {
    // önemli değil
  }
  document.querySelectorAll('.sekmeBtn').forEach((btn) => {
    const secili = btn.dataset.sekme === sekme;
    btn.classList.toggle('bg-accent', secili);
    btn.classList.toggle('text-bg', secili);
    btn.classList.toggle('bg-card', !secili);
    btn.classList.toggle('text-text', !secili);
    btn.setAttribute('aria-selected', secili ? 'true' : 'false');
  });
  SEKMELER.forEach((ad) => $('bolum-' + ad).classList.toggle('hidden', ad !== sekme));
  if (sekme === 'cizim') document.dispatchEvent(new CustomEvent('yonetim:cizimler', { detail: { sifre: durum.sifre } }));
  if (sekme === 'istatistik') document.dispatchEvent(new CustomEvent('yonetim:istatistik', { detail: { sifre: durum.sifre } }));
}

// ---------------------------------------------------------------- liste

function bolumBul(anahtar) {
  return BOLUMLER.find((b) => b.anahtar === anahtar);
}

function uyariKutusu(metin, tekrarDene) {
  return h('div', { class: 'bg-danger/15 border border-danger/50 rounded-xl p-4 space-y-3' },
    h('p', { class: 'text-text text-sm font-semibold', text: metin }),
    tekrarDene ? h('button', { type: 'button', class: SINIF.kucuk, text: 'Tekrar dene', onclick: tekrarDene }) : null);
}

function listeCiz(bolum) {
  const kap = $('bolum-' + bolum.anahtar);
  if (durum.duzen && durum.duzen.bolum === bolum) return;
  const dosya = durum.veriler[bolum.anahtar];
  const kayitlar = dosya && Array.isArray(dosya.veri) ? dosya.veri : null;

  const ust = h('div', { class: 'flex items-center justify-between gap-3 mb-4' },
    h('h2', { class: 'text-heading text-xl font-bold' }, bolum.baslik,
      kayitlar ? h('span', { class: 'text-text/60 text-sm font-semibold ml-2', text: `(${kayitlar.length})` }) : null),
    h('button', {
      type: 'button', class: SINIF.ana, disabled: !kayitlar,
      text: `+ Yeni ${bolum.tekil.toLocaleLowerCase('tr-TR')}`,
      onclick: () => duzenleyiciAc(bolum, null)
    }));

  const govde = [];
  if (durum.yukleniyor) govde.push(h('p', { class: 'text-text/70', text: 'Yükleniyor…' }));
  else if (durum.icerikHatasi) govde.push(uyariKutusu(durum.icerikHatasi, icerigiGetir));
  else if (dosya && dosya.hata) govde.push(uyariKutusu(dosya.hata, icerigiGetir));
  else if (!kayitlar) govde.push(h('p', { class: 'text-text/70', text: 'Yükleniyor…' }));
  else if (!kayitlar.length) govde.push(h('p', { class: 'text-text/70', text: `Henüz hiç kayıt yok. "+ Yeni ${bolum.tekil.toLocaleLowerCase('tr-TR')}" ile başla.` }));
  else {
    govde.push(h('div', { class: 'space-y-3' }, kayitlar.map((kayit) => kayitKarti(bolum, kayit))));
  }
  doldur(kap, ust, ...govde);
}

// Kartın altında kısa not: faaliyette "rota var", rotada "Bağlı faaliyet bulunamadı, yeniden seç".
function listeNotuCiz(bolum, kayit) {
  const not = bolum.listeNotu ? bolum.listeNotu(kayit, durum.veriler) : null;
  if (!not) return null;
  return h('p', {
    class: 'text-xs font-semibold mt-0.5 ' + (not.tur === 'uyari' ? 'text-danger-yazi' : 'text-highlight'),
    text: (not.tur === 'uyari' ? '⚠ ' : '') + not.metin
  });
}

function kayitKarti(bolum, kayit) {
  const resim = bolum.listeResmi(kayit);
  const kucukResim = resim
    ? h('div', { class: 'w-16 h-16 sm:w-20 sm:h-20 rounded-lg bg-bg/60 overflow-hidden shrink-0' },
      h('img', { src: resimAdresi(resim), alt: '', loading: 'lazy', class: 'w-full h-full object-cover', onerror: (e) => { e.target.style.visibility = 'hidden'; } }))
    : null;
  const baslik = bolum.listeBasligi(kayit);
  return h('article', { class: 'bg-card rounded-xl p-3 flex items-center gap-3' },
    kucukResim,
    h('div', { class: 'min-w-0 flex-1' },
      h('p', { class: 'text-heading font-bold truncate', text: baslik }),
      h('p', { class: 'text-text/70 text-xs sm:text-sm truncate', text: bolum.listeAlti(kayit) }),
      listeNotuCiz(bolum, kayit)),
    h('div', { class: 'flex flex-col sm:flex-row gap-2 shrink-0' },
      h('button', { type: 'button', class: SINIF.kucuk, text: 'Düzenle', onclick: () => duzenleyiciAc(bolum, kayit) }),
      h('button', { type: 'button', class: SINIF.tehlike, text: 'Sil', onclick: (e) => kayitSil(bolum, kayit, e.currentTarget) })));
}

// ---------------------------------------------------------------- kaydetme

// Listede bu kayıt dışındakiler (liste yenilenmişse aynı içerikli kopya da dışarıda kalır).
function digerKayitlar(liste, kayit) {
  if (!kayit) return liste.slice();
  const metin = JSON.stringify(kayit);
  return liste.filter((k) => k !== kayit && JSON.stringify(k) !== metin);
}

function islemUygula(bolum, liste, islem) {
  const yeni = liste.slice();
  if (islem.tur === 'ekle') {
    if (bolum.idli && yeni.some((k) => k.id === islem.kayit.id)) {
      // Addan üretilen id: bu arada aynı adla kayıt eklenmişse sonuna -2 eklenir.
      if (bolum.otomatikId) {
        islem.kayit.id = benzersiz(islem.kayit.id, new Set(yeni.map((k) => k.id)));
        yeni.unshift(islem.kayit);
        return yeni;
      }
      throw new Error(`"${islem.kayit.id}" kısa adı zaten kullanılıyor. Başka bir kısa ad yaz.`);
    }
    yeni.unshift(islem.kayit);
    return yeni;
  }
  const eskiMetin = JSON.stringify(islem.eski);
  const sira = bolum.idli
    ? yeni.findIndex((k) => k.id === islem.eski.id)
    : yeni.findIndex((k) => JSON.stringify(k) === eskiMetin);
  if (sira < 0) {
    if (islem.tur === 'sil') return yeni;
    throw new Error('Bu kayıt bu arada başka bir yerden değiştirilmiş ya da silinmiş. Sayfayı yenileyip tekrar dene.');
  }
  if (islem.tur === 'sil') yeni.splice(sira, 1);
  else yeni[sira] = islem.kayit;
  return yeni;
}

// Çakışma olursa (dosya başka yerden değişmişse) güncel hali alıp işlemi yeniden uygular.
async function islemGonder(bolum, islem, { ekler = [], silinecekler = [], ozet }) {
  for (let deneme = 0; ; deneme++) {
    const mevcut = durum.veriler[bolum.anahtar];
    if (!mevcut || !Array.isArray(mevcut.veri)) throw new Error((mevcut && mevcut.hata) || 'Liste yüklenemedi.');
    const veri = islemUygula(bolum, mevcut.veri, islem);
    try {
      const sonuc = await api('POST', {
        govde: { islem: 'kaydet', dosya: bolum.anahtar, veri, sha: mevcut.sha, ekler, silinecekler, ozet }
      });
      durum.veriler[bolum.anahtar] = { veri, sha: sonuc.sha };
      return;
    } catch (hata) {
      if (hata.durum === 401) {
        oturumDustu();
        throw new Error('Oturum düştü.');
      }
      if (!hata.cakisma || deneme >= 2) throw hata;
      await bekle(1200 * (deneme + 1));
      const taze = await api('GET', { sorgu: '?dosya=' + bolum.anahtar });
      durum.veriler[bolum.anahtar] = taze.dosyalar[bolum.anahtar];
    }
  }
}

async function kayitSil(bolum, kayit, dugme) {
  const ad = bolum.listeBasligi(kayit);
  const digerleri = digerKayitlar(durum.veriler[bolum.anahtar].veri, kayit);
  const fotolar = bolum.fotolar(kayit).filter((yol) => bolum.sahipMi && bolum.sahipMi(kayit, yol, digerleri));
  // Kapak kopyaları (-kucuk.webp, -paylasim.jpg) da gider; soruda sayılmaz. Olmayan dosyayı sunucu atlar.
  const kopyalar = kapakKopyalari(bolum, kayit).filter((yol) => bolum.sahipMi && bolum.sahipMi(kayit, yol, digerleri));
  const rotaSayisi = bolum.anahtar === 'faaliyetler' ? bagliRotalar(kayit.id).length : 0;
  const soru = `"${ad}" silinsin mi?` + (fotolar.length ? ` Fotoğrafları da silinir (${fotolar.length}).` : '') +
    (rotaSayisi ? ` Bu faaliyete bağlı ${rotaSayisi} rota var; bağlantıları kopar (rotalar silinmez).` : '');
  if (!window.confirm(soru)) return;
  dugme.disabled = true;
  dugme.textContent = 'Siliniyor…';
  try {
    await islemGonder(bolum, { tur: 'sil', eski: kayit }, {
      silinecekler: [...fotolar, ...kopyalar],
      ozet: bolum.ozet('silindi', kayit)
    });
    BOLUMLER.forEach(listeCiz);
    bildir('Silindi. Site 1-2 dakika içinde güncellenir.');
  } catch (hata) {
    if (!durum.sifre) return;
    dugme.disabled = false;
    dugme.textContent = 'Sil';
    bildir(hata.message, true);
  }
}

// ---------------------------------------------------------------- düzenleyici: alanlar

function alanKutusu(alan, girdiId, ...icerik) {
  return h('div', { class: alan.yarim ? 'sm:col-span-1' : 'sm:col-span-2' },
    alan.tur === 'onay' ? null : h('label', { for: girdiId, class: SINIF.etiket },
      alan.etiket, alan.zorunlu ? h('span', { class: 'text-accent', text: ' *' }) : null),
    ...icerik,
    alan.ipucu ? h('p', { class: SINIF.ipucu, text: alan.ipucu }) : null);
}

let alanSayaci = 0;
function alanOlustur(d, alan) {
  const id = 'alan-' + (++alanSayaci);
  const deger = d.kayit[alan.anahtar];
  const olusturucu = ALAN_TURLERI[alan.tur];
  return olusturucu(d, alan, id, deger);
}

function basitAlan(alan, dugum, girdi, oku, ekstra = {}) {
  return {
    alan, dugum, oku,
    odak: () => girdi.focus(),
    dogrula: () => (alan.zorunlu && bosMu(oku()) ? `"${alan.etiket}" boş olamaz.` : ''),
    yaz(b) {
      const deger = oku();
      if (alan.istegeBagli && bosMu(deger) && !(b.eski && alan.anahtar in b.eski)) delete b.kayit[alan.anahtar];
      else b.kayit[alan.anahtar] = deger;
    },
    ...ekstra
  };
}

const ALAN_TURLERI = {
  metin(d, alan, id, deger) {
    const listeId = alan.oneriler ? id + '-oneri' : null;
    const girdi = h('input', {
      id, type: alan.tip || 'text', class: SINIF.girdi, value: deger ?? '', placeholder: alan.yerTutucu,
      list: listeId, autocomplete: 'off', inputmode: alan.tip === 'url' ? 'url' : null
    });
    const oneriler = alan.oneriler
      ? h('datalist', { id: listeId }, [...new Set([...alan.oneriler, ...durum.veriler[d.bolum.anahtar].veri.map((k) => k[alan.anahtar])])]
        .filter((o) => typeof o === 'string' && o).map((o) => h('option', { value: o })))
      : null;
    return basitAlan(alan, alanKutusu(alan, id, girdi, oneriler), girdi, () => girdi.value.trim());
  },

  // tamSayi: Türkçe yazım — nokta ve boşluk binlik ayırıcı, virgül ondalık; sonuç tam sayıya yuvarlanır.
  sayi(d, alan, id, deger) {
    let gosterim = deger === undefined || deger === null ? '' : String(deger);
    if (alan.tamSayi && typeof deger === 'number' && Number.isFinite(deger)) {
      gosterim = deger.toLocaleString('tr-TR', { maximumFractionDigits: 0 });
    }
    const girdi = h('input', { id, type: 'text', inputmode: 'decimal',class: SINIF.girdi, value: gosterim });
    const oku = () => {
      let metin = girdi.value.trim();
      if (!metin) return alan.bos ?? '';
      if (alan.tamSayi) {
        metin = metin.replace(/[.\s]/g, '').replace(',', '.');
        return metin ? Math.round(Number(metin)) : NaN;
      }
      return Number(metin.replace(',', '.'));
    };
    return basitAlan(alan, alanKutusu(alan, id, girdi), girdi, oku, {
      dogrula: () => {
        const v = oku();
        if (Number.isNaN(v)) return `"${alan.etiket}" bir sayı olmalı.`;
        return alan.dogrula ? alan.dogrula(v) || '' : '';
      }
    });
  },

  // Saat + dakika kutuları; kayda toplam dakika yazılır (sayı). İkisi de boşsa ya da 0'sa boş sayılır.
  sure(d, alan, id, deger) {
    const dk = typeof deger === 'number' && deger > 0 ? Math.round(deger) : 0;
    const kutu = (ek, ad, value) => h('input', {
      id: id + ek, type: 'text', inputmode: 'numeric', autocomplete: 'off', class: SINIF.girdi, value, 'aria-label': `${alan.etiket} (${ad})`
    });
    const saat = kutu('', 'saat', dk ? String(Math.floor(dk / 60)) : '');
    const dakika = kutu('-dk', 'dakika', dk ? String(dk % 60) : '');
    const sayi = (girdi) => {
      const metin = girdi.value.trim();
      return /^\d*$/.test(metin) ? Number(metin) : NaN;
    };
    const oku = () => sayi(saat) * 60 + sayi(dakika) || '';
    const ikili = h('div', { class: 'grid grid-cols-2 gap-2' },
      [[saat, 'saat'], [dakika, 'dakika']].map(([girdi, ad]) => h('div', { class: 'flex items-center gap-2' },
        girdi, h('span', { class: 'text-text/70 text-sm', text: ad }))));
    return basitAlan(alan, alanKutusu(alan, id, ikili), saat, oku, {
      dogrula: () => {
        const s = sayi(saat);
        const m = sayi(dakika);
        if (Number.isNaN(s) || Number.isNaN(m)) return `"${alan.etiket}" için yalnızca tam sayı yaz (örn. 4 saat 30 dakika).`;
        if (m > 59) return `"${alan.etiket}": dakika 0–59 arası olmalı.`;
        if (s * 60 + m > alan.enFazlaSaat * 60) return `"${alan.etiket}" en fazla ${alan.enFazlaSaat} saat olabilir.`;
        return '';
      }
    });
  },

  tarih(d, alan, id, deger) {
    const girdi = h('input', { id, type: 'date', class: SINIF.girdi, value: deger || '' });
    return basitAlan(alan, alanKutusu(alan, id, girdi), girdi, () => girdi.value);
  },

  saat(d, alan, id, deger) {
    const girdi = h('input', { id, type: 'time', class: SINIF.girdi, value: deger || '' });
    return basitAlan(alan, alanKutusu(alan, id, girdi), girdi, () => girdi.value);
  },

  uzun(d, alan, id, deger) {
    const girdi = h('textarea', { id, rows: alan.satir || 4, class: SINIF.girdi + ' leading-relaxed', value: deger ?? '' });
    girdi.value = deger ?? '';
    return basitAlan(alan, alanKutusu(alan, id, girdi), girdi, () => girdi.value.trim());
  },

  liste(d, alan, id, deger) {
    const girdi = h('input', { id, type: 'text', class: SINIF.girdi, value: Array.isArray(deger) ? deger.join(', ') : '', placeholder: alan.yerTutucu, autocomplete: 'off' });
    const oku = () => girdi.value.split(',').map((s) => s.trim()).filter(Boolean);
    return basitAlan(alan, alanKutusu(alan, id, girdi), girdi, oku);
  },

  etiketler(d, alan, id, deger) {
    const liste = Array.isArray(deger) ? deger.slice() : [];
    const anaVar = liste.length && alan.secenekler.some((s) => s.deger === liste[0]);
    const secim = h('select', { id, class: SINIF.girdi },
      h('option', { value: '', text: 'Seçilmedi' }),
      alan.secenekler.map((s) => h('option', { value: s.deger, text: s.ad })));
    secim.value = anaVar ? liste[0] : '';
    const ek = h('input', {
      type: 'text', class: SINIF.girdi, placeholder: alan.ekYerTutucu || 'Ek etiketler', autocomplete: 'off',
      value: (anaVar ? liste.slice(1) : liste).join(', '), 'aria-label': 'Ek etiketler'
    });
    const oku = () => {
      const sonuc = secim.value ? [secim.value] : [];
      for (const e of ek.value.split(',').map((s) => s.trim().toLocaleLowerCase('tr-TR')).filter(Boolean)) {
        if (!sonuc.includes(e)) sonuc.push(e);
      }
      return sonuc;
    };
    const dugum = alanKutusu(alan, id, h('div', { class: 'grid grid-cols-1 gap-2' }, secim, ek),
      h('p', { class: SINIF.ipucu, text: 'İlk etiket kartta rozet olarak görünür.' }));
    return basitAlan(alan, dugum, secim, oku);
  },

  onay(d, alan, id, deger) {
    const kutu = h('input', { id, type: 'checkbox', class: 'w-5 h-5 accent-[#F3701E] shrink-0', checked: Boolean(deger) });
    const dugum = alanKutusu(alan, id,
      h('label', { for: id, class: 'flex items-center gap-3 text-text font-semibold cursor-pointer select-none' }, kutu, alan.etiket));
    return basitAlan(alan, dugum, kutu, () => kutu.checked);
  },

  kisaAd(d, alan, id, deger) {
    const yeniMi = !d.eski;
    const girdi = h('input', {
      id, type: 'text', class: SINIF.girdi + (yeniMi ? '' : ' opacity-70'), value: deger || '',
      readonly: !yeniMi, autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false'
    });
    const adres = h('p', { class: SINIF.ipucu });
    const adresYaz = () => {
      adres.textContent = yeniMi
        ? `Sayfa adresi: ${alan.sayfa}?id=${girdi.value || '…'} · Fotoğraf klasörü de bu adla açılır.`
        : 'Fotoğraf klasörü bu ada bağlı olduğu için değiştirilemez.';
    };
    let elleYazildi = Boolean(deger);
    girdi.addEventListener('input', () => {
      elleYazildi = true;
      adresYaz();
    });
    adresYaz();
    const kullanilanlar = () => new Set(durum.veriler[d.bolum.anahtar].veri.filter((k) => k !== d.eski).map((k) => k.id));
    const sonuc = basitAlan(alan, alanKutusu(alan, id, girdi, adres), girdi, () => girdi.value.trim(), {
      dogrula() {
        const v = girdi.value.trim();
        if (!v) return '"Kısa ad" boş olamaz.';
        if (!ID_KALIBI.test(v)) return 'Kısa ad yalnızca küçük harf, rakam ve tire içerebilir (örn. hemite-2026).';
        if (yeniMi && kullanilanlar().has(v)) return `"${v}" kısa adı zaten kullanılıyor. Başka bir kısa ad yaz.`;
        return '';
      },
      // Başlık/tarih değişince, elle yazılmadıysa kısa adı öner.
      oner(taslak) {
        if (!yeniMi || elleYazildi) return;
        const taban = d.bolum.idKaynagi(taslak);
        girdi.value = taban ? benzersiz(taban, kullanilanlar()) : '';
        adresYaz();
      }
    });
    return sonuc;
  },

  kapak(d, alan, id, deger) {
    const st = { yol: deger || '', foto: null };
    const resimKutusu = h('div', { class: 'relative w-full sm:w-80 aspect-video rounded-lg bg-bg/60 border border-white/10 overflow-hidden flex items-center justify-center' });
    const dugmeler = h('div', { class: 'flex flex-wrap gap-2 mt-2' });
    const guncelle = () => {
      const kaynak = st.foto ? st.foto.onizleme : (st.yol ? resimAdresi(st.yol) : '');
      const durumYazisi = st.foto ? fotoDurumYazisi(st.foto) : '';
      doldur(resimKutusu, 
        kaynak ? h('img', { src: kaynak, alt: '', class: 'w-full h-full object-cover' })
          : h('span', { class: 'text-text/50 text-sm', text: st.foto ? 'Hazırlanıyor…' : 'Fotoğraf yok' }),
        durumYazisi ? h('span', {
          class: 'absolute inset-x-0 bottom-0 text-xs font-semibold px-2 py-1 ' + (st.foto.durum === 'hata' ? 'bg-danger text-white' : 'bg-bg/80 text-text'),
          text: st.foto.durum === 'hata' ? `${durumYazisi}: ${st.foto.hata}` : durumYazisi
        }) : null);
      const secici = dosyaSecici(false, (dosyalar) => {
        st.foto = yeniFoto(dosyalar[0], guncelle, { kopyalar: Boolean(alan.kopyalar) });
        d.kirli = true;
        guncelle();
      });
      doldur(dugmeler, 
        h('label', { class: SINIF.kucuk + ' cursor-pointer' }, st.yol || st.foto ? 'Değiştir' : 'Fotoğraf seç', secici),
        st.foto && st.foto.durum === 'hata'
          ? h('button', { type: 'button', class: SINIF.kucuk, text: 'Tekrar dene', onclick: () => fotoTekrarDene(st.foto, guncelle) }) : null,
        st.yol || st.foto ? h('button', {
          type: 'button', class: SINIF.tehlike, text: 'Kaldır',
          onclick: () => {
            st.yol = '';
            st.foto = null;
            d.kirli = true;
            guncelle();
          }
        }) : null);
    };
    guncelle();
    return {
      alan, foto: true,
      dugum: alanKutusu(alan, id, resimKutusu, dugmeler),
      odak: () => resimKutusu.scrollIntoView({ block: 'center' }),
      dogrula: () => '',
      bekleyenler: () => (st.foto ? [st.foto] : []),
      yaz(b) {
        if (st.foto) {
          const yol = b.bolum.fotoYolu(b.kayit, 'kapak', 0, st.foto.uzanti, b.digerleri);
          b.ekle(yol, st.foto);
          b.kayit[alan.anahtar] = yol;
        } else {
          b.kayit[alan.anahtar] = st.yol;
        }
        // Kapak değişti ya da kaldırıldıysa eski kopyalar silinir; yenileri (üretildiyse) aynı commit'e eklenir.
        // Sunucu, aynı commit'te yeniden eklenen yolu silmez.
        if (alan.kopyalar && (st.foto || st.yol !== (deger || ''))) {
          for (const kopya of kapakKopyaYollari(deger)) b.sil(kopya);
          if (st.foto) {
            const [kucuk, paylasim] = kapakKopyaYollari(b.kayit[alan.anahtar]);
            const shalar = st.foto.kopyalar || {};
            if (shalar.kucuk) b.ekle(kucuk, { sha: shalar.kucuk });
            else b.sil(kucuk);
            if (shalar.paylasim) b.ekle(paylasim, { sha: shalar.paylasim });
            else b.sil(paylasim);
          }
        }
      }
    };
  },

  galeri(d, alan, id, deger) {
    const ogeler = (Array.isArray(deger) ? deger : []).map((kaynak) => ({
      kaynak,
      yol: typeof kaynak === 'string' ? kaynak : (kaynak && kaynak.url) || '',
      aciklama: typeof kaynak === 'string' ? '' : (kaynak && kaynak.aciklama) || '',
      foto: null
    }));
    const izgara = h('div', { class: 'grid grid-cols-2 sm:grid-cols-3 gap-3' });
    const ekle = h('div', { class: 'mt-3' });
    const guncelle = () => {
      doldur(izgara, ...ogeler.map((oge, sira) => {
        const kaynak = oge.foto ? oge.foto.onizleme : resimAdresi(oge.yol);
        const durumYazisi = oge.foto ? fotoDurumYazisi(oge.foto) : '';
        const tasi = (yon) => {
          const hedef = sira + yon;
          if (hedef < 0 || hedef >= ogeler.length) return;
          [ogeler[sira], ogeler[hedef]] = [ogeler[hedef], ogeler[sira]];
          d.kirli = true;
          guncelle();
        };
        const aciklama = h('input', {
          type: 'text', class: SINIF.girdi + ' text-sm py-2', value: oge.aciklama, placeholder: 'Açıklama', 'aria-label': `${sira + 1}. fotoğrafın açıklaması`,
          oninput: (e) => { oge.aciklama = e.target.value; }
        });
        return h('div', { class: 'bg-bg/50 rounded-lg p-2 space-y-2' },
          h('div', { class: 'relative aspect-square rounded-md overflow-hidden bg-bg/70 flex items-center justify-center' },
            kaynak ? h('img', { src: kaynak, alt: '', loading: 'lazy', class: 'w-full h-full object-cover' })
              : h('span', { class: 'text-text/50 text-xs', text: 'Hazırlanıyor…' }),
            h('span', { class: 'absolute top-1 left-1 bg-bg/80 text-text text-xs font-bold rounded px-1.5 py-0.5', text: String(sira + 1) }),
            durumYazisi ? h('span', {
              class: 'absolute inset-x-0 bottom-0 text-xs font-semibold px-2 py-1 ' + (oge.foto.durum === 'hata' ? 'bg-danger text-white' : 'bg-bg/80 text-text'),
              text: durumYazisi
            }) : null),
          h('div', { class: 'flex gap-1' },
            h('button', { type: 'button', class: SINIF.kucuk + ' px-2 flex-1', text: '◀', 'aria-label': 'Sola taşı', disabled: sira === 0, onclick: () => tasi(-1) }),
            h('button', { type: 'button', class: SINIF.kucuk + ' px-2 flex-1', text: '▶', 'aria-label': 'Sağa taşı', disabled: sira === ogeler.length - 1, onclick: () => tasi(1) }),
            oge.foto && oge.foto.durum === 'hata'
              ? h('button', { type: 'button', class: SINIF.kucuk + ' px-2 flex-1', text: '↻', 'aria-label': 'Tekrar dene', onclick: () => fotoTekrarDene(oge.foto, guncelle) }) : null,
            h('button', {
              type: 'button', class: SINIF.tehlike + ' px-2 flex-1', text: '✕', 'aria-label': 'Fotoğrafı kaldır',
              onclick: () => {
                ogeler.splice(sira, 1);
                d.kirli = true;
                guncelle();
              }
            })),
          aciklama);
      }));
      if (!ogeler.length) izgara.append(h('p', { class: 'text-text/60 text-sm col-span-full', text: 'Henüz fotoğraf yok.' }));
      doldur(ekle, h('label', { class: SINIF.kucuk + ' cursor-pointer inline-block' }, '+ Fotoğraf ekle',
        dosyaSecici(true, (dosyalar) => {
          for (const dosya of dosyalar) ogeler.push({ kaynak: null, yol: '', aciklama: '', foto: yeniFoto(dosya, guncelle) });
          d.kirli = true;
          guncelle();
        })),
      h('span', { class: SINIF.ipucu + ' ml-2', text: 'Birden fazla seçebilirsin.' }));
    };
    guncelle();
    return {
      alan, foto: true,
      dugum: alanKutusu(alan, id, izgara, ekle),
      odak: () => izgara.scrollIntoView({ block: 'center' }),
      dogrula: () => '',
      bekleyenler: () => ogeler.filter((o) => o.foto).map((o) => o.foto),
      yaz(b) {
        b.kayit[alan.anahtar] = ogeler.map((oge) => {
          let yol = oge.yol;
          if (oge.foto) {
            yol = b.bolum.fotoYolu(b.kayit, 'galeri', b.siradakiNo(), oge.foto.uzanti, b.digerleri);
            b.ekle(yol, oge.foto);
          }
          const aciklama = oge.aciklama.trim();
          if (oge.kaynak && typeof oge.kaynak === 'object') return { ...oge.kaynak, url: yol, aciklama };
          return aciklama ? { url: yol, aciklama } : yol;
        });
      }
    };
  },

  // Harita kategorisi (harita.js): ikonlu, tek seçim
  haritaKategori(d, alan, id, deger) {
    const kategoriler = haritaKategorileri();
    let secili = deger || '';
    const grup = h('div', { id, role: 'radiogroup', 'aria-label': alan.etiket, tabindex: '-1', class: 'grid grid-cols-2 sm:grid-cols-3 gap-2' });
    const ciz = () => doldur(grup, kategoriler.map((k) => {
      const sec = k.key === secili;
      const ikon = h('span', { class: 'w-5 h-5 shrink-0 [&>svg]:w-full [&>svg]:h-full', 'aria-hidden': 'true' });
      ikon.innerHTML = k.icon;
      return h('button', {
        type: 'button', role: 'radio', 'aria-checked': String(sec),
        class: 'flex items-center gap-2 min-h-[48px] px-3 rounded-lg border text-sm font-semibold text-left transition ' +
          (sec ? 'bg-heading text-[#172525] border-heading' : 'bg-bg text-text border-white/10 hover:border-accent'),
        onclick: () => {
          secili = k.key;
          d.kirli = true;
          ciz();
        }
      }, ikon, k.ad);
    }));
    ciz();
    if (!kategoriler.length) grup.append(h('p', { class: 'text-text/70 text-sm', text: 'Kategoriler yüklenemedi (harita.js).' }));
    return basitAlan(alan, alanKutusu(alan, id, grup), grup, () => secili);
  },

  // Faaliyetler listesinden seçim (ad + tarih) ya da "Yok"
  faaliyetSec(d, alan, id, deger) {
    const dosya = durum.veriler.faaliyetler;
    const faaliyetler = (dosya && Array.isArray(dosya.veri) ? dosya.veri : [])
      .filter((f) => f && f.id)
      .slice()
      .sort((a, b) => String(b.tarih || '').localeCompare(String(a.tarih || '')));
    const secim = h('select', { id, class: SINIF.girdi },
      h('option', { value: '', text: 'Yok' }),
      faaliyetler.map((f) => h('option', { value: f.id, text: [f.rota || f.id, tarihYaz(f.tarih)].filter(Boolean).join(' · ') })));
    // Bağlı faaliyet silinmiş ya da kısa adı değişmişse eski değer listede kalır ve uyarı çıkar.
    const kayip = Boolean(deger) && !faaliyetler.some((f) => f.id === deger);
    if (kayip) secim.append(h('option', { value: deger, text: `${deger} (bulunamadı)` }));
    secim.value = deger || '';
    const uyari = h('p', { class: 'text-danger-yazi text-sm font-semibold mt-1', role: 'alert', text: '⚠ Bağlı faaliyet bulunamadı, yeniden seç.' });
    const uyariGuncelle = () => uyari.classList.toggle('hidden', !(kayip && secim.value === deger));
    secim.addEventListener('change', uyariGuncelle);
    uyariGuncelle();
    return basitAlan(alan, alanKutusu(alan, id, secim, uyari), secim, () => secim.value);
  },

  // Faaliyet formunda: bu faaliyete bağlı rotalar (kayda yazılmaz) + "Bu faaliyete rota ekle"
  bagliRotalar(d, alan, id) {
    const H = window.DenDenHarita;
    const kutu = h('div', { id, tabindex: '-1', class: 'bg-bg/60 rounded-lg border border-white/10 p-3 space-y-3' });
    if (!d.eski || !d.eski.id) {
      kutu.append(h('p', { class: 'text-text/70 text-sm', text: 'Rota eklemek için önce faaliyeti kaydet.' }));
    } else {
      const rotalar = bagliRotalar(d.eski.id);
      kutu.append(rotalar.length
        ? h('ul', { class: 'space-y-2' }, rotalar.map((rota) => h('li', { class: 'flex items-center gap-3' },
          h('div', { class: 'min-w-0 flex-1' },
            h('p', { class: 'text-heading font-semibold truncate', text: rota.ad || rota.id }),
            h('p', { class: 'text-text/70 text-xs', text: H && Array.isArray(rota.noktalar) ? H.kmYaz(H.km(rota.noktalar)) : '' })),
          h('button', {
            type: 'button', class: 'text-accent text-sm font-semibold underline-offset-2 hover:underline min-h-[44px] px-2 shrink-0',
            text: 'Rotayı düzenle →', onclick: () => formaGec('rotalar', rota)
          }))))
        : h('p', { class: 'text-text/70 text-sm', text: 'Bu faaliyete bağlı rota yok.' }));
      kutu.append(h('button', {
        type: 'button', class: SINIF.kucuk + ' min-h-[44px]', text: '+ Bu faaliyete rota ekle',
        onclick: () => formaGec('rotalar', null, { faaliyet: d.eski.id, ad: d.eski.rota || '' })
      }));
    }
    return {
      alan, dugum: alanKutusu(alan, id, kutu),
      oku: () => undefined,
      odak: () => kutu.focus(),
      dogrula: () => '',
      yaz() {} // kayda yazılmaz: bağlantı rotanın "faaliyet" alanında tutulur
    };
  },

  // Konum: haritaya dokun → iğne (sürüklenebilir); konumum; koordinat/Google linki yapıştır; Nominatim araması.
  // Kayda lat ve lng olarak yazılır.
  konum(d, alan, id) {
    const st = {
      lat: Number.isFinite(d.kayit.lat) ? d.kayit.lat : null,
      lng: Number.isFinite(d.kayit.lng) ? d.kayit.lng : null
    };
    const varMi = () => st.lat !== null && st.lng !== null;
    let L = null;
    let harita = null;
    let igne = null;

    const arama = h('input', {
      id, type: 'search', class: SINIF.girdi, placeholder: 'Yer adıyla ara ve Enter’a bas',
      enterkeyhint: 'search', autocomplete: 'off', 'aria-label': 'Yer adıyla ara'
    });
    const sonuclar = h('div', { class: 'space-y-1' });
    const haritaKutusu = h('div', { class: 'w-full h-72 sm:h-80 rounded-lg overflow-hidden border border-white/10 bg-bg', role: 'region', 'aria-label': 'Konum haritası' });
    const koordinat = h('p', { class: 'text-text text-sm font-mono break-all', 'aria-live': 'polite' });
    const yapistir = h('input', {
      type: 'text', class: SINIF.girdi + ' flex-1 min-w-[12rem]', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false',
      placeholder: 'Koordinat ya da Google Haritalar linki yapıştır', 'aria-label': 'Koordinat ya da Google Haritalar linki'
    });
    const konumDugmesi = h('button', { type: 'button', class: SINIF.kucuk + ' min-h-[48px] px-4', text: 'Konumumu kullan' });
    const mesaj = h('p', { class: SINIF.ipucu, 'aria-live': 'polite' });
    const mesajYaz = (metin, hataMi = false) => {
      mesaj.textContent = metin;
      mesaj.className = hataMi ? 'text-danger-yazi text-xs font-semibold mt-1' : SINIF.ipucu;
    };

    const koordinatYaz = () => {
      koordinat.textContent = varMi()
        ? `${st.lat.toFixed(6)}, ${st.lng.toFixed(6)}`
        : 'Henüz konum yok: haritaya dokunarak iğne bırak.';
    };

    const igneKoy = () => {
      if (!harita || !varMi()) return;
      if (igne) {
        igne.setLatLng([st.lat, st.lng]);
        return;
      }
      igne = L.marker([st.lat, st.lng], {
        draggable: true, autoPan: true, keyboard: false,
        icon: L.divIcon({ className: '', html: '<div class="dh-igne"></div>', iconSize: [30, 36], iconAnchor: [15, 33] })
      }).addTo(harita);
      igne.on('dragend', () => {
        const p = igne.getLatLng();
        st.lat = koordinatYuvarla(p.lat);
        st.lng = koordinatYuvarla(p.lng);
        d.kirli = true;
        koordinatYaz();
      });
    };

    const konumaGit = (lat, lng, yakinlas = true) => {
      st.lat = koordinatYuvarla(lat);
      st.lng = koordinatYuvarla(lng);
      d.kirli = true;
      koordinatYaz();
      igneKoy();
      if (harita && yakinlas) harita.setView([st.lat, st.lng], Math.max(harita.getZoom() || 0, 15));
    };

    // Yapıştırılan koordinat / link
    const yapistirileniDene = (hataGoster) => {
      const metin = yapistir.value.trim();
      if (!metin) return;
      const sonuc = koordinatCoz(metin);
      if (sonuc) {
        konumaGit(sonuc[0], sonuc[1]);
        yapistir.value = '';
        mesajYaz('İğne yapıştırılan konuma taşındı.');
      } else if (hataGoster) {
        mesajYaz(/goo\.gl|maps\.app/i.test(metin)
          ? 'Kısa linkin içinde koordinat yok. Google Haritalar’da noktaya basılı tut, çıkan koordinatı kopyalayıp buraya yapıştır.'
          : 'Bunun içinde koordinat bulamadım. Örnek: 36.92, 36.03', true);
      }
    };
    // Yapıştırınca hemen; elle yazarken yarım koordinata gitmesin diye Enter'ı ya da alandan çıkmayı bekler.
    yapistir.addEventListener('input', (e) => {
      e.stopPropagation();
      if (e.inputType === 'insertFromPaste' || e.inputType === 'insertReplacementText') yapistirileniDene(true);
    });
    yapistir.addEventListener('change', (e) => {
      e.stopPropagation();
      yapistirileniDene(true);
    });
    yapistir.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter') return;
      e.preventDefault();
      yapistirileniDene(true);
    });

    // Nominatim: yalnızca Enter'a basınca
    let aramaNo = 0;
    const ara = async () => {
      const sorgu = arama.value.trim();
      if (!sorgu) return;
      const no = ++aramaNo;
      doldur(sonuclar, h('p', { class: 'text-text/70 text-sm', text: 'Aranıyor…' }));
      try {
        const yanit = await fetch('https://nominatim.openstreetmap.org/search?format=jsonv2&limit=5&accept-language=tr&q=' + encodeURIComponent(sorgu));
        if (!yanit.ok) throw new Error(String(yanit.status));
        const liste = await yanit.json();
        if (no !== aramaNo) return;
        if (!Array.isArray(liste) || !liste.length) {
          doldur(sonuclar, h('p', { class: 'text-text/70 text-sm', text: 'Bulunamadı. Başka bir adla dene ya da haritaya dokun.' }));
          return;
        }
        doldur(sonuclar, liste.map((yer) => h('button', {
          type: 'button',
          class: 'block w-full text-left bg-bg/70 text-text text-sm rounded-lg px-3 py-3 border border-white/10 hover:border-accent',
          text: yer.display_name,
          onclick: () => {
            konumaGit(Number(yer.lat), Number(yer.lon));
            doldur(sonuclar);
          }
        })), h('p', { class: 'text-text/50 text-[11px]', text: 'Arama: © OpenStreetMap katkıcıları (Nominatim)' }));
      } catch (hata) {
        if (no === aramaNo) doldur(sonuclar, h('p', { class: 'text-danger-yazi text-sm font-semibold', text: 'Arama yapılamadı. İnternet bağlantını kontrol et.' }));
      }
    };
    arama.addEventListener('input', (e) => e.stopPropagation());
    arama.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter') return;
      e.preventDefault();
      ara();
    });

    konumDugmesi.addEventListener('click', () => {
      if (!navigator.geolocation) {
        mesajYaz('Tarayıcın konum özelliğini desteklemiyor.', true);
        return;
      }
      konumDugmesi.disabled = true;
      konumDugmesi.textContent = 'Konum alınıyor…';
      navigator.geolocation.getCurrentPosition((konum) => {
        konumDugmesi.disabled = false;
        konumDugmesi.textContent = 'Konumumu kullan';
        konumaGit(konum.coords.latitude, konum.coords.longitude);
        mesajYaz('İğne şu anki konumuna kondu.');
      }, () => {
        konumDugmesi.disabled = false;
        konumDugmesi.textContent = 'Konumumu kullan';
        mesajYaz('Konumun alınamadı. Konum iznini kontrol et.', true);
      }, { enableHighAccuracy: true, timeout: 15000, maximumAge: 30000 });
    });

    koordinatYaz();
    // Tam ekranda harita + alttaki şerit (arama, koordinat, Konumumu kullan) birlikte ekranı kaplar.
    const serit = h('div', { class: 'dh-arac-serit space-y-2 mt-2' },
      arama, sonuclar, koordinat,
      h('div', { class: 'flex flex-wrap gap-2' }, konumDugmesi, h('div', { class: 'dh-tam-ekranda-gizle flex-1 min-w-[12rem] flex' }, yapistir)),
      mesaj);
    const tamKutu = h('div', { class: 'dh-tam-kutu' }, haritaKutusu, serit);
    haritaHazirla(haritaKutusu, tamKutu, (lib, m) => {
      L = lib;
      harita = m;
      if (varMi()) harita.setView([st.lat, st.lng], 15);
      else harita.setView(VARSAYILAN_MERKEZ, 8);
      igneKoy();
      harita.on('click', (e) => konumaGit(e.latlng.lat, e.latlng.lng, false));
    });

    const dugum = alanKutusu(alan, id, tamKutu,
      h('p', { class: SINIF.ipucu, text: 'Haritaya dokununca iğne düşer; iğneyi sürükleyerek düzeltebilirsin. Sol üstteki düğmeyle tam ekran açılır.' }));
    return {
      alan, dugum,
      oku: () => (varMi() ? [st.lat, st.lng] : null),
      odak: () => haritaKutusu.scrollIntoView({ block: 'center' }),
      dogrula: () => (alan.zorunlu && !varMi() ? `"${alan.etiket}" boş olamaz: haritaya dokunarak iğne bırak.` : ''),
      yaz(b) {
        delete b.kayit[alan.anahtar];
        b.kayit.lat = st.lat;
        b.kayit.lng = st.lng;
      }
    };
  },

  // Rota çizgisi: GPX yükle ya da haritada çiz. Noktalar [lat, lng] ya da [lat, lng, yükseklik].
  rota(d, alan, id, deger) {
    let noktalar = (Array.isArray(deger) ? deger : [])
      .filter((p) => Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1]))
      .map((p) => p.slice(0, 3));
    let ciziyor = false;
    let L = null;
    let harita = null;
    let katman = null; // { golge, cizgi, bas, son, koseler }

    const haritaKutusu = h('div', { id, tabindex: '-1', class: 'w-full h-80 sm:h-96 rounded-lg overflow-hidden border border-white/10 bg-bg', role: 'region', 'aria-label': 'Rota haritası' });
    const bilgi = h('p', { class: 'text-highlight text-sm font-semibold', 'aria-live': 'polite' });
    const mesaj = h('p', { class: SINIF.ipucu, 'aria-live': 'polite' });
    const mesajYaz = (metin, hataMi = false) => {
      mesaj.textContent = metin;
      mesaj.className = hataMi ? 'text-danger-yazi text-xs font-semibold mt-1' : SINIF.ipucu;
    };
    const dugmeSinifi = SINIF.kucuk + ' min-h-[48px] px-4 inline-flex items-center justify-center disabled:opacity-40';
    const gpxGirdi = h('input', { type: 'file', accept: GPX_KABUL, class: 'sr-only', tabindex: '-1' });
    const gpxDugmesi = h('label', { class: dugmeSinifi + ' cursor-pointer' }, 'GPX yükle', gpxGirdi);
    const cizDugmesi = h('button', { type: 'button', class: dugmeSinifi });
    const geriDugmesi = h('button', { type: 'button', class: dugmeSinifi, text: 'Son noktayı geri al' });
    const temizleDugmesi = h('button', { type: 'button', class: SINIF.tehlike + ' min-h-[48px] px-4 disabled:opacity-40', text: 'Temizle' });

    const sigdir = () => {
      if (!harita) return;
      if (noktalar.length >= 2) harita.fitBounds(noktalar.map((p) => [p[0], p[1]]), { padding: [30, 30], maxZoom: 16 });
      else if (noktalar.length === 1) harita.setView([noktalar[0][0], noktalar[0][1]], 15);
      else harita.setView(VARSAYILAN_MERKEZ, 8);
    };

    const guncelle = () => {
      const H = window.DenDenHarita;
      const ozet = H ? H.rotaOzetParcalari(noktalar).join(' · ') : '';
      bilgi.textContent = `${noktalar.length.toLocaleString('tr-TR')} nokta${ozet ? ' · ' + ozet : ''}`;
      cizDugmesi.textContent = ciziyor ? 'Çizimi bitir' : 'Haritada çiz';
      cizDugmesi.setAttribute('aria-pressed', String(ciziyor));
      cizDugmesi.classList.toggle('!bg-accent', ciziyor);
      cizDugmesi.classList.toggle('!text-bg', ciziyor);
      geriDugmesi.disabled = !noktalar.length;
      temizleDugmesi.disabled = !noktalar.length;
      if (!harita) return;
      haritaKutusu.classList.toggle('dh-ciziyor', ciziyor);
      if (ciziyor) harita.doubleClickZoom.disable(); else harita.doubleClickZoom.enable();
      const ll = noktalar.map((p) => [p[0], p[1]]);
      katman.golge.setLatLngs(ll);
      katman.cizgi.setLatLngs(ll);
      katman.uclar.clearLayers();
      katman.koseler.clearLayers();
      if (ciziyor && ll.length <= 500) {
        ll.forEach((p) => L.circleMarker(p, { radius: 4, color: '#1A2626', weight: 1, fillColor: '#F3E9D2', fillOpacity: 1, interactive: false }).addTo(katman.koseler));
      }
      if (ll.length) {
        L.circleMarker(ll[0], { radius: 7, color: '#F3E9D2', weight: 2, fillColor: '#B2E50F', fillOpacity: 1, interactive: false }).addTo(katman.uclar);
        if (ll.length > 1) L.circleMarker(ll[ll.length - 1], { radius: 7, color: '#F3E9D2', weight: 2, fillColor: '#C94E44', fillOpacity: 1, interactive: false }).addTo(katman.uclar);
      }
    };

    cizDugmesi.addEventListener('click', () => {
      ciziyor = !ciziyor;
      mesajYaz(ciziyor ? 'Haritada her dokunuş bir nokta ekler. Bitince "Çizimi bitir"e bas.' : '');
      guncelle();
    });
    geriDugmesi.addEventListener('click', () => {
      noktalar.pop();
      d.kirli = true;
      guncelle();
    });
    temizleDugmesi.addEventListener('click', () => {
      if (!noktalar.length || !window.confirm('Rota çizgisi tamamen silinsin mi?')) return;
      noktalar = [];
      d.kirli = true;
      mesajYaz('');
      guncelle();
    });

    const gpxYukle = async (dosya) => {
      if (!dosya) return;
      if (dosya.size > GPX_MAX) {
        mesajYaz('GPX dosyası çok büyük (en fazla 25 MB).', true);
        return;
      }
      let sonuc;
      try {
        sonuc = gpxOku(await dosya.text());
      } catch (hata) {
        mesajYaz(hata.message, true);
        return;
      }
      if (noktalar.length && !window.confirm('Mevcut rota çizgisi GPX dosyasındakiyle değiştirilsin mi?')) return;
      noktalar = sonuc.noktalar;
      ciziyor = false;
      d.kirli = true;
      const adAlani = d.alanlar.find((a) => a.alan.anahtar === 'ad');
      const adGirdisi = adAlani && adAlani.dugum.querySelector('input');
      if (adGirdisi && !adGirdisi.value.trim() && sonuc.ad) {
        adGirdisi.value = sonuc.ad;
        adGirdisi.dispatchEvent(new Event('input', { bubbles: true }));
      }
      const yukseklikli = noktalar.filter((p) => p.length === 3).length;
      mesajYaz([
        sonuc.ilkSayi !== noktalar.length
          ? `GPX: ${sonuc.ilkSayi.toLocaleString('tr-TR')} nokta, ~${sonuc.tolerans.toLocaleString('tr-TR', { maximumFractionDigits: 1 })} m toleransla ${noktalar.length.toLocaleString('tr-TR')} noktaya sadeleştirildi.`
          : `GPX: ${noktalar.length.toLocaleString('tr-TR')} nokta yüklendi.`,
        yukseklikli ? 'Yükseklikler de kaydedilecek.' : ''
      ].filter(Boolean).join(' '));
      guncelle();
      sigdir();
    };
    gpxGirdi.addEventListener('change', () => {
      const dosya = gpxGirdi.files[0];
      gpxGirdi.value = '';
      gpxYukle(dosya);
    });

    // Masaüstü: .gpx dosyasını haritanın üstüne sürükleyip bırak
    const dosyaMi = (e) => Boolean(e.dataTransfer && [...e.dataTransfer.types].includes('Files'));
    const birakmaBitti = () => haritaKutusu.classList.remove('dh-birak');
    ['dragenter', 'dragover'].forEach((tur) => haritaKutusu.addEventListener(tur, (e) => {
      if (!dosyaMi(e)) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = 'copy';
      haritaKutusu.classList.add('dh-birak');
    }));
    haritaKutusu.addEventListener('dragleave', (e) => {
      if (!haritaKutusu.contains(e.relatedTarget)) birakmaBitti();
    });
    haritaKutusu.addEventListener('drop', (e) => {
      if (!dosyaMi(e)) return;
      e.preventDefault();
      birakmaBitti();
      const dosyalar = [...e.dataTransfer.files];
      const dosya = dosyalar.find((f) => /\.gpx$/i.test(f.name));
      if (!dosya) {
        mesajYaz('Yalnızca .gpx dosyası bırakabilirsin.', true);
        return;
      }
      gpxYukle(dosya);
    });

    guncelle();
    const serit = h('div', { class: 'dh-arac-serit space-y-2 mt-2' },
      h('div', { class: 'grid grid-cols-2 sm:flex sm:flex-wrap gap-2' }, cizDugmesi, geriDugmesi, temizleDugmesi, gpxDugmesi),
      bilgi, mesaj);
    const tamKutu = h('div', { class: 'dh-tam-kutu' }, haritaKutusu, serit);
    haritaHazirla(haritaKutusu, tamKutu, (lib, m) => {
      L = lib;
      harita = m;
      katman = {
        golge: L.polyline([], { color: '#1A2626', weight: 7, opacity: 0.75, interactive: false }).addTo(harita),
        cizgi: L.polyline([], { color: '#F3701E', weight: 4, opacity: 1, interactive: false }).addTo(harita),
        koseler: L.layerGroup().addTo(harita),
        uclar: L.layerGroup().addTo(harita)
      };
      harita.on('click', (e) => {
        if (!ciziyor) return;
        if (noktalar.length >= ROTA_NOKTA_MAX) {
          mesajYaz(`Bir rotada en fazla ${ROTA_NOKTA_MAX} nokta olabilir.`, true);
          return;
        }
        noktalar.push([koordinatYuvarla(e.latlng.lat), koordinatYuvarla(e.latlng.lng)]);
        d.kirli = true;
        guncelle();
      });
      guncelle();
      sigdir();
    });

    const dugum = alanKutusu(alan, id, tamKutu,
      h('p', { class: SINIF.ipucu, text: 'Yeşil nokta başlangıç, kırmızı nokta bitiş. GPX’te yükseklik varsa noktalarla birlikte saklanır. Masaüstünde .gpx dosyasını haritanın üstüne sürükleyip bırakabilirsin.' }));
    return {
      alan, dugum,
      oku: () => noktalar,
      odak: () => haritaKutusu.scrollIntoView({ block: 'center' }),
      dogrula() {
        if (alan.zorunlu && noktalar.length < 2) return `"${alan.etiket}" en az 2 noktadan oluşmalı: GPX yükle ya da haritada çiz.`;
        if (noktalar.length > ROTA_NOKTA_MAX) return `Bir rotada en fazla ${ROTA_NOKTA_MAX} nokta olabilir.`;
        return '';
      },
      yaz(b) {
        b.kayit[alan.anahtar] = noktalar.map((p) => p.slice());
      }
    };
  },

  markdown(d, alan, id, deger) {
    const fotolar = new Map(); // no -> foto
    const yazi = h('textarea', { id, rows: 14, class: SINIF.girdi + ' font-mono text-sm leading-relaxed' });
    yazi.value = deger || '';
    const onizleme = h('div', { class: 'md-onizleme hidden bg-bg rounded-lg border border-white/10 px-4 py-3 text-text leading-relaxed min-h-[12rem]' });
    const seritler = h('div', { class: 'flex flex-wrap gap-2 mt-2' });
    const onizleDugmesi = h('button', { type: 'button', class: SINIF.kucuk, text: 'Önizle' });
    const kullanilanNolar = () => new Set([...yazi.value.matchAll(/\]\(\s*yeni-foto-(\d+)\s*\)/g)].map((m) => Number(m[1])));
    const guncelle = () => {
      const kullanilan = kullanilanNolar();
      doldur(seritler, ...[...fotolar.values()].filter((f) => kullanilan.has(f.no)).map((foto) =>
        h('div', { class: 'relative w-16 h-16 rounded-md overflow-hidden bg-bg/70 border ' + (foto.durum === 'hata' ? 'border-danger' : 'border-white/10'), title: `yeni-foto-${foto.no}` },
          foto.onizleme ? h('img', { src: foto.onizleme, alt: '', class: 'w-full h-full object-cover' }) : null,
          h('span', { class: 'absolute inset-x-0 bottom-0 bg-bg/80 text-[10px] text-text text-center font-semibold', text: foto.durum === 'hazir' ? `#${foto.no}` : fotoDurumYazisi(foto) }),
          foto.durum === 'hata' ? h('button', { type: 'button', class: 'absolute inset-0 bg-danger/70 text-white text-xs font-bold', text: 'Tekrar dene', onclick: () => fotoTekrarDene(foto, guncelle) }) : null)));
    };
    const imlecekEkle = (metin) => {
      const bas = yazi.selectionStart ?? yazi.value.length;
      const son = yazi.selectionEnd ?? yazi.value.length;
      const once = yazi.value.slice(0, bas);
      const ayirici = once && !once.endsWith('\n\n') ? (once.endsWith('\n') ? '\n' : '\n\n') : '';
      yazi.value = once + ayirici + metin + '\n\n' + yazi.value.slice(son);
      const imlec = (once + ayirici + metin + '\n\n').length;
      yazi.setSelectionRange(imlec, imlec);
      d.kirli = true;
    };
    const fotoSecici = dosyaSecici(true, (dosyalar) => {
      for (const dosya of dosyalar) {
        const foto = yeniFoto(dosya, guncelle);
        fotolar.set(foto.no, foto);
        imlecekEkle(`![](yeni-foto-${foto.no})`);
      }
      guncelle();
    });
    yazi.addEventListener('input', guncelle);

    onizleDugmesi.addEventListener('click', async () => {
      if (!onizleme.classList.contains('hidden')) {
        onizleme.classList.add('hidden');
        yazi.classList.remove('hidden');
        onizleDugmesi.textContent = 'Önizle';
        return;
      }
      onizleDugmesi.disabled = true;
      try {
        const marked = await markedYukle();
        const metin = yazi.value
          .replace(/\]\(\s*yeni-foto-(\d+)\s*\)/g, (tam, no) => {
            const foto = fotolar.get(Number(no));
            return foto && foto.onizleme ? `](${foto.onizleme})` : tam;
          })
          .replace(/\]\(\s*([^)\s]+)\s*\)/g, (tam, yol) => (onizlemeler.has(yol) ? `](${onizlemeler.get(yol)})` : tam));
        onizleme.innerHTML = marked.parse(metin);
        onizleme.classList.remove('hidden');
        yazi.classList.add('hidden');
        onizleDugmesi.textContent = 'Düzenlemeye dön';
      } catch (hata) {
        bildir(hata.message, true);
      } finally {
        onizleDugmesi.disabled = false;
      }
    });

    const dugum = alanKutusu(alan, id,
      h('div', { class: 'flex flex-wrap gap-2 mb-2' },
        h('label', { class: SINIF.kucuk + ' cursor-pointer' }, '+ Fotoğraf ekle', fotoSecici),
        onizleDugmesi),
      yazi, onizleme, seritler,
      h('p', { class: SINIF.ipucu, text: 'Ara başlık için satıra "## " ile başla, kalın yazı için **iki yıldız** kullan, paragraflar arasında bir satır boş bırak. Fotoğraf eklediğin yerde ![](yeni-foto-1) gibi bir satır çıkar; kaydedince gerçek adresiyle değişir.' }));
    const bekleyenler = () => {
      const kullanilan = kullanilanNolar();
      return [...fotolar.values()].filter((f) => kullanilan.has(f.no));
    };
    return {
      alan, foto: true, dugum,
      odak: () => yazi.focus(),
      dogrula() {
        if (alan.zorunlu && !yazi.value.trim()) return `"${alan.etiket}" boş olamaz.`;
        const eksik = [...kullanilanNolar()].find((no) => !fotolar.has(no));
        return eksik ? `Yazıda "yeni-foto-${eksik}" var ama böyle bir fotoğraf eklenmemiş. O satırı sil ya da fotoğrafı yeniden ekle.` : '';
      },
      bekleyenler,
      yaz(b) {
        b.kayit[alan.anahtar] = yazi.value.replace(/\]\(\s*yeni-foto-(\d+)\s*\)/g, (tam, no) => {
          const foto = fotolar.get(Number(no));
          if (!foto) return tam;
          if (!foto.yol) foto.yol = b.bolum.fotoYolu(b.kayit, 'icerik', b.siradakiNo(), foto.uzanti, b.digerleri);
          b.ekle(foto.yol, foto);
          return `](${foto.yol})`;
        }).trim();
      }
    };
  }
};

let markedSozu = null;
function markedYukle() {
  if (window.marked) return Promise.resolve(window.marked);
  if (!markedSozu) {
    markedSozu = new Promise((coz, reddet) => {
      const betik = document.createElement('script');
      betik.src = MARKED;
      betik.onload = () => (window.marked ? coz(window.marked) : reddet(new Error('Önizleme yüklenemedi.')));
      betik.onerror = () => {
        markedSozu = null;
        reddet(new Error('Önizleme yüklenemedi. İnternet bağlantını kontrol et.'));
      };
      document.head.append(betik);
    });
  }
  return markedSozu;
}

// ---------------------------------------------------------------- harita alanlarının yardımcıları

const VARSAYILAN_MERKEZ = [37.0, 36.2];
const ROTA_NOKTA_MAX = 3000; // api/icerik.js ile aynı
const GPX_MAX = 25 * 1024 * 1024;
const GPX_KABUL = '.gpx,application/gpx+xml,application/xml,text/xml';
const GPX_SADELESTIR_ESIK = 200;
const GPX_TOLERANS_M = 5;

const koordinatYuvarla = (n) => Math.round(n * 1e6) / 1e6;

// Yüksekliği olmayan noktaları Open-Meteo Elevation API'den (Copernicus DEM, 100'erli gruplar) doldurur.
// Hiç hata fırlatmaz: { noktalar, not }. Bir grup alınamazsa durur; alınanlar kalır, not kısa açıklama olur.
// Ücretsiz sürümün dakikalık sınırı var: uzun bir rota birkaç kayıtta tamamlanabilir (her kayıtta yalnızca eksikler istenir).
const YUKSEKLIK_API = 'https://api.open-meteo.com/v1/elevation';
const YUKSEKLIK_GRUP = 100;
const YUKSEKLIK_ZAMAN_ASIMI = 15000;

export async function yukseklikleriDoldur(noktalar, getir = fetch) {
  const yeni = noktalar.map((p) => p.slice());
  const eksik = [];
  yeni.forEach((p, i) => {
    if (p.length < 3 || !Number.isFinite(p[2])) eksik.push(i);
  });
  if (!eksik.length) return { noktalar: yeni, not: '' };
  let alinan = 0;
  let sebep = '';
  for (let i = 0; i < eksik.length; i += YUKSEKLIK_GRUP) {
    const grup = eksik.slice(i, i + YUKSEKLIK_GRUP);
    const iptal = new AbortController();
    const zaman = setTimeout(() => iptal.abort(), YUKSEKLIK_ZAMAN_ASIMI);
    try {
      const adres = `${YUKSEKLIK_API}?latitude=${grup.map((k) => yeni[k][0]).join(',')}&longitude=${grup.map((k) => yeni[k][1]).join(',')}`;
      const yanit = await getir(adres, { signal: iptal.signal });
      if (!yanit.ok) throw new Error(yanit.status === 429 ? 'yogun' : String(yanit.status));
      const { elevation } = await yanit.json();
      if (!Array.isArray(elevation) || elevation.length !== grup.length || !elevation.every(Number.isFinite)) throw new Error('cevap');
      grup.forEach((k, j) => {
        yeni[k] = [yeni[k][0], yeni[k][1], Math.round(elevation[j])];
      });
      alinan += grup.length;
    } catch (hata) {
      sebep = hata.message === 'yogun' ? 'servis şu an yoğun' : 'servis yanıt vermedi';
      break;
    } finally {
      clearTimeout(zaman);
    }
  }
  if (alinan === eksik.length) return { noktalar: yeni, not: '' };
  const not = alinan
    ? `Yüksekliklerin bir kısmı alınamadı (${sebep}; ${alinan}/${eksik.length}). Bir dakika sonra rotayı yeniden kaydedersen tamamlanır.`
    : `Yükseklik bilgisi alınamadı (${sebep}); rota yüksekliksiz kaydedildi. Bir dakika sonra yeniden kaydedersen eklenir.`;
  return { noktalar: yeni, not };
}

// harita.js'ten altlıklı Leaflet haritası; form sayfaya eklendikten sonra boyutunu günceller.
function haritaHazirla(kutu, tamEkranKutusu, hazir) {
  const H = window.DenDenHarita;
  const yuklenemedi = () => doldur(kutu, h('p', { class: 'h-full flex items-center justify-center text-center p-4 text-text/70 text-sm', text: 'Harita yüklenemedi. İnternet bağlantını kontrol edip sayfayı yenile.' }));
  if (!H || !H.temelHarita) {
    yuklenemedi();
    return;
  }
  H.temelHarita(kutu, { tamEkranKutusu }).then(({ L, harita }) => {
    hazir(L, harita);
    if ('ResizeObserver' in window) new ResizeObserver(() => harita.invalidateSize()).observe(kutu);
    requestAnimationFrame(() => harita.invalidateSize());
  }).catch((hata) => {
    console.error('Harita yüklenemedi:', hata);
    yuklenemedi();
  });
}

// "36.92, 36.03", "36.92 36.03" ya da Google Haritalar linki (…/@36.92,36.03,15z, …!3d36.92!4d36.03, ?q=36.92,36.03)
export function koordinatCoz(metin) {
  const SAYI = String.raw`(-?\d{1,3}(?:\.\d+)?)`;
  const kaliplar = [
    new RegExp(String.raw`!3d${SAYI}!4d${SAYI}`),
    new RegExp(String.raw`@${SAYI},${SAYI}`),
    new RegExp(String.raw`[?&](?:q|query|ll|destination|daddr|center)=(?:loc:)?${SAYI}(?:,|%2C)\s*(?:\+|%20)?${SAYI}`, 'i'),
    /(-?\d{1,2}\.\d+)\s*[,;\s]\s*(-?\d{1,3}\.\d+)/
  ];
  for (const kalip of kaliplar) {
    const m = kalip.exec(String(metin || ''));
    if (!m) continue;
    const lat = Number(m[1]);
    const lng = Number(m[2]);
    if (Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180) return [lat, lng];
  }
  return null;
}

// Douglas-Peucker (metre cinsinden tolerans; yükseklik hesaba katılmaz). Özyinelemesiz: uzun izlerde yığın taşmaz.
export function douglasPeucker(noktalar, toleransM) {
  const n = noktalar.length;
  if (n < 3) return noktalar.slice();
  const lat0 = (noktalar.reduce((t, p) => t + p[0], 0) / n) * Math.PI / 180;
  const kx = 111320 * Math.cos(lat0);
  const ky = 110540;
  const x = noktalar.map((p) => p[1] * kx);
  const y = noktalar.map((p) => p[0] * ky);
  const tut = new Uint8Array(n);
  tut[0] = 1;
  tut[n - 1] = 1;
  const tolerans2 = toleransM * toleransM;
  const yigin = [[0, n - 1]];
  while (yigin.length) {
    const [a, b] = yigin.pop();
    const dx = x[b] - x[a];
    const dy = y[b] - y[a];
    const uzunluk2 = dx * dx + dy * dy;
    let enUzak = -1;
    let sira = -1;
    for (let i = a + 1; i < b; i++) {
      let t = uzunluk2 ? ((x[i] - x[a]) * dx + (y[i] - y[a]) * dy) / uzunluk2 : 0;
      t = Math.max(0, Math.min(1, t));
      const ex = x[a] + t * dx - x[i];
      const ey = y[a] + t * dy - y[i];
      const uzaklik2 = ex * ex + ey * ey;
      if (uzaklik2 > enUzak) {
        enUzak = uzaklik2;
        sira = i;
      }
    }
    if (sira >= 0 && enUzak > tolerans2) {
      tut[sira] = 1;
      yigin.push([a, sira], [sira, b]);
    }
  }
  return noktalar.filter((_, i) => tut[i]);
}

// GPX → { noktalar, ad, ilkSayi, tolerans }. trkpt; yoksa rtept. ele varsa [lat, lng, yükseklik(m)].
export function gpxOku(metin) {
  const belge = new DOMParser().parseFromString(metin, 'application/xml');
  if (belge.getElementsByTagName('parsererror').length) throw new Error('Bu dosya okunamadı; geçerli bir GPX dosyası değil.');
  let dugumler = [...belge.getElementsByTagNameNS('*', 'trkpt')];
  if (!dugumler.length) dugumler = [...belge.getElementsByTagNameNS('*', 'rtept')];
  if (!dugumler.length) throw new Error('GPX dosyasında iz noktası yok (trkpt ya da rtept bulunamadı).');

  const ham = [];
  for (const dugum of dugumler) {
    const lat = parseFloat(dugum.getAttribute('lat'));
    const lng = parseFloat(dugum.getAttribute('lon'));
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) continue;
    const nokta = [koordinatYuvarla(lat), koordinatYuvarla(lng)];
    const ele = [...dugum.children].find((c) => c.localName === 'ele');
    const yukseklik = ele ? parseFloat(ele.textContent) : NaN;
    if (Number.isFinite(yukseklik)) nokta.push(Math.round(yukseklik));
    const onceki = ham[ham.length - 1];
    if (onceki && onceki[0] === nokta[0] && onceki[1] === nokta[1]) continue; // aynı yerde bekleme
    ham.push(nokta);
  }
  if (ham.length < 2) throw new Error('GPX dosyasında en az 2 geçerli nokta olmalı.');

  let noktalar = ham;
  let tolerans = 0;
  if (ham.length > GPX_SADELESTIR_ESIK) {
    tolerans = GPX_TOLERANS_M;
    noktalar = douglasPeucker(ham, tolerans);
    // Çok uzun izlerde sınırın altına inene kadar toleransı artır.
    while (noktalar.length > ROTA_NOKTA_MAX) {
      tolerans *= 1.5;
      noktalar = douglasPeucker(ham, tolerans);
    }
  }

  const adBul = (ust) => {
    for (const el of belge.getElementsByTagNameNS('*', ust)) {
      const ad = [...el.children].find((c) => c.localName === 'name');
      if (ad && ad.textContent.trim()) return ad.textContent.trim().slice(0, 120);
    }
    return '';
  };
  return { noktalar, ad: adBul('trk') || adBul('rte') || adBul('metadata'), ilkSayi: ham.length, tolerans };
}

// ---------------------------------------------------------------- düzenleyici

// Başka bir bölümün formuna geç (örn. faaliyet formundan rotaya). eski: düzenlenecek kayıt ya da null;
// baslangic: yeni kaydın önceden doldurulacak alanları.
function formaGec(anahtar, eski, baslangic) {
  if (durum.duzen && durum.duzen.kirli && !window.confirm('Kaydedilmemiş değişiklikler silinsin mi?')) return;
  if (durum.duzen) durum.duzen.kirli = false; // soruldu; sekmeAc tekrar sormasın
  sekmeAc(anahtar);
  duzenleyiciAc(bolumBul(anahtar), eski, baslangic);
}

// Bu faaliyete bağlı rotalar (rotalar.json'da faaliyet === id)
function bagliRotalar(faaliyetId) {
  const dosya = durum.veriler.rotalar;
  if (!faaliyetId || !dosya || !Array.isArray(dosya.veri)) return [];
  return dosya.veri.filter((r) => r && r.faaliyet === faaliyetId);
}

function duzenleyiciAc(bolum, eski, baslangic = null) {
  if (durum.duzen && durum.duzen.kirli && !window.confirm('Kaydedilmemiş değişiklikler silinsin mi?')) return;
  const d = { bolum, eski, kayit: eski ? kopya(eski) : { ...bolum.yeni(), ...(baslangic || {}) }, kirli: false, alanlar: [] };
  durum.duzen = d;
  const kap = $('bolum-' + bolum.anahtar);

  d.alanlar = bolum.alanlar.map((alan) => alanOlustur(d, alan));
  const kisaAd = d.alanlar.find((a) => a.alan.tur === 'kisaAd');
  const taslak = () => {
    const sonuc = {};
    for (const a of d.alanlar) if (!a.foto) sonuc[a.alan.anahtar] = a.oku();
    return sonuc;
  };

  const hataKutusu = h('p', { class: 'hidden text-danger-yazi font-semibold text-sm', role: 'alert' });
  const kaydetDugmesi = h('button', { type: 'submit', class: SINIF.ana + ' flex-1 sm:flex-none sm:min-w-[10rem]', text: 'Kaydet' });
  const vazgec = () => {
    if (d.kirli && !window.confirm('Kaydedilmemiş değişiklikler silinsin mi?')) return;
    durum.duzen = null;
    listeCiz(bolum);
    kap.scrollIntoView({ block: 'start' });
  };

  const form = h('form', { class: 'space-y-4', novalidate: true },
    h('div', { class: 'flex items-center gap-3' },
      h('button', { type: 'button', class: SINIF.kucuk, text: '← Geri', onclick: vazgec }),
      h('h2', { class: 'text-heading text-xl font-bold min-w-0 truncate', text: eski ? `${bolum.tekil} düzenle` : `Yeni ${bolum.tekil.toLocaleLowerCase('tr-TR')}` })),
    h('div', { class: 'bg-card rounded-xl p-4 sm:p-6 grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-5' }, d.alanlar.map((a) => a.dugum)),
    h('div', { class: 'sticky bottom-0 z-10 -mx-4 sm:mx-0 px-4 sm:px-0 py-3 bg-bg/95 border-t border-white/10 space-y-2' },
      hataKutusu,
      h('div', { class: 'flex gap-3' },
        h('button', { type: 'button', class: SINIF.ikinci, text: 'Vazgeç', onclick: vazgec }),
        kaydetDugmesi)));

  form.addEventListener('input', (e) => {
    d.kirli = true;
    hataKutusu.classList.add('hidden');
    if (kisaAd && e.target !== kisaAd.dugum.querySelector('input')) kisaAd.oner(taslak());
  });
  form.addEventListener('change', () => {
    d.kirli = true;
  });
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    kaydet(d, { hataKutusu, kaydetDugmesi });
  });

  if (kisaAd) kisaAd.oner(taslak());
  doldur(kap, form);
  kap.scrollIntoView({ block: 'start' });
}

function enBuyukNumara(yollar) {
  let enBuyuk = 0;
  for (const yol of yollar) {
    const m = /\/(?:foto)?(\d+)\.[a-z0-9]+$/i.exec(yol || '');
    if (m) enBuyuk = Math.max(enBuyuk, Number(m[1]));
  }
  return enBuyuk;
}

async function kaydet(d, { hataKutusu, kaydetDugmesi }) {
  const hataGoster = (metin) => {
    hataKutusu.textContent = metin;
    hataKutusu.classList.toggle('hidden', !metin);
  };
  hataGoster('');
  for (const a of d.alanlar) {
    const mesaj = a.dogrula();
    if (mesaj) {
      hataGoster(mesaj);
      a.odak();
      return;
    }
  }

  kaydetDugmesi.disabled = true;
  try {
    const fotolar = d.alanlar.flatMap((a) => (a.bekleyenler ? a.bekleyenler() : []));
    if (fotolar.some((f) => f.durum !== 'hazir' && f.durum !== 'hata')) {
      kaydetDugmesi.textContent = 'Fotoğraflar yükleniyor…';
      await Promise.all(fotolar.map((f) => f.bitti));
    }
    if (!durum.sifre) return;
    const hatali = fotolar.filter((f) => f.durum !== 'hazir');
    if (hatali.length) {
      hataGoster(`${hatali.length} fotoğraf yüklenemedi (${hatali[0].hata || 'bilinmeyen hata'}). Kırmızı olanlarda "Tekrar dene"ye bas ya da onları kaldır.`);
      return;
    }

    kaydetDugmesi.textContent = 'Kaydediliyor…';
    const { bolum, eski } = d;
    const digerleri = digerKayitlar(durum.veriler[bolum.anahtar].veri, eski);
    const kayit = eski ? kopya(eski) : bolum.yeni();
    const ekler = new Map(); // yol -> foto
    const ekSilinecekler = new Set(); // alanların istediği ek silmeler (ör. eski kapak kopyaları)
    let numara = enBuyukNumara(eski ? bolum.fotolar(eski) : []);
    const baglam = {
      bolum, eski, kayit, digerleri,
      siradakiNo: () => ++numara,
      ekle: (yol, foto) => ekler.set(yol, foto),
      sil: (yol) => ekSilinecekler.add(yol)
    };
    for (const a of d.alanlar) if (!a.foto) a.yaz(baglam);
    for (const a of d.alanlar) if (a.foto) a.yaz(baglam);
    if (bolum.otomatikId && !kayit.id) {
      kayit.id = benzersiz(bolum.idKaynagi(kayit) || bolum.otomatikId, new Set(digerleri.map((k) => k.id)));
    }
    // Rota: yüksekliği olmayan noktalar Open-Meteo'dan doldurulur; alınamazsa rota yine kaydedilir.
    let yukseklikNotu = '';
    if (bolum.yukseklikDoldur && Array.isArray(kayit.noktalar)) {
      kaydetDugmesi.textContent = 'Yükseklikler alınıyor…';
      const sonuc = await yukseklikleriDoldur(kayit.noktalar);
      kayit.noktalar = sonuc.noktalar;
      yukseklikNotu = sonuc.not;
      kaydetDugmesi.textContent = 'Kaydediliyor…';
    }

    const yeniFotolar = new Set(bolum.fotolar(kayit));
    const silinecekler = eski
      ? [...new Set(bolum.fotolar(eski))].filter((yol) => !yeniFotolar.has(yol) && bolum.sahipMi && bolum.sahipMi(eski, yol, digerleri))
      : [];
    for (const yol of ekSilinecekler) {
      if (!ekler.has(yol) && !silinecekler.includes(yol) && bolum.sahipMi && bolum.sahipMi(eski || kayit, yol, digerleri)) silinecekler.push(yol);
    }
    await islemGonder(bolum, eski ? { tur: 'guncelle', eski, kayit } : { tur: 'ekle', kayit }, {
      ekler: [...ekler].map(([yol, foto]) => ({ yol, sha: foto.sha })),
      silinecekler,
      ozet: bolum.ozet(eski ? 'güncellendi' : 'eklendi', kayit)
    });
    for (const [yol, foto] of ekler) if (foto.onizleme) onizlemeler.set(yol, foto.onizleme);
    d.kirli = false;
    if (durum.duzen === d) durum.duzen = null;
    BOLUMLER.forEach(listeCiz); // faaliyetlerdeki "rota var", rotalardaki bağlantı uyarısı da güncellensin
    $('bolum-' + bolum.anahtar).scrollIntoView({ block: 'start' });
    if (yukseklikNotu) bildir(`${KAYDEDILDI} ${yukseklikNotu}`, false, 10000);
    else bildir(KAYDEDILDI);
  } catch (hata) {
    if (!durum.sifre) return;
    hataGoster(hata.message);
  } finally {
    kaydetDugmesi.disabled = false;
    kaydetDugmesi.textContent = 'Kaydet';
  }
}

// ---------------------------------------------------------------- başlangıç

function baslat() {
  if (!$('girisFormu')) return;
  try {
    durum.sekme = sessionStorage.getItem(SEKME) || 'faaliyetler';
  } catch (err) {
    durum.sekme = 'faaliyetler';
  }
  if (window.location.hash === '#cizimler') durum.sekme = 'cizim';

  $('girisFormu').addEventListener('submit', async (e) => {
    e.preventDefault();
    const sifre = $('girisSifre').value;
    if (!sifre) {
      $('girisHata').textContent = 'Şifreni yaz.';
      return;
    }
    $('girisBtn').disabled = true;
    $('girisBtn').textContent = 'Kontrol ediliyor…';
    $('girisHata').textContent = '';
    try {
      await girisYap(sifre, { hatirla: Boolean($('girisHatirla') && $('girisHatirla').checked) });
    } catch (hata) {
      girisGoster(hata.message);
    }
  });
  $('cikisBtn').addEventListener('click', () => {
    if (durum.duzen && durum.duzen.kirli && !window.confirm('Kaydedilmemiş değişiklikler silinsin mi?')) return;
    cikisYap();
  });
  document.querySelectorAll('.sekmeBtn').forEach((btn) => btn.addEventListener('click', () => sekmeAc(btn.dataset.sekme)));
  document.addEventListener('yonetim:oturum-dustu', () => oturumDustu());
  // Dosya bırakma alanı (rota haritası) dışına bırakılan dosya tarayıcıda açılıp formu silmesin.
  ['dragover', 'drop'].forEach((tur) => window.addEventListener(tur, (e) => {
    if (e.dataTransfer && [...e.dataTransfer.types].includes('Files')) e.preventDefault();
  }));
  window.addEventListener('beforeunload', (e) => {
    if (durum.duzen && durum.duzen.kirli) {
      e.preventDefault();
      e.returnValue = '';
    }
  });

  // Önce bu sekmenin oturumu, yoksa hatırlanan anahtar (ana ekrandaki Panel uygulaması her açılışta buradan girer)
  const kayitli = oturumOku() || anahtarOku();
  if (kayitli) {
    $('girisBtn').disabled = true;
    $('girisBtn').textContent = 'Giriş yapılıyor…';
    girisYap(kayitli).catch((hata) => {
      // Şifre yanlışsa sessizce forma dön; anahtarın süresi dolduysa sebebini yaz
      girisGoster(hata.durum === 401 && !anahtarMi(kayitli) ? '' : hata.message);
    });
  }
}

// Panelin durumu yalnızca testlerde ve hata ayıklarken okunur.
export const _test = { durum, onizlemeler, islemUygula, enBuyukNumara, markdownResimleri, tarihYaz, ALAN_TURLERI, gpxOku, koordinatCoz, yukseklikleriDoldur };

baslat();
