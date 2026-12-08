// admin.html yönetim paneli.
// Tek şifreyle giriş; Faaliyet, Blog, Duyuru ve Çalışmalarım kayıtlarını ekle, düzenle, sil.
// Fotoğraflar telefonda küçültülüp yüklenir. Her kayıt GitHub'a tek commit olarak gider
// (api/icerik.js); Vercel siteyi 1-2 dakikada günceller. Çizimler sekmesi: editor/yonetim.js
import { BOLUMLER, benzersiz, markdownResimleri, tarihYaz } from './bolumler.js';
import { fotoHazirla, base64Yap } from './foto.js';

const API = '/api/icerik';
const OTURUM = 'dendenYonetimSifresi';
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

function oturumYaz(deger) {
  try {
    if (deger) sessionStorage.setItem(OTURUM, deger);
    else sessionStorage.removeItem(OTURUM);
  } catch (err) {
    // Depolama kapalıysa şifre yalnızca bu sayfada kalır.
  }
}

let bildirimZamani = null;
function bildir(metin, hataMi = false) {
  const kutu = $('bildirim');
  kutu.textContent = metin;
  kutu.className = 'fixed left-4 right-4 bottom-5 z-[60] mx-auto max-w-md rounded-xl px-4 py-3 text-sm font-semibold shadow-lg ' +
    (hataMi ? 'bg-danger text-white' : 'bg-highlight text-bg');
  clearTimeout(bildirimZamani);
  bildirimZamani = setTimeout(() => kutu.classList.add('hidden'), hataMi ? 8000 : 4500);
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
function yeniFoto(dosya, guncelle) {
  const foto = { no: ++fotoSayaci, dosya, durum: 'sirada', sha: '', uzanti: '', onizleme: '', hata: '', bitti: null };
  foto.bitti = fotoIsle(foto, guncelle);
  return foto;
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
    const veri = await base64Yap(foto.blob);
    const sonuc = await api('POST', { govde: { islem: 'foto', veri } });
    foto.sha = sonuc.sha;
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

async function girisYap(sifre) {
  durum.sifre = sifre;
  let sonuc = null;
  let icerikHatasi = '';
  try {
    sonuc = await api('GET');
  } catch (hata) {
    // Şifre, GitHub'a bakılmadan önce kontrol edilir: 5xx ise şifre doğrudur, sorun GitHub ayarındadır.
    if (!hata.durum || hata.durum < 500 || /YONETIM_SIFRESI/.test(hata.message)) {
      durum.sifre = '';
      oturumYaz('');
      throw hata;
    }
    icerikHatasi = hata.message;
  }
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
      h('p', { class: 'text-text/70 text-xs sm:text-sm truncate', text: bolum.listeAlti(kayit) })),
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
  const soru = `"${ad}" silinsin mi?` + (fotolar.length ? ` Fotoğrafları da silinir (${fotolar.length}).` : '');
  if (!window.confirm(soru)) return;
  dugme.disabled = true;
  dugme.textContent = 'Siliniyor…';
  try {
    await islemGonder(bolum, { tur: 'sil', eski: kayit }, {
      silinecekler: fotolar,
      ozet: bolum.ozet('silindi', kayit)
    });
    listeCiz(bolum);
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
        st.foto = yeniFoto(dosyalar[0], guncelle);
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

// ---------------------------------------------------------------- düzenleyici

function duzenleyiciAc(bolum, eski) {
  if (durum.duzen && durum.duzen.kirli && !window.confirm('Kaydedilmemiş değişiklikler silinsin mi?')) return;
  const d = { bolum, eski, kayit: eski ? kopya(eski) : bolum.yeni(), kirli: false, alanlar: [] };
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
    let numara = enBuyukNumara(eski ? bolum.fotolar(eski) : []);
    const baglam = {
      bolum, eski, kayit, digerleri,
      siradakiNo: () => ++numara,
      ekle: (yol, foto) => ekler.set(yol, foto)
    };
    for (const a of d.alanlar) if (!a.foto) a.yaz(baglam);
    for (const a of d.alanlar) if (a.foto) a.yaz(baglam);

    const yeniFotolar = new Set(bolum.fotolar(kayit));
    const silinecekler = eski
      ? [...new Set(bolum.fotolar(eski))].filter((yol) => !yeniFotolar.has(yol) && bolum.sahipMi && bolum.sahipMi(eski, yol, digerleri))
      : [];
    await islemGonder(bolum, eski ? { tur: 'guncelle', eski, kayit } : { tur: 'ekle', kayit }, {
      ekler: [...ekler].map(([yol, foto]) => ({ yol, sha: foto.sha })),
      silinecekler,
      ozet: bolum.ozet(eski ? 'güncellendi' : 'eklendi', kayit)
    });
    for (const [yol, foto] of ekler) if (foto.onizleme) onizlemeler.set(yol, foto.onizleme);
    d.kirli = false;
    if (durum.duzen === d) durum.duzen = null;
    listeCiz(bolum);
    $('bolum-' + bolum.anahtar).scrollIntoView({ block: 'start' });
    bildir(KAYDEDILDI);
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
      await girisYap(sifre);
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
  window.addEventListener('beforeunload', (e) => {
    if (durum.duzen && durum.duzen.kirli) {
      e.preventDefault();
      e.returnValue = '';
    }
  });

  const kayitli = oturumOku();
  if (kayitli) {
    $('girisBtn').disabled = true;
    $('girisBtn').textContent = 'Giriş yapılıyor…';
    girisYap(kayitli).catch((hata) => girisGoster(hata.durum === 401 ? '' : hata.message));
  }
}

// Panelin durumu yalnızca testlerde ve hata ayıklarken okunur.
export const _test = { durum, onizlemeler, islemUygula, enBuyukNumara, markdownResimleri, tarihYaz };

baslat();
