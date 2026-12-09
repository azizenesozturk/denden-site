// Yönetim yetkisi: /api/yonetim (çizimler), /api/icerik (site içeriği), /api/istatistik, /api/skor ve /api/oturum kullanır.
// İstekte "Authorization: Bearer <şifre ya da oturum anahtarı>" beklenir. Şifre Vercel'de YONETIM_SIFRESI olarak durur.
//
// Oturum anahtarı ("Beni hatırla"): dd1.<yük>.<imza>  (base64url)
//   yük  = {"amac":"panel","iat":<sn>,"exp":<sn>}
//   imza = HMAC-SHA256(YONETIM_SIFRESI'nden türetilen anahtar, "dd1.<yük>")
// Şifre değişince imza anahtarı da değişir; hatırlanan bütün girişler kendiliğinden geçersiz olur.
import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { hata, ipAdresi } from './_ortak.js';

const SIFRE_MIN = 8;
const HATA_PENCERE_MS = 15 * 60 * 1000;
const HATA_LIMIT = 10;
const hataliDenemeler = new Map(); // ip -> hatalı deneme zamanları

export const ANAHTAR_ONEK = 'dd1.';
export const ANAHTAR_SURESI_SN = 30 * 24 * 60 * 60; // 30 gün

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

export function sifreAyarli() {
  return (process.env.YONETIM_SIFRESI || '').length >= SIFRE_MIN;
}

export function sifreAyarsizHatasi() {
  return hata(500, "Yönetim şifresi ayarlanmamış. Vercel'de YONETIM_SIFRESI ekle (en az 8 karakter).");
}

// İmza anahtarı şifrenin kendisi değil, ondan türetilen ayrı bir değerdir.
function imzaAnahtari() {
  return createHash('sha256').update('denden-panel-oturum-anahtari:' + process.env.YONETIM_SIFRESI).digest();
}

const b64 = (tampon) => Buffer.from(tampon).toString('base64url');
const imzala = (metin) => createHmac('sha256', imzaAnahtari()).update(metin).digest();

// 30 gün geçerli, imzalı oturum anahtarı: { anahtar, bitis (ms) }
export function anahtarUret(simdi = Date.now()) {
  const iat = Math.floor(simdi / 1000);
  const yuk = b64(JSON.stringify({ amac: 'panel', iat, exp: iat + ANAHTAR_SURESI_SN }));
  const govde = ANAHTAR_ONEK + yuk;
  return { anahtar: govde + '.' + b64(imzala(govde)), bitis: (iat + ANAHTAR_SURESI_SN) * 1000 };
}

// 'gecerli' | 'suresi-doldu' | 'gecersiz'
export function anahtarDurumu(anahtar, simdi = Date.now()) {
  if (typeof anahtar !== 'string' || !anahtar.startsWith(ANAHTAR_ONEK) || anahtar.length > 512) return 'gecersiz';
  const parcalar = anahtar.split('.');
  if (parcalar.length !== 3) return 'gecersiz';
  const govde = parcalar[0] + '.' + parcalar[1];
  const beklenen = imzala(govde);
  let gelen;
  try {
    gelen = Buffer.from(parcalar[2], 'base64url');
  } catch (err) {
    return 'gecersiz';
  }
  if (gelen.length !== beklenen.length || !timingSafeEqual(gelen, beklenen)) return 'gecersiz';
  let yuk;
  try {
    yuk = JSON.parse(Buffer.from(parcalar[1], 'base64url').toString('utf8'));
  } catch (err) {
    return 'gecersiz';
  }
  if (!yuk || yuk.amac !== 'panel' || !Number.isFinite(yuk.exp)) return 'gecersiz';
  return yuk.exp * 1000 > simdi ? 'gecerli' : 'suresi-doldu';
}

// Yetki doğruysa null, değilse gönderilecek hata yanıtını döndürür.
// yalnizSifre: oturum anahtarı kabul edilmez (yeni anahtar yalnızca şifreyle alınır; anahtar kendini uzatamaz).
// Hatalı şifre de, geçersiz ya da süresi dolmuş anahtar da hatalı deneme sayılır.
export function yetkiHatasi(istek, { yalnizSifre = false } = {}) {
  if (!sifreAyarli()) return sifreAyarsizHatasi();
  const ip = ipAdresi(istek);
  if (cokHataVar(ip)) return hata(429, 'Çok fazla hatalı deneme. 15 dakika sonra tekrar dene.');
  const gelen = (istek.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
  if (gelen.startsWith(ANAHTAR_ONEK) && !yalnizSifre) {
    const durum = anahtarDurumu(gelen);
    if (durum === 'gecerli') return null;
    hataKaydet(ip);
    return hata(401, durum === 'suresi-doldu'
      ? 'Oturumun süresi doldu, şifreni tekrar gir.'
      : 'Oturum geçersiz, şifreni tekrar gir.');
  }
  if (!gelen || !sifreDogru(gelen, process.env.YONETIM_SIFRESI)) {
    hataKaydet(ip);
    return hata(401, 'Şifre yanlış.');
  }
  return null;
}
