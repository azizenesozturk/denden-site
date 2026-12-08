// Blog tepkileri (Vercel Function): blog-detay.html'deki emoji tepkileri herkes için ortak sayılır.
//   GET  ?id=<yazı>&ziyaretci=<kimlik>          → { ok, sayilar, secim }
//   POST { id, ziyaretci, tepki }                tepki null ise ziyaretçinin tepkisi geri alınır
// Her ziyaretçinin bir yazıya tek tepkisi olur; başka tepkiye geçince eskisi 1 azalır.
//
// Depolama: Upstash Redis (Vercel > Storage > Upstash/KV bağlanınca anahtarlar kendiliğinden eklenir):
//   KV_REST_API_URL   ya da UPSTASH_REDIS_REST_URL
//   KV_REST_API_TOKEN ya da UPSTASH_REDIS_REST_TOKEN
// Anahtarlar:
//   tepki:sayi:<id>                 hash, tepki → sayı
//   tepki:secim:<id>:<ziyaretci>    ziyaretçinin o yazıdaki tepkisi
//   tepki:sinir:<ip özeti>          POST sınırı sayacı (10 dakika yaşar, ham IP saklanmaz)
import { createHash } from 'node:crypto';
import { Redis } from '@upstash/redis';
import { cevap, hata, ipAdresi } from './_ortak.js';

export const TEPKILER = ['aglama', 'saskin', 'kizgin', 'gulme', 'begeni', 'dag'];
const ID_KALIBI = /^[a-z0-9-]{1,100}$/;
const ZIYARETCI_KALIBI = /^[A-Za-z0-9-]{8,64}$/;
const SINIR_ISTEK = 30;
const SINIR_SANIYE = 10 * 60;

let ortamRedisi = null;
function redisAl() {
  const url = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!url || !token) return null;
  if (!ortamRedisi) ortamRedisi = new Redis({ url, token });
  return ortamRedisi;
}

const sayiAnahtari = (id) => 'tepki:sayi:' + id;
const secimAnahtari = (id, ziyaretci) => 'tepki:secim:' + id + ':' + ziyaretci;
const gecerliTepki = (deger) => TEPKILER.includes(deger);

function sayilariDuzenle(ham) {
  const sayilar = {};
  for (const tepki of TEPKILER) {
    const n = Number(ham && ham[tepki]);
    sayilar[tepki] = Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
  }
  return sayilar;
}

async function durumOku(redis, id, ziyaretci, secim) {
  const ham = await redis.hgetall(sayiAnahtari(id));
  return { ok: true, sayilar: sayilariDuzenle(ham), secim: gecerliTepki(secim) ? secim : null };
}

// IP başına 10 dakikada 30 POST. IP, sha256 özeti olarak tutulur.
async function sinirAsildi(redis, istek) {
  const ozet = createHash('sha256').update('denden-tepki:' + ipAdresi(istek)).digest('hex');
  const anahtar = 'tepki:sinir:' + ozet;
  const sayi = await redis.incr(anahtar);
  if (sayi === 1) await redis.expire(anahtar, SINIR_SANIYE);
  return sayi > SINIR_ISTEK;
}

async function tepkiYaz(redis, id, ziyaretci, yeni) {
  const secim = secimAnahtari(id, ziyaretci);
  const sayilar = sayiAnahtari(id);
  // Eski seçim, yenisi yazılırken atomik olarak alınır (SET … GET / GETDEL);
  // aynı istek iki kez gelirse ikincisinde eski = yeni olur ve sayılar değişmez.
  const eskiHam = yeni ? await redis.set(secim, yeni, { get: true }) : await redis.getdel(secim);
  const eski = gecerliTepki(eskiHam) ? eskiHam : null;
  if (eski !== yeni) {
    if (eski) {
      const kalan = await redis.hincrby(sayilar, eski, -1);
      if (kalan < 0) await redis.hset(sayilar, { [eski]: 0 });
    }
    if (yeni) await redis.hincrby(sayilar, yeni, 1);
  }
  return durumOku(redis, id, ziyaretci, yeni);
}

export function tepkiSistemi(redisVer = redisAl) {
  return async function tepki(istek) {
    if (istek.method !== 'GET' && istek.method !== 'POST') {
      return hata(405, 'Desteklenmeyen istek.', { Allow: 'GET, POST' });
    }
    const redis = redisVer();
    if (!redis) return hata(503, 'Tepki sistemi ayarlı değil (KV_REST_API_URL / KV_REST_API_TOKEN yok)');

    if (istek.method === 'GET') {
      const adres = new URL(istek.url);
      const id = adres.searchParams.get('id') || '';
      const ziyaretci = adres.searchParams.get('ziyaretci') || '';
      if (!ID_KALIBI.test(id)) return hata(400, 'Geçersiz yazı.');
      if (!ZIYARETCI_KALIBI.test(ziyaretci)) return hata(400, 'Geçersiz ziyaretçi.');
      try {
        const secim = await redis.get(secimAnahtari(id, ziyaretci));
        return cevap(200, await durumOku(redis, id, ziyaretci, secim));
      } catch (err) {
        console.error('Tepkiler okunamadı:', err);
        return hata(502, 'Tepkiler şu an alınamadı.');
      }
    }

    try {
      if (await sinirAsildi(redis, istek)) return hata(429, 'Çok hızlı, biraz sonra tekrar dene.');
    } catch (err) {
      console.error('Tepki sınırı kontrol edilemedi:', err);
      return hata(502, 'Tepki kaydedilemedi, biraz sonra tekrar dene.');
    }

    const govde = await istek.json().catch(() => null);
    const id = govde && govde.id;
    const ziyaretci = govde && govde.ziyaretci;
    const yeni = govde ? govde.tepki : undefined;
    if (typeof id !== 'string' || !ID_KALIBI.test(id)) return hata(400, 'Geçersiz yazı.');
    if (typeof ziyaretci !== 'string' || !ZIYARETCI_KALIBI.test(ziyaretci)) return hata(400, 'Geçersiz ziyaretçi.');
    if (yeni !== null && !gecerliTepki(yeni)) return hata(400, 'Geçersiz tepki.');

    try {
      return cevap(200, await tepkiYaz(redis, id, ziyaretci, yeni));
    } catch (err) {
      console.error('Tepki kaydedilemedi:', err);
      return hata(502, 'Tepki kaydedilemedi, biraz sonra tekrar dene.');
    }
  };
}

export default {
  fetch: tepkiSistemi()
};
