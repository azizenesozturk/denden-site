// Yönetim panelindeki bölümler: hangi JSON dosyası, hangi alanlar, fotoğraflar nereye kaydedilir.
// Alanlar sitenin sayfalarının okuduğu adlarla birebir aynıdır (faaliyet-detay.html, blog.html ...).

export function sadelestir(metin) {
  return String(metin || '')
    .toLocaleLowerCase('tr-TR')
    .replace(/ç/g, 'c').replace(/ğ/g, 'g').replace(/ı/g, 'i')
    .replace(/ö/g, 'o').replace(/ş/g, 's').replace(/ü/g, 'u')
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
    .replace(/-+$/, '');
}

const iki = (n) => String(n).padStart(2, '0');

export function bugun() {
  const d = new Date();
  return `${d.getFullYear()}-${iki(d.getMonth() + 1)}-${iki(d.getDate())}`;
}

export function tarihYaz(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso || '');
  if (!m) return iso || '';
  return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]))
    .toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', year: 'numeric' });
}

// Markdown içindeki resim yolları: ![açıklama](yol)
export function markdownResimleri(metin) {
  return [...String(metin || '').matchAll(/!\[[^\]]*\]\(\s*([^)\s]+)[^)]*\)/g)].map((m) => m[1]);
}

function fotoUrl(foto) {
  return typeof foto === 'string' ? foto : (foto && foto.url) || '';
}

// Aynı adla birden fazla kayıt olmasın: "hemite-2026" varsa "hemite-2026-2".
export function benzersiz(taban, kullanilanlar) {
  if (!kullanilanlar.has(taban)) return taban;
  for (let i = 2; ; i++) {
    const aday = `${taban}-${i}`;
    if (!kullanilanlar.has(aday)) return aday;
  }
}

function klasorluFotoKurallari(kok) {
  return {
    klasor: (kayit) => `${kok}/${kayit.id}`,
    fotoYolu: (kayit, tur, no, uzanti) =>
      `${kok}/${kayit.id}/${tur === 'kapak' ? 'kapak' : no}.${uzanti}`,
    sahipMi: (kayit, yol) => Boolean(kayit.id) && yol.startsWith(`${kok}/${kayit.id}/`)
  };
}

const FAALIYET_ETIKETLERI = [
  { deger: 'kamp', ad: 'Kamp' },
  { deger: 'yürüyüş', ad: 'Yürüyüş' },
  { deger: 'yüzme', ad: 'Yüzme' },
  { deger: 'mangal', ad: 'Mangal' }
];
const BLOG_ETIKETLERI = [
  { deger: 'böcek', ad: 'Böcek' },
  { deger: 'düşünce', ad: 'Düşünce' },
  { deger: 'kod', ad: 'Kod' }
];
const CALISMA_ETIKETLERI = [
  { deger: 'oyun', ad: 'Oyun' },
  { deger: 'ivirzivir', ad: 'Ivır Zıvır' },
  { deger: 'kesif', ad: 'Keşif' }
];

export const BOLUMLER = [
  {
    anahtar: 'faaliyetler',
    baslik: 'Faaliyetler',
    tekil: 'Faaliyet',
    idli: true,
    ...klasorluFotoKurallari('images/faaliyetler'),
    idKaynagi: (kayit) => {
      const ad = sadelestir(kayit.rota);
      const yil = /^(\d{4})/.exec(kayit.tarih || '');
      return ad ? (yil ? `${ad}-${yil[1]}` : ad) : '';
    },
    yeni: () => ({
      id: '', rota: '', tarih: bugun(), saat: '', bolge: '', havaDurumu: '', etkinlik: '',
      mesafeKm: 0, zirveM: 0, ekipman: [], ekip: [], detaylar: '', ani: '', kapak: '', fotograflar: [], etiketler: []
    }),
    listeBasligi: (k) => k.rota || '(adsız)',
    listeAlti: (k) => [tarihYaz(k.tarih), k.bolge].filter(Boolean).join(' · '),
    listeNotu: (k, veriler) => (kayitlar(veriler, 'rotalar').some((r) => r && r.faaliyet === k.id) ? { tur: 'bilgi', metin: 'rota var' } : null),
    listeResmi: (k) => k.kapak,
    fotolar: (k) => [k.kapak, ...(k.fotograflar || []).map(fotoUrl)].filter(Boolean),
    alanlar: [
      { anahtar: 'rota', tur: 'metin', etiket: 'Rota / yer adı', zorunlu: true, yerTutucu: 'örn. Hemite' },
      { anahtar: 'id', tur: 'kisaAd', etiket: 'Kısa ad (sayfa adresi)', sayfa: 'faaliyet-detay.html' },
      { anahtar: 'tarih', tur: 'tarih', etiket: 'Tarih', zorunlu: true, yarim: true },
      { anahtar: 'saat', tur: 'saat', etiket: 'Saat', yarim: true },
      { anahtar: 'bolge', tur: 'metin', etiket: 'Bölge', yerTutucu: 'örn. Osmaniye/Merkez', yarim: true },
      { anahtar: 'etkinlik', tur: 'metin', etiket: 'Etkinlik', yarim: true, oneriler: ['Kamp', 'Yürüyüş', 'Yüzme', 'Mangal', 'Tırmanış'] },
      { anahtar: 'mesafeKm', tur: 'sayi', etiket: 'Mesafe (km)', yarim: true, bos: 0 },
      { anahtar: 'sureDk', tur: 'sure', etiket: 'Gerçekte ne kadar sürdü?', yarim: true, istegeBagli: true, enFazlaSaat: 99, ipucu: 'Molalar dahil. Kamplı gezide gece sayılmaz, yalnızca yürüdüğün saatler. Boş bırakabilirsin.' },
      { anahtar: 'zirveM', tur: 'sayi', etiket: 'Zirve yüksekliği (m)', yarim: true, bos: 0, tamSayi: true, dogrula: (v) => (v < 0 || v > 9000 ? 'Zirve yüksekliği metre olarak 0–9000 arası olmalı.' : ''), ipucu: 'Rotası olmayan zirveler için. Rotası varsa en yüksek nokta rotadan otomatik alınır.' },
      { anahtar: 'havaDurumu', tur: 'metin', etiket: 'Hava durumu', yarim: true },
      { anahtar: 'etiketler', tur: 'etiketler', etiket: 'Etiket', secenekler: FAALIYET_ETIKETLERI, ekYerTutucu: 'Ek etiketler: dağcılık, tırmanış' },
      { anahtar: 'ekip', tur: 'liste', etiket: 'Ekip', yerTutucu: 'Ben, Yasemin, Hamza', ipucu: 'Virgülle ayır.' },
      { anahtar: 'ekipman', tur: 'liste', etiket: 'Ekipman', yerTutucu: 'Çadır, Mat, Uyku tulumu', ipucu: 'Virgülle ayır.' },
      // kopyalar: true → kapak yüklenince <ad>-kucuk.webp ve <ad>-paylasim.jpg de üretilir (admin/foto.js)
      // Kayda yazılmaz: bağlı rotaları gösterir (bağlantı rotanın "faaliyet" alanındadır)
      { anahtar: 'rotaBaglantisi', tur: 'bagliRotalar', etiket: 'Rota' },
      { anahtar: 'detaylar', tur: 'uzun', etiket: 'Kısa açıklama', satir: 3, ipucu: 'Kartlarda görünen bir iki cümle.' },
      { anahtar: 'ani', tur: 'uzun', etiket: 'Anılarım', satir: 10, ipucu: 'Yeni paragraf için bir satır boş bırak.' },
      { anahtar: 'kapak', tur: 'kapak', etiket: 'Kapak fotoğrafı', kopyalar: true },
      { anahtar: 'fotograflar', tur: 'galeri', etiket: 'Fotoğraflar' },
      { anahtar: 'sonBasvuruTarihi', tur: 'tarih', etiket: 'Son başvuru tarihi', istegeBagli: true, ipucu: 'Yaklaşan bir etkinlikse doldur: bu tarihe kadar sayfada "İlgileniyorum" düğmesi görünür.' },
      { anahtar: 'oneCikan', tur: 'onay', etiket: 'Blog sayfasında en üstte göster', istegeBagli: true }
    ],
    ozet: (islem, k) => `Faaliyet ${islem}: ${k.rota || k.id}`
  },
  {
    anahtar: 'blog',
    baslik: 'Blog',
    tekil: 'Yazı',
    idli: true,
    ...klasorluFotoKurallari('images/blog'),
    idKaynagi: (kayit) => sadelestir(kayit.baslik),
    yeni: () => ({
      id: '', tarih: bugun(), saat: '', kategori: '', baslik: '', ozet: '', kapak: '', icerik: '', etiketler: []
    }),
    listeBasligi: (k) => k.baslik || '(başlıksız)',
    listeAlti: (k) => [tarihYaz(k.tarih), k.kategori].filter(Boolean).join(' · '),
    listeResmi: (k) => k.kapak,
    fotolar: (k) => [k.kapak, ...markdownResimleri(k.icerik)].filter(Boolean),
    alanlar: [
      { anahtar: 'baslik', tur: 'metin', etiket: 'Başlık', zorunlu: true },
      { anahtar: 'id', tur: 'kisaAd', etiket: 'Kısa ad (sayfa adresi)', sayfa: 'blog-detay.html' },
      { anahtar: 'tarih', tur: 'tarih', etiket: 'Tarih', zorunlu: true, yarim: true },
      { anahtar: 'saat', tur: 'saat', etiket: 'Saat', yarim: true },
      { anahtar: 'kategori', tur: 'metin', etiket: 'Kategori', yarim: true, oneriler: ['Düşünce', 'Böcek', 'Kod', 'Yazılım'], ipucu: 'Kartta rozet olarak görünür.' },
      { anahtar: 'etiketler', tur: 'etiketler', etiket: 'Etiket', yarim: true, secenekler: BLOG_ETIKETLERI, ekYerTutucu: 'Ek etiketler' },
      { anahtar: 'ozet', tur: 'uzun', etiket: 'Kısa özet', satir: 2, ipucu: 'Blog listesinde görünür.' },
      { anahtar: 'kapak', tur: 'kapak', etiket: 'Kapak fotoğrafı', kopyalar: true },
      { anahtar: 'icerik', tur: 'markdown', etiket: 'Yazı', zorunlu: true },
      { anahtar: 'oneCikan', tur: 'onay', etiket: 'Blog sayfasında en üstte göster', istegeBagli: true }
    ],
    ozet: (islem, k) => `Blog yazısı ${islem}: ${k.baslik || k.id}`
  },
  {
    anahtar: 'duyuru',
    baslik: 'Duyuru',
    tekil: 'Duyuru',
    idli: false,
    yeni: () => ({ tarih: bugun(), saat: '', baslik: '', metin: '' }),
    listeBasligi: (k) => k.baslik || '(başlıksız)',
    listeAlti: (k) => [tarihYaz(k.tarih), k.saat].filter(Boolean).join(' · '),
    listeResmi: () => '',
    fotolar: () => [],
    alanlar: [
      { anahtar: 'baslik', tur: 'metin', etiket: 'Başlık', zorunlu: true },
      { anahtar: 'tarih', tur: 'tarih', etiket: 'Tarih', zorunlu: true, yarim: true, ipucu: 'En yeni tarihli duyuru ana sayfada görünür.' },
      { anahtar: 'saat', tur: 'saat', etiket: 'Saat', yarim: true },
      { anahtar: 'metin', tur: 'uzun', etiket: 'Duyuru metni', zorunlu: true, satir: 5 }
    ],
    ozet: (islem, k) => `Duyuru ${islem}: ${k.baslik}`
  },
  {
    anahtar: 'calismalarim',
    baslik: 'Çalışmalarım',
    tekil: 'Çalışma',
    idli: false,
    yeni: () => ({ ad: '', kisaAciklama: '', aciklama: '', gorsel: '', link: '', etiketler: [] }),
    // digerleri: bu kayıt dışındaki çalışmalar (aynı adlı görsel varsa sonuna -2 eklenir)
    fotoYolu: (kayit, tur, no, uzanti, digerleri = []) => {
      const kullanilan = new Set(digerleri.map((k) => k.gorsel).filter(Boolean));
      const taban = `images/calismalarim/${sadelestir(kayit.ad) || 'calisma'}`;
      let yol = `${taban}.${uzanti}`;
      for (let i = 2; kullanilan.has(yol); i++) yol = `${taban}-${i}.${uzanti}`;
      return yol;
    },
    sahipMi: (kayit, yol, digerleri = []) =>
      yol.startsWith('images/calismalarim/') && !digerleri.some((k) => k.gorsel === yol),
    listeBasligi: (k) => k.ad || '(adsız)',
    listeAlti: (k) => k.kisaAciklama || '',
    listeResmi: (k) => k.gorsel,
    fotolar: (k) => [k.gorsel].filter(Boolean),
    alanlar: [
      { anahtar: 'ad', tur: 'metin', etiket: 'Proje adı', zorunlu: true },
      { anahtar: 'kisaAciklama', tur: 'metin', etiket: 'Kısa açıklama', ipucu: 'Bir cümle; kartta görünür.' },
      { anahtar: 'aciklama', tur: 'uzun', etiket: 'Detaylı açıklama', satir: 4 },
      { anahtar: 'link', tur: 'metin', etiket: 'Proje linki', tip: 'url', yerTutucu: 'https://...' },
      { anahtar: 'etiketler', tur: 'etiketler', etiket: 'Etiket', secenekler: CALISMA_ETIKETLERI, ekYerTutucu: 'Ek etiketler' },
      { anahtar: 'gorsel', tur: 'kapak', etiket: 'Görsel' }
    ],
    ozet: (islem, k) => `Çalışma ${islem}: ${k.ad}`
  },
  // Harita (harita.js okur). id addan otomatik üretilir, kısa ad alanı gösterilmez.
  {
    anahtar: 'yerler',
    baslik: 'Yerler',
    tekil: 'Yer',
    idli: true,
    otomatikId: 'yer',
    idKaynagi: (kayit) => sadelestir(kayit.ad),
    yeni: () => ({ id: '', ad: '', kategori: 'diğer', aciklama: '', lat: null, lng: null }),
    listeBasligi: (k) => k.ad || '(adsız)',
    listeAlti: (k) => haritaKategoriAdi(k.kategori),
    listeResmi: () => '',
    fotolar: () => [],
    alanlar: [
      { anahtar: 'ad', tur: 'metin', etiket: 'Ad', zorunlu: true, yerTutucu: 'örn. Burnaz plajı' },
      { anahtar: 'kategori', tur: 'haritaKategori', etiket: 'Kategori' },
      { anahtar: 'aciklama', tur: 'uzun', etiket: 'Açıklama', satir: 5, ipucu: 'Haritada yerin penceresinde görünür.' },
      { anahtar: 'konum', tur: 'konum', etiket: 'Konum', zorunlu: true }
    ],
    ozet: (islem, k) => `Yer ${islem}: ${k.ad || k.id}`
  },
  {
    anahtar: 'rotalar',
    baslik: 'Rotalar',
    tekil: 'Rota',
    idli: true,
    otomatikId: 'rota',
    yukseklikDoldur: true, // kaydederken eksik yükseklikler Open-Meteo'dan (admin/panel.js)
    idKaynagi: (kayit) => sadelestir(kayit.ad),
    yeni: () => ({ id: '', ad: '', kategori: 'yürüyüş', aciklama: '', faaliyet: '', noktalar: [] }),
    listeBasligi: (k) => k.ad || '(adsız)',
    listeAlti: (k) => [haritaKategoriAdi(k.kategori), rotaKm(k.noktalar)].filter(Boolean).join(' · '),
    // Bağlı faaliyet silinmiş ya da kısa adı değişmişse (faaliyetler yüklenemediyse uyarı verilmez)
    listeNotu: (k, veriler) => {
      const dosya = veriler && veriler.faaliyetler;
      if (!k.faaliyet || !dosya || !Array.isArray(dosya.veri)) return null;
      return dosya.veri.some((f) => f && f.id === k.faaliyet) ? null : { tur: 'uyari', metin: 'Bağlı faaliyet bulunamadı, yeniden seç' };
    },
    listeResmi: () => '',
    fotolar: () => [],
    alanlar: [
      { anahtar: 'ad', tur: 'metin', etiket: 'Ad', zorunlu: true, yerTutucu: 'örn. Karasu Şelalesi' },
      { anahtar: 'kategori', tur: 'haritaKategori', etiket: 'Kategori' },
      { anahtar: 'faaliyet', tur: 'faaliyetSec', etiket: 'Bağlı faaliyet', ipucu: 'Seçersen rota o faaliyetin sayfasında da görünür.' },
      { anahtar: 'aciklama', tur: 'uzun', etiket: 'Açıklama', satir: 5, ipucu: 'Haritada rotanın penceresinde görünür.' },
      { anahtar: 'noktalar', tur: 'rota', etiket: 'Rota çizgisi', zorunlu: true }
    ],
    ozet: (islem, k) => `Rota ${islem}: ${k.ad || k.id}`
  }
];

function kayitlar(veriler, anahtar) {
  const dosya = veriler && veriler[anahtar];
  return dosya && Array.isArray(dosya.veri) ? dosya.veri : [];
}

// harita.js (admin.html'de modüllerden önce yüklenir) kategorileri ve km hesabı
export function haritaKategorileri() {
  return (window.DenDenHarita && window.DenDenHarita.KATEGORILER) || [];
}

function haritaKategoriAdi(anahtar) {
  const k = haritaKategorileri().find((x) => x.key === anahtar);
  return k ? k.ad : (anahtar || '');
}

function rotaKm(noktalar) {
  const H = window.DenDenHarita;
  return H && Array.isArray(noktalar) && noktalar.length > 1 ? H.kmYaz(H.km(noktalar)) : '';
}
