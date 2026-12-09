// Oyun skor tablosu (Vercel Function): oyun.html ve admin.html (İstatistik > Oyun skorları) kullanır.
//   GET                                  → { ok, liste: [{ sira, ad, skor }] }  ilk 10
//   GET ?tum=1          (yönetim şifresi) → ilk 100
//   POST { islem: 'baslat' }             → { ok, bilet }  her oyun başında; 1 saat geçerli
//   POST { islem: 'gonder', bilet, ad, skor } → { ok, yazildi, sira, liste }
//   DELETE { ad }       (yönetim şifresi) → adı tablodan siler
//
// Bilet, oyunun ne zaman başladığını sunucu saatiyle tutar ve bir kez kullanılır (GETDEL);
// gelen skor, o süre içinde oyunda ulaşılabilecek en yüksek rakımdan büyükse reddedilir.
// Aynı ad (küçük harfli hali) tabloda tek satırdır; yalnızca daha yüksek skor yazılır (ZADD GT).
//
// Depolama: Upstash Redis (api/tepki.js ile aynı ortam değişkenleri):
//   KV_REST_API_URL   ya da UPSTASH_REDIS_REST_URL
//   KV_REST_API_TOKEN ya da UPSTASH_REDIS_REST_TOKEN
// Anahtarlar:
//   skor:tablo                   sıralı küme, üye = adın küçük harfli hali, puan = skor
//   skor:adlar                   hash, küçük harfli ad → ilk yazıldığı biçim
//   skor:bilet:<bilet>           biletin alındığı an (ms), 1 saat yaşar
//   skor:sinir:<ip özeti>        gönderim sınırı sayacı (10 dakika yaşar, ham IP saklanmaz)
//   skor:bsinir:<ip özeti>       bilet sınırı sayacı (10 dakika yaşar)
import { createHash, randomBytes } from 'node:crypto';
import { Redis } from '@upstash/redis';
import { cevap, hata, ipAdresi } from './_ortak.js';
import { yetkiHatasi } from './_yetki.js';

const TABLO = 'skor:tablo';
const ADLAR = 'skor:adlar';
const biletAnahtari = (bilet) => 'skor:bilet:' + bilet;
const BILET_KALIBI = /^[a-f0-9]{32}$/;
const BILET_SANIYE = 60 * 60;
const TABLO_MAX = 100;
const ILK = 10;
const SINIR_SANIYE = 10 * 60;
const GONDERIM_SINIRI = 10;  // IP başına 10 dakikada
const BILET_SINIRI = 120;    // IP başına 10 dakikada (her oyun bir bilet)
const SKOR_MAX = 10000000;

// oyun.html ile aynı olmalı: skor her karede 0,15 × delta artar (delta = 60 FPS'e göre geçen kare),
// yani saniyede en fazla 9 m. Çiçek +100 m; ilki 15 sn'de, sonra en erken 12 sn'de bir gelir.
// Oyun durunca (sekme arka planda) oyun süresi duvar saatinden kısa kalır; bu hesap bunu cömertçe kapsar.
export const SANIYEDE_METRE = 0.15 * 60;
export const CICEK_BONUSU = 100;
export const CICEK_ARALIGI_SN = 12;
const PAY_SN = 5;        // ağ gecikmesi: bilet oyun başladıktan biraz sonra alınır
const PAY_ORAN = 1.1;    // %10 pay
const PAY_METRE = 50;

export function enYuksekSkor(gecenMs) {
  const sn = Math.max(0, gecenMs / 1000) + PAY_SN;
  const cicek = Math.floor(sn / CICEK_ARALIGI_SN) + 1;
  return Math.floor((sn * SANIYEDE_METRE + cicek * CICEK_BONUSU) * PAY_ORAN + PAY_METRE);
}

// Ad: 2–16 karakter, harf, rakam ve tek boşluk; bağlantı benzeri adlar reddedilir.
export function adDuzenle(ham) {
  if (typeof ham !== 'string') return null;
  const ad = ham.normalize('NFC').replace(/\s+/g, ' ').trim();
  const uzunluk = [...ad].length;
  if (uzunluk < 2 || uzunluk > 16) return null;
  if (!/^[\p{L}\p{N} ]+$/u.test(ad)) return null;
  if (/https?|www/i.test(ad)) return null;
  return ad;
}
const adAnahtari = (ad) => ad.toLocaleLowerCase('tr-TR');

let ortamRedisi = null;
function redisAl() {
  const url = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!url || !token) return null;
  // Adlar ("12", "1e5" gibi) sayıya çevrilmesin diye otomatik JSON çözme kapalı.
  if (!ortamRedisi) ortamRedisi = new Redis({ url, token, automaticDeserialization: false });
  return ortamRedisi;
}

async function sinirAsildi(redis, istek, onek, sinir) {
  const ozet = createHash('sha256').update('denden-skor:' + ipAdresi(istek)).digest('hex');
  const anahtar = onek + ozet;
  const sayi = Number(await redis.incr(anahtar));
  if (sayi === 1) await redis.expire(anahtar, SINIR_SANIYE);
  return sayi > sinir;
}

async function tabloOku(redis, adet) {
  const ham = await redis.zrange(TABLO, 0, adet - 1, { rev: true, withScores: true });
  const uyeler = [];
  for (let i = 0; i + 1 < ham.length; i += 2) uyeler.push([String(ham[i]), Number(ham[i + 1])]);
  if (!uyeler.length) return [];
  const adlar = await redis.hmget(ADLAR, ...uyeler.map(([uye]) => uye));
  return uyeler.map(([uye, skor], i) => ({
    sira: i + 1,
    ad: String((adlar && adlar[uye]) || uye),
    skor: Math.floor(skor)
  }));
}

// En fazla 100 kayıt: en düşükler silinir.
async function tabloyuKirp(redis) {
  const sayi = Number(await redis.zcard(TABLO));
  if (sayi <= TABLO_MAX) return;
  const fazla = (await redis.zrange(TABLO, 0, sayi - TABLO_MAX - 1)).map(String);
  if (!fazla.length) return;
  await redis.zrem(TABLO, ...fazla);
  await redis.hdel(ADLAR, ...fazla);
}

async function gonder(redis, govde, simdi) {
  const ad = adDuzenle(govde.ad);
  if (!ad) return hata(400, 'Ad 2–16 karakter olmalı; yalnızca harf, rakam ve boşluk.');
  const skor = govde.skor;
  if (!Number.isInteger(skor) || skor < 1 || skor > SKOR_MAX) return hata(400, 'Geçersiz skor.');
  const bilet = govde.bilet;
  if (typeof bilet !== 'string' || !BILET_KALIBI.test(bilet)) return hata(400, 'Geçersiz bilet.');

  const baslangic = Number(await redis.getdel(biletAnahtari(bilet)));
  if (!baslangic) return hata(409, 'Bu oyunun süresi doldu ya da skoru zaten gönderildi.');
  if (skor > enYuksekSkor(simdi - baslangic)) return hata(422, 'Bu skor bu kadar kısa bir oyunda olamaz.');

  const uye = adAnahtari(ad);
  const degisti = Number(await redis.zadd(TABLO, { gt: true, ch: true }, { score: skor, member: uye }));
  if (degisti) {
    await redis.hset(ADLAR, { [uye]: ad });
    await tabloyuKirp(redis);
  }
  const sira = await redis.zrevrank(TABLO, uye);
  return cevap(200, {
    ok: true,
    yazildi: Boolean(degisti),
    sira: sira === null || sira === undefined ? null : Number(sira) + 1,
    liste: await tabloOku(redis, ILK)
  });
}

export function skorSistemi(redisVer = redisAl, saat = () => Date.now()) {
  return async function skorTablosu(istek) {
    if (!['GET', 'POST', 'DELETE'].includes(istek.method)) {
      return hata(405, 'Desteklenmeyen istek.', { Allow: 'GET, POST, DELETE' });
    }
    const tum = istek.method === 'GET' && new URL(istek.url).searchParams.get('tum') === '1';
    if (istek.method === 'DELETE' || tum) {
      const yetki = yetkiHatasi(istek);
      if (yetki) return yetki;
    }
    const redis = redisVer();
    if (!redis) return hata(503, 'Skor tablosu ayarlı değil (KV_REST_API_URL / KV_REST_API_TOKEN yok).');

    try {
      if (istek.method === 'GET') {
        return cevap(200, { ok: true, liste: await tabloOku(redis, tum ? TABLO_MAX : ILK) });
      }

      const govde = await istek.json().catch(() => null);
      if (!govde || typeof govde !== 'object') return hata(400, 'Geçersiz istek.');

      if (istek.method === 'DELETE') {
        const ad = typeof govde.ad === 'string' ? govde.ad.trim() : '';
        if (!ad || ad.length > 64) return hata(400, 'Geçersiz ad.');
        const uye = adAnahtari(ad);
        const silinen = Number(await redis.zrem(TABLO, uye));
        await redis.hdel(ADLAR, uye);
        return cevap(200, { ok: true, silindi: silinen > 0, liste: await tabloOku(redis, TABLO_MAX) });
      }

      if (govde.islem === 'baslat') {
        if (await sinirAsildi(redis, istek, 'skor:bsinir:', BILET_SINIRI)) return hata(429, 'Çok hızlı, biraz sonra tekrar dene.');
        const bilet = randomBytes(16).toString('hex');
        await redis.set(biletAnahtari(bilet), String(saat()), { ex: BILET_SANIYE });
        return cevap(200, { ok: true, bilet });
      }
      if (govde.islem === 'gonder') {
        if (await sinirAsildi(redis, istek, 'skor:sinir:', GONDERIM_SINIRI)) {
          return hata(429, 'Çok fazla gönderim; 10 dakika sonra tekrar dene.');
        }
        return await gonder(redis, govde, saat());
      }
      return hata(400, 'Geçersiz işlem.');
    } catch (err) {
      console.error('Skor tablosu hatası:', err);
      return hata(502, 'Skor tablosu şu an kullanılamıyor, biraz sonra tekrar dene.');
    }
  };
}

export default {
  fetch: skorSistemi()
};
