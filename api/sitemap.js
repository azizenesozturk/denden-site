// Site haritası (Vercel Function): vercel.json /sitemap.xml adresini buraya yönlendirir.
// Ana sayfalar + her faaliyet (faaliyet-detay.html?id=…) ve blog yazısı (blog-detay.html?id=…), tarihleriyle.
// Veri, sitenin kendi data/*.json dosyalarından okunur; panel yeni içerik ekleyince harita da güncellenir.
// CDN'de 1 saat önbelleklenir.

const SITE = 'https://denden.vercel.app';
const ZAMAN_ASIMI_MS = 8000;
const ID_KALIBI = /^[a-z0-9-]{1,100}$/;
const TARIH_KALIBI = /^\d{4}-\d{2}-\d{2}/;

const ANA_SAYFALAR = [
  { yol: '/', veri: ['faaliyetler', 'blog', 'duyuru'], oncelik: '1.0' },
  { yol: '/faaliyetler.html', veri: ['faaliyetler'], oncelik: '0.9' },
  { yol: '/blog.html', veri: ['blog'], oncelik: '0.8' },
  { yol: '/duyuru.html', veri: ['duyuru'], oncelik: '0.6' },
  { yol: '/calismalarim.html', oncelik: '0.6' },
  { yol: '/tokish.html', oncelik: '0.8' },
  { yol: '/oyun.html', oncelik: '0.5' },
  { yol: '/ciz.html', oncelik: '0.5' },
  { yol: '/hakkimda.html', oncelik: '0.5' },
  { yol: '/iletisim.html', oncelik: '0.4' }
];

const xmlKacis = (metin) => String(metin)
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');

// Gelecekteki (planlanan) tarihler bugüne çekilir; geçersizse tarih yazılmaz.
export function tarihDuzenle(deger, bugun = new Date().toISOString().slice(0, 10)) {
  const tarih = typeof deger === 'string' && TARIH_KALIBI.test(deger) ? deger.slice(0, 10) : '';
  if (!tarih || Number.isNaN(Date.parse(tarih))) return '';
  return tarih > bugun ? bugun : tarih;
}

async function jsonAl(kok, dosya) {
  const yanit = await fetch(`${kok}/data/${dosya}.json`, { signal: AbortSignal.timeout(ZAMAN_ASIMI_MS) });
  if (!yanit.ok) throw new Error(`${dosya}.json: ${yanit.status}`);
  const veri = await yanit.json();
  return Array.isArray(veri) ? veri : [];
}

// Önce isteğin geldiği adres (önizleme dağıtımları), olmazsa canlı site
async function veriOku(istek, dosya) {
  const kokler = [...new Set([new URL(istek.url).origin, SITE])];
  for (const kok of kokler) {
    try {
      return await jsonAl(kok, dosya);
    } catch (hata) {
      console.warn('Site haritası verisi okunamadı:', kok, hata.message);
    }
  }
  return null;
}

const enYeni = (tarihler) => tarihler.filter(Boolean).sort().pop() || '';

export function haritaYaz({ faaliyetler, blog, duyuru }, bugun) {
  const veriler = { faaliyetler: faaliyetler || [], blog: blog || [], duyuru: duyuru || [] };
  const satirlar = [];
  const ekle = (yol, tarih, oncelik) => {
    satirlar.push('  <url>\n' +
      `    <loc>${xmlKacis(SITE + yol)}</loc>\n` +
      (tarih ? `    <lastmod>${tarih}</lastmod>\n` : '') +
      (oncelik ? `    <priority>${oncelik}</priority>\n` : '') +
      '  </url>');
  };
  for (const sayfa of ANA_SAYFALAR) {
    const tarih = enYeni((sayfa.veri || []).flatMap((ad) => veriler[ad].map((k) => tarihDuzenle(k && k.tarih, bugun))));
    ekle(sayfa.yol, tarih, sayfa.oncelik);
  }
  const ayrintilar = [
    ['faaliyetler', '/faaliyet-detay.html?id=', '0.7'],
    ['blog', '/blog-detay.html?id=', '0.7']
  ];
  for (const [ad, onek, oncelik] of ayrintilar) {
    const gorulen = new Set();
    for (const kayit of veriler[ad]) {
      if (!kayit || typeof kayit.id !== 'string' || !ID_KALIBI.test(kayit.id) || gorulen.has(kayit.id)) continue;
      gorulen.add(kayit.id);
      ekle(onek + kayit.id, tarihDuzenle(kayit.tarih, bugun), oncelik);
    }
  }
  return '<?xml version="1.0" encoding="UTF-8"?>\n' +
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
    satirlar.join('\n') + '\n</urlset>\n';
}

export async function siteHaritasi(istek) {
  if (istek.method !== 'GET' && istek.method !== 'HEAD') {
    return new Response('Desteklenmeyen istek.', { status: 405, headers: { Allow: 'GET, HEAD' } });
  }
  const [faaliyetler, blog, duyuru] = await Promise.all(['faaliyetler', 'blog', 'duyuru'].map((d) => veriOku(istek, d)));
  const hicYok = !faaliyetler && !blog && !duyuru;
  const xml = haritaYaz({ faaliyetler, blog, duyuru });
  return new Response(istek.method === 'HEAD' ? null : xml, {
    status: 200,
    headers: {
      'Content-Type': 'application/xml; charset=utf-8',
      // Veri okunamadıysa (yalnızca ana sayfalar) kısa önbellek; bir sonraki istekte yeniden denensin.
      'Cache-Control': hicYok
        ? 'public, max-age=0, s-maxage=300'
        : 'public, max-age=0, s-maxage=3600, stale-while-revalidate=86400'
    }
  });
}

export default {
  fetch: siteHaritasi
};
