// Çizim yönetimi (Vercel Function): admin.html'deki "Çizimler" sekmesi kullanır.
//   GET                         bekleyenler + galeridekiler
//   POST { islem, id }          islem: 'yayinla' | 'sil' | 'kaldir'
// Her istekte "Authorization: Bearer <şifre>" gerekir.
//
// Vercel > Settings > Environment Variables:
//   YONETIM_SIFRESI  en az 8 karakterlik, kendi belirlediğin şifre
import { createHash, timingSafeEqual } from 'node:crypto';
import {
  cevap, hata, ipAdresi, blobAyarli, ID_KALIBI, GALERI_MAX,
  yayindakiler, yayindakileriGuncelle, bekleyenleriListele, bekleyeniOku, bekleyeniSil
} from './_ortak.js';

const SIFRE_MIN = 8;
const HATA_PENCERE_MS = 15 * 60 * 1000;
const HATA_LIMIT = 10;
const hataliDenemeler = new Map(); // ip -> hatalı deneme zamanları

function sifreDogru(gelen, beklenen) {
  // Karşılaştırma süresi şifreye göre değişmesin diye özetler karşılaştırılır.
  const a = createHash('sha256').update(String(gelen)).digest();
  const b = createHash('sha256').update(String(beklenen)).digest();
  return timingSafeEqual(a, b);
}

function cokHataVar(ip, simdi = Date.now()) {
  const liste = (hataliDenemeler.get(ip) || []).filter((zaman) => simdi - zaman < HATA_PENCERE_MS);
  hataliDenemeler.set(ip, liste);
  return liste.length >= HATA_LIMIT;
}

function hataKaydet(ip) {
  const liste = hataliDenemeler.get(ip) || [];
  liste.push(Date.now());
  hataliDenemeler.set(ip, liste);
}

async function yonetim(istek) {
  if (istek.method !== 'GET' && istek.method !== 'POST') {
    return hata(405, 'Desteklenmeyen istek.', { Allow: 'GET, POST' });
  }
  const sifre = process.env.YONETIM_SIFRESI || '';
  if (sifre.length < SIFRE_MIN) {
    return hata(500, "Yönetim şifresi ayarlanmamış. Vercel'de YONETIM_SIFRESI ekle (en az 8 karakter).");
  }
  if (!blobAyarli()) {
    return hata(500, "Çizim deposu bağlı değil. Vercel'de Storage > Blob oluşturup projeye bağla.");
  }

  const ip = ipAdresi(istek);
  if (cokHataVar(ip)) return hata(429, 'Çok fazla hatalı deneme. 15 dakika sonra tekrar dene.');
  const gelen = (istek.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
  if (!gelen || !sifreDogru(gelen, sifre)) {
    hataKaydet(ip);
    return hata(401, 'Şifre yanlış.');
  }

  try {
    if (istek.method === 'GET') {
      const [bekleyenler, yayinda] = await Promise.all([
        bekleyenleriListele(),
        yayindakiler({ taze: true })
      ]);
      return cevap(200, { ok: true, bekleyenler, yayinda: yayinda.liste });
    }

    const govde = await istek.json().catch(() => null);
    const islem = govde && govde.islem;
    const id = govde && govde.id;
    if (typeof id !== 'string' || !ID_KALIBI.test(id)) return hata(400, 'Geçersiz çizim.');

    if (islem === 'yayinla') {
      const kayit = await bekleyeniOku(id);
      if (!kayit) return hata(404, 'Çizim bulunamadı; zaten işlenmiş olabilir.');
      // Not galeriye taşınmaz, yalnızca sende kalır.
      const yayinKaydi = { id: kayit.id, ad: kayit.ad, tarih: kayit.tarih, p: kayit.p, d: kayit.d, g: kayit.g };
      await yayindakileriGuncelle((liste) =>
        [yayinKaydi, ...liste.filter((cizim) => cizim.id !== id)].slice(0, GALERI_MAX));
      await bekleyeniSil(id);
      return cevap(200, { ok: true, cizim: yayinKaydi });
    }
    if (islem === 'sil') {
      await bekleyeniSil(id);
      return cevap(200, { ok: true });
    }
    if (islem === 'kaldir') {
      await yayindakileriGuncelle((liste) => liste.filter((cizim) => cizim.id !== id));
      return cevap(200, { ok: true });
    }
    return hata(400, 'Bilinmeyen işlem.');
  } catch (err) {
    console.error('Yönetim işlemi başarısız:', err);
    return hata(502, 'İşlem yapılamadı. Biraz sonra tekrar dene.');
  }
}

export default {
  fetch: yonetim
};
