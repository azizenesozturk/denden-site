// Ziyaretçi istatistiği (Vercel Function): admin.html'deki "İstatistik" sekmesi kullanır.
//   GET   son 30 günün Vercel Web Analytics özetini döndürür
// Her istekte "Authorization: Bearer <yönetim şifresi>" gerekir.
//
// Vercel > Settings > Environment Variables:
//   ISTATISTIK_TOKEN      Vercel erişim anahtarı (Account Settings > Tokens)
//   ISTATISTIK_PROJE_ID   isteğe bağlı: prj_ ile başlayan proje kimliği; yoksa Vercel'in verdiği
//                         VERCEL_PROJECT_ID (bu sitenin kendi projesi) kullanılır
//   ISTATISTIK_EKIP       ekip kısa adı (API'ye slug olarak gider)
//
// Belge: https://vercel.com/docs/analytics/web-analytics-api
import { cevap, hata } from './_ortak.js';
import { yetkiHatasi } from './_yetki.js';

const API = 'https://api.vercel.com/v1/query/web-analytics/visits';
const GUN_SAYISI = 30;
const ZAMAN_ASIMI_MS = 10000;

class VercelHatasi extends Error {
  constructor(durum) {
    super('Vercel isteği başarısız: ' + durum);
    this.durum = durum;
  }
}

// Türkiye saatine göre bugünün tarihi: 'YYYY-MM-DD'
function bugunTurkiye() {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Istanbul', year: 'numeric', month: '2-digit', day: '2-digit'
  }).format(new Date());
}

// 'YYYY-MM-DD' tarihine gün ekler (eksi de olur).
function gunEkle(tarih, gun) {
  const [y, a, g] = tarih.split('-').map(Number);
  return new Date(Date.UTC(y, a - 1, g + gun)).toISOString().slice(0, 10);
}

function sayi(deger) {
  const n = Number(deger);
  return Number.isFinite(n) ? n : 0;
}

async function sorgu(yol, parametreler) {
  const adres = new URL(API + '/' + yol);
  const tum = {
    projectId: process.env.ISTATISTIK_PROJE_ID || process.env.VERCEL_PROJECT_ID,
    slug: process.env.ISTATISTIK_EKIP,
    ...parametreler
  };
  for (const [ad, deger] of Object.entries(tum)) adres.searchParams.set(ad, String(deger));

  let yanit;
  try {
    yanit = await fetch(adres, {
      headers: { Authorization: 'Bearer ' + process.env.ISTATISTIK_TOKEN },
      signal: AbortSignal.timeout(ZAMAN_ASIMI_MS)
    });
  } catch (err) {
    throw new VercelHatasi(0);
  }
  if (!yanit.ok) throw new VercelHatasi(yanit.status);
  const govde = await yanit.json().catch(() => null);
  if (!govde || govde.data === undefined) throw new VercelHatasi(0);
  return govde.data;
}

// Gruplanmış sorgu: [{ ad, ziyaretci, goruntuleme }]
async function grupla(boyut, limit, since, until) {
  const veri = await sorgu('aggregate', { by: boyut, limit, since, until });
  return (Array.isArray(veri) ? veri : []).map((satir) => ({
    ad: satir[boyut] == null ? '' : String(satir[boyut]),
    ziyaretci: sayi(satir.visitors),
    goruntuleme: sayi(satir.pageviews)
  }));
}

// Tarih aralığındaki toplam tekil ziyaretçi ve sayfa görüntüleme.
async function say(since, until) {
  const veri = await sorgu('count', { since, until });
  if (!veri || typeof veri.visitors !== 'number') return null;
  return { ziyaretci: sayi(veri.visitors), goruntuleme: sayi(veri.pageviews) };
}

function gunlukToplam(gunluk, since) {
  return gunluk
    .filter((g) => g.tarih >= since)
    .reduce((t, g) => ({ ziyaretci: t.ziyaretci + g.ziyaretci, goruntuleme: t.goruntuleme + g.goruntuleme }),
      { ziyaretci: 0, goruntuleme: 0 });
}

function vercelMesaji(durum) {
  if (durum === 401 || durum === 403) return 'İstatistik anahtarı geçersiz ya da yetkisiz (ISTATISTIK_TOKEN).';
  if (durum === 404) return 'Proje bulunamadı (ISTATISTIK_PROJE_ID / ISTATISTIK_EKIP).';
  return 'Vercel şu an yanıt vermedi.';
}

async function istatistik(istek) {
  if (istek.method !== 'GET') return hata(405, 'Desteklenmeyen istek.', { Allow: 'GET' });
  const yetkiYok = yetkiHatasi(istek);
  if (yetkiYok) return yetkiYok;

  const eksikler = [];
  if (!process.env.ISTATISTIK_TOKEN) eksikler.push('ISTATISTIK_TOKEN');
  if (!process.env.ISTATISTIK_PROJE_ID && !process.env.VERCEL_PROJECT_ID) eksikler.push('ISTATISTIK_PROJE_ID');
  if (!process.env.ISTATISTIK_EKIP) eksikler.push('ISTATISTIK_EKIP');
  if (eksikler.length) {
    return hata(500, 'İstatistik ayarı eksik: ' + eksikler.join(', ') + ". Vercel'de ekleyip yeniden yayınla.");
  }

  const bugun = bugunTurkiye();
  const hafta = gunEkle(bugun, -6);
  const ay = gunEkle(bugun, -(GUN_SAYISI - 1));

  try {
    const [gunlukHam, sayfalar, kaynaklar, cihazlar, ulkeler, bugunSayi, haftaSayi, aySayi] = await Promise.all([
      sorgu('aggregate', { by: 'day', since: ay, until: bugun }),
      grupla('requestPath', 10, ay, bugun),
      grupla('referrerHostname', 8, ay, bugun),
      grupla('deviceType', 3, ay, bugun),
      grupla('country', 5, ay, bugun),
      say(bugun, bugun),
      say(hafta, bugun),
      say(ay, bugun)
    ]);

    // Veri olmayan günler de 0 ile listede yer alsın (grafik 30 çubuk olsun).
    const gunlere = new Map();
    for (const satir of Array.isArray(gunlukHam) ? gunlukHam : []) {
      const tarih = String(satir.timestamp || '').slice(0, 10);
      if (tarih) gunlere.set(tarih, { ziyaretci: sayi(satir.visitors), goruntuleme: sayi(satir.pageviews) });
    }
    const gunluk = [];
    for (let i = 0; i < GUN_SAYISI; i++) {
      const tarih = gunEkle(ay, i);
      gunluk.push({ tarih, ...(gunlere.get(tarih) || { ziyaretci: 0, goruntuleme: 0 }) });
    }

    // Tekil ziyaretçi sayısı alınamazsa günlük değerler toplanır ("ziyaret" olarak gösterilir).
    const tekil = Boolean(bugunSayi && haftaSayi && aySayi);
    const ozet = tekil
      ? { bugun: bugunSayi, hafta: haftaSayi, ay: aySayi }
      : { bugun: gunlukToplam(gunluk, bugun), hafta: gunlukToplam(gunluk, hafta), ay: gunlukToplam(gunluk, ay) };

    return cevap(200, {
      ok: true,
      aralik: { since: ay, until: bugun },
      tekil,
      ozet,
      gunluk,
      sayfalar,
      kaynaklar,
      cihazlar,
      ulkeler
    });
  } catch (err) {
    if (err instanceof VercelHatasi) {
      console.error('Vercel Web Analytics:', err.durum);
      return hata(502, vercelMesaji(err.durum));
    }
    console.error('İstatistik alınamadı:', err);
    return hata(502, 'Vercel şu an yanıt vermedi.');
  }
}

export default {
  fetch: istatistik
};
