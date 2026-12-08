// Galeri (Vercel Function): onaylanıp yayınlanan çizimleri döndürür.
// Notlar burada yoktur; yalnızca ad, tarih ve pikseller.
// Yanıt Vercel'in CDN'inde kısa süre önbelleğe alınır, depo her ziyarette okunmaz.
import { cevap, hata, blobAyarli, yayindakiler } from './_ortak.js';

const ONBELLEK = { 'Cache-Control': 'public, max-age=0, s-maxage=60, stale-while-revalidate=300' };

async function galeri(istek) {
  if (istek.method !== 'GET') return hata(405, 'Yalnızca okunabilir.', { Allow: 'GET' });
  if (!blobAyarli()) return cevap(200, { ok: true, cizimler: [], kapali: true }, ONBELLEK);
  try {
    const { liste } = await yayindakiler();
    const cizimler = liste.map(({ id, ad, tarih, p, d, g }) => ({ id, ad, tarih, p, d, g }));
    return cevap(200, { ok: true, cizimler }, ONBELLEK);
  } catch (err) {
    console.error('Galeri okunamadı:', err);
    return hata(502, 'Galeri şu an yüklenemedi.');
  }
}

export default {
  fetch: galeri
};
