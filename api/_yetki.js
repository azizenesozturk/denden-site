// Yönetim şifresi kontrolü: /api/yonetim (çizimler) ve /api/icerik (site içeriği) kullanır.
// İstekte "Authorization: Bearer <şifre>" beklenir. Şifre Vercel'de YONETIM_SIFRESI olarak durur.
import { createHash, timingSafeEqual } from 'node:crypto';
import { hata, ipAdresi } from './_ortak.js';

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

export function sifreAyarli() {
  return (process.env.YONETIM_SIFRESI || '').length >= SIFRE_MIN;
}

export function sifreAyarsizHatasi() {
  return hata(500, "Yönetim şifresi ayarlanmamış. Vercel'de YONETIM_SIFRESI ekle (en az 8 karakter).");
}

// Şifre doğruysa null, değilse gönderilecek hata yanıtını döndürür.
export function yetkiHatasi(istek) {
  if (!sifreAyarli()) return sifreAyarsizHatasi();
  const ip = ipAdresi(istek);
  if (cokHataVar(ip)) return hata(429, 'Çok fazla hatalı deneme. 15 dakika sonra tekrar dene.');
  const gelen = (istek.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
  if (!gelen || !sifreDogru(gelen, process.env.YONETIM_SIFRESI)) {
    hataKaydet(ip);
    return hata(401, 'Şifre yanlış.');
  }
  return null;
}
