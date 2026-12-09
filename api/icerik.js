// Site içeriği yönetimi (Vercel Function): admin.html'deki Faaliyet, Blog, Duyuru,
// Çalışmalarım, Yerler ve Rotalar sekmeleri kullanır. Değişiklikler GitHub'a commit olarak yazılır.
//   GET  [?dosya=faaliyetler]   → { dosyalar: { faaliyetler: { veri, sha }, ... } }
//   POST { islem: 'foto', veri: base64 }            → fotoğrafı yükler, { sha } döner (commit yok)
//   POST { islem: 'kaydet', dosya, veri, sha, ekler, silinecekler, ozet } → tek commit
// Her istekte "Authorization: Bearer <YONETIM_SIFRESI>" gerekir. GitHub ayarı: api/_github.js
import { cevap, hata } from './_ortak.js';
import { yetkiHatasi } from './_yetki.js';
import {
  githubAyarli, dosyalariOku, blobYukle, kaydet,
  GithubHatasi, CakismaHatasi, FotoBulunamadiHatasi
} from './_github.js';

const DOSYALAR = ['faaliyetler', 'blog', 'duyuru', 'calismalarim', 'yerler', 'rotalar'];
const ID_LI = new Set(['faaliyetler', 'blog', 'yerler', 'rotalar']);
const GOVDE_MAX = 4.4 * 1024 * 1024;
const FOTO_MAX = 3.2 * 1024 * 1024;
const JSON_MAX = 2 * 1024 * 1024;
const KAYIT_MAX = 2000;
const EK_MAX = 60;
const SIL_MAX = 400;
const ID_KALIBI = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const SHA_KALIBI = /^[0-9a-f]{40}$/;
const RESIM_ONEK = /^images\/(?:faaliyetler|blog|calismalarim)\//;
const RESIM_UZANTI = /\.(?:jpe?g|png|webp|gif)$/i;
const YOL_PARCASI = /^[\p{L}\p{N}._\- ()]+$/u;

const ROTA_NOKTA_MIN = 2;
const ROTA_NOKTA_MAX = 3000;

const sayiMi = (v) => typeof v === 'number' && Number.isFinite(v);
const enlemMi = (v) => sayiMi(v) && v >= -90 && v <= 90;
const boylamMi = (v) => sayiMi(v) && v >= -180 && v <= 180;

// [lat, lng] ya da [lat, lng, yükseklik]
function noktaGecerli(nokta) {
  return Array.isArray(nokta) && (nokta.length === 2 || nokta.length === 3) &&
    enlemMi(nokta[0]) && boylamMi(nokta[1]) && (nokta.length === 2 || sayiMi(nokta[2]));
}

// Yer ve rota kayıtlarının koordinatları; sorun varsa kullanıcıya gösterilecek mesajı döner.
function haritaKaydiHatasi(dosya, kayit) {
  const ad = `"${typeof kayit.ad === 'string' && kayit.ad ? kayit.ad.slice(0, 60) : kayit.id}"`;
  if (dosya === 'yerler' && (!enlemMi(kayit.lat) || !boylamMi(kayit.lng))) {
    return `${ad} yerinin konumu geçersiz (enlem -90..90, boylam -180..180 arası sayı olmalı).`;
  }
  if (dosya === 'rotalar') {
    const noktalar = kayit.noktalar;
    if (!Array.isArray(noktalar) || noktalar.length < ROTA_NOKTA_MIN || noktalar.length > ROTA_NOKTA_MAX) {
      return `${ad} rotasında ${ROTA_NOKTA_MIN} ile ${ROTA_NOKTA_MAX} arası nokta olmalı.`;
    }
    if (!noktalar.every(noktaGecerli)) {
      return `${ad} rotasında geçersiz bir nokta var (her nokta [enlem, boylam] ya da [enlem, boylam, yükseklik] olmalı).`;
    }
  }
  return '';
}

// Rota noktaları dosyada tek satırda dursun: [36.1, 36.2, 540]
// (JSON.stringify(…, 2) her sayıyı ayrı satıra yazar; dosya hem uzar hem okunmaz olur).
// Yalnızca stringify'ın alt alta yazdığı dizilere uyar (metin içindeki "[1,2]" gibi yazılara dokunmaz).
const NOKTA_SATIRI = /\[\n +(-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?),\n +(-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)(?:,\n +(-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?))?\n +\]/g;
function jsonYaz(dosya, veri) {
  const metin = JSON.stringify(veri, null, 2) + '\n';
  if (dosya !== 'rotalar') return metin;
  return metin.replace(NOKTA_SATIRI, (tam, a, b, c) => `[${[a, b, c].filter((x) => x !== undefined).join(', ')}]`);
}

function dosyaYolu(dosya) {
  return `data/${dosya}.json`;
}

// Yalnızca images/faaliyetler|blog|calismalarim altındaki resim dosyalarına izin verilir.
function resimYoluGecerli(yol) {
  if (typeof yol !== 'string' || yol.length > 200 || !RESIM_ONEK.test(yol) || !RESIM_UZANTI.test(yol)) return false;
  const parcalar = yol.split('/');
  if (parcalar.length > 4) return false;
  return parcalar.every((parca) => parca && parca !== '.' && parca !== '..' && YOL_PARCASI.test(parca));
}

function resimMi(veri) {
  if (veri.length < 12) return false;
  const jpeg = veri[0] === 0xff && veri[1] === 0xd8 && veri[2] === 0xff;
  const png = veri.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  const webp = veri.subarray(0, 4).toString('latin1') === 'RIFF' && veri.subarray(8, 12).toString('latin1') === 'WEBP';
  return jpeg || png || webp;
}

function duzObje(deger) {
  return deger !== null && typeof deger === 'object' && !Array.isArray(deger);
}

function githubHataYaniti(err) {
  if (err instanceof CakismaHatasi) {
    return cevap(409, {
      ok: false,
      cakisma: true,
      hata: 'Bu bölüm sen düzenlerken başka bir yerden değişti.'
    });
  }
  if (err instanceof FotoBulunamadiHatasi) {
    return hata(400, "Bir fotoğraf GitHub'a ulaşmamış. Fotoğrafı yeniden seçip tekrar kaydet.");
  }
  if (err instanceof GithubHatasi) {
    if (err.durum === 401) {
      return hata(502, "GitHub anahtarı (GITHUB_TOKEN) geçersiz ya da süresi dolmuş. Yeni token oluşturup Vercel'de güncelle.");
    }
    if (err.durum === 403) {
      return hata(502, 'GitHub anahtarının bu depoya yazma izni yok (Contents: Read and write gerekli) ya da GitHub istek sınırı doldu.');
    }
    if (err.durum === 404) {
      return hata(502, "GitHub deposu bulunamadı. Token'ın denden-site deposuna erişimi olduğundan emin ol.");
    }
  }
  return hata(502, 'GitHub şu an yanıt vermedi. Biraz sonra tekrar dene.');
}

async function oku(istek) {
  const istenen = new URL(istek.url).searchParams.get('dosya');
  if (istenen && !DOSYALAR.includes(istenen)) return hata(400, 'Bilinmeyen bölüm.');
  const dosyalar = istenen ? [istenen] : DOSYALAR;
  const okunan = await dosyalariOku(dosyalar.map(dosyaYolu));
  const sonuc = {};
  for (const dosya of dosyalar) {
    const { metin, sha } = okunan[dosyaYolu(dosya)];
    if (metin === null) {
      sonuc[dosya] = { veri: [], sha: null };
      continue;
    }
    try {
      const veri = JSON.parse(metin);
      sonuc[dosya] = Array.isArray(veri)
        ? { veri, sha }
        : { veri: null, sha, hata: `${dosya}.json bir liste değil.` };
    } catch (err) {
      sonuc[dosya] = { veri: null, sha, hata: `${dosya}.json bozuk (JSON okunamadı).` };
    }
  }
  return cevap(200, { ok: true, dosyalar: sonuc });
}

async function fotoYukle(govde) {
  if (typeof govde.veri !== 'string' || !govde.veri) return hata(400, 'Fotoğraf boş.');
  const veri = Buffer.from(govde.veri, 'base64');
  if (veri.length > FOTO_MAX) return hata(413, 'Fotoğraf çok büyük.');
  if (!resimMi(veri)) return hata(400, 'Bu dosya bir fotoğraf değil (JPEG, PNG ya da WebP olmalı).');
  const sha = await blobYukle(veri);
  return cevap(200, { ok: true, sha });
}

async function kayitYaz(govde) {
  const { dosya, veri, sha, ekler = [], silinecekler = [] } = govde;
  if (!DOSYALAR.includes(dosya)) return hata(400, 'Bilinmeyen bölüm.');
  if (!Array.isArray(veri) || veri.length > KAYIT_MAX || !veri.every(duzObje)) {
    return hata(400, 'Kayıt listesi geçersiz.');
  }
  if (ID_LI.has(dosya)) {
    const idler = new Set();
    for (const kayit of veri) {
      if (typeof kayit.id !== 'string' || !ID_KALIBI.test(kayit.id)) {
        return hata(400, 'Kısa ad (id) yalnızca küçük harf, rakam ve tire içerebilir.');
      }
      if (idler.has(kayit.id)) return hata(400, `"${kayit.id}" kısa adı iki kez kullanılmış.`);
      idler.add(kayit.id);
      const haritaHatasi = haritaKaydiHatasi(dosya, kayit);
      if (haritaHatasi) return hata(400, haritaHatasi);
    }
  }
  if (sha !== null && sha !== undefined && (typeof sha !== 'string' || !SHA_KALIBI.test(sha))) {
    return hata(400, 'Sürüm bilgisi geçersiz.');
  }
  if (!Array.isArray(ekler) || ekler.length > EK_MAX ||
      !ekler.every((ek) => duzObje(ek) && resimYoluGecerli(ek.yol) && typeof ek.sha === 'string' && SHA_KALIBI.test(ek.sha))) {
    return hata(400, 'Fotoğraf listesi geçersiz.');
  }
  if (new Set(ekler.map((ek) => ek.yol)).size !== ekler.length) return hata(400, 'Aynı fotoğraf yolu iki kez var.');
  if (!Array.isArray(silinecekler) || silinecekler.length > SIL_MAX || !silinecekler.every(resimYoluGecerli)) {
    return hata(400, 'Silinecek dosya listesi geçersiz.');
  }
  const metin = jsonYaz(dosya, veri);
  if (Buffer.byteLength(metin) > JSON_MAX) return hata(413, 'İçerik çok büyük.');

  const ozet = String(govde.ozet || '').replace(/[\u0000-\u001f\u007f]+/g, ' ').trim().slice(0, 100);
  const sonuc = await kaydet({
    yol: dosyaYolu(dosya),
    metin,
    eskiSha: sha || null,
    ekler,
    silinecekler,
    mesaj: `Yönetim paneli: ${ozet || dosya + ' güncellendi'}`
  });
  return cevap(200, { ok: true, sha: sonuc.sha, commit: sonuc.commitSha });
}

async function icerik(istek) {
  if (istek.method !== 'GET' && istek.method !== 'POST') {
    return hata(405, 'Desteklenmeyen istek.', { Allow: 'GET, POST' });
  }
  const yetkiYok = yetkiHatasi(istek);
  if (yetkiYok) return yetkiYok;
  if (!githubAyarli()) {
    return hata(500, "GitHub bağlantısı ayarlanmamış. Vercel'de GITHUB_TOKEN ekleyip yeniden yayınla (Redeploy).");
  }

  try {
    if (istek.method === 'GET') return await oku(istek);

    if (Number(istek.headers.get('content-length') || 0) > GOVDE_MAX) return hata(413, 'İstek çok büyük.');
    const metin = await istek.text();
    if (metin.length > GOVDE_MAX) return hata(413, 'İstek çok büyük.');
    let govde;
    try {
      govde = JSON.parse(metin);
    } catch (err) {
      return hata(400, 'İstek okunamadı.');
    }
    if (!duzObje(govde)) return hata(400, 'İstek okunamadı.');
    if (govde.islem === 'foto') return await fotoYukle(govde);
    if (govde.islem === 'kaydet') return await kayitYaz(govde);
    return hata(400, 'Bilinmeyen işlem.');
  } catch (err) {
    console.error('İçerik işlemi başarısız:', err);
    return githubHataYaniti(err);
  }
}

export default {
  fetch: icerik
};
