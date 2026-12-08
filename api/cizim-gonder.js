// Çizim gönderme (Vercel Function): ciz.html'den gelen 32x32 çizimi doğrular,
// galeri için onay bekleyenlere kaydeder ve istenirse e-postayla bildirir.
//
// Vercel ayarları:
//   Storage > Blob (Private) projeye bağlı   çizimler galeri için kaydedilir
//   RESEND_API_KEY  (isteğe bağlı)           yeni çizim e-postayla da gelir
//   CIZIM_ALICI     (isteğe bağlı)           e-postanın gideceği adres
// İkisinden en az biri ayarlı olmalı.
//
// Not: Resend'in hazır test göndericisi (onboarding@resend.dev) yalnızca
// Resend hesabını açtığın adrese gönderir. Hesabı denden131345@gmail.com ile aç.

import { deflateSync } from 'node:zlib';
import {
  BOYUT, cevap, hata, ipAdresi, blobAyarli, sikistir, yeniId, bekleyeneEkle
} from './_ortak.js';

const VARSAYILAN_ALICI = 'denden131345@gmail.com';
const GONDEREN = 'DenDen <onboarding@resend.dev>';
const ONIZLEME_OLCEK = 16;        // e-postadaki önizleme 512x512
const AD_MAX = 40;
const NOT_MAX = 300;
const GOVDE_MAX = 32 * 1024;      // bayt; normal bir çizim ~11 KB
const PENCERE_MS = 10 * 60 * 1000;
const PENCERE_LIMIT = 5;          // aynı IP'den 10 dakikada en fazla 5 çizim
const RENK = /^#[0-9a-fA-F]{6}$/;

// IP başına son gönderim zamanları. Sunucu örneği yeniden başlayınca sıfırlanır;
// asıl üst sınırı Blob ve Resend'in aylık/günlük kotaları koyar.
const gonderimler = new Map();

// ---- PNG (bağımlılıksız: Node'un zlib'i yeterli) ----

const CRC_TABLOSU = (() => {
  const tablo = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    tablo[n] = c >>> 0;
  }
  return tablo;
})();

function crc32(veri) {
  let c = 0xffffffff;
  for (let i = 0; i < veri.length; i++) c = CRC_TABLOSU[(c ^ veri[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function pngParcasi(tur, veri) {
  const uzunluk = Buffer.alloc(4);
  uzunluk.writeUInt32BE(veri.length);
  const turVeVeri = Buffer.concat([Buffer.from(tur, 'ascii'), veri]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(turVeVeri));
  return Buffer.concat([uzunluk, turVeVeri, crc]);
}

function pngYap(genislik, yukseklik, rgba) {
  const satir = genislik * 4;
  const ham = Buffer.alloc((satir + 1) * yukseklik);
  for (let y = 0; y < yukseklik; y++) {
    ham[y * (satir + 1)] = 0; // satır filtresi: yok
    rgba.copy(ham, y * (satir + 1) + 1, y * satir, (y + 1) * satir);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(genislik, 0);
  ihdr.writeUInt32BE(yukseklik, 4);
  ihdr[8] = 8; // kanal başına 8 bit
  ihdr[9] = 6; // RGBA
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngParcasi('IHDR', ihdr),
    pngParcasi('IDAT', deflateSync(ham, { level: 9 })),
    pngParcasi('IEND', Buffer.alloc(0))
  ]);
}

function rgbDizisi(pikseller) {
  return pikseller.map((renk) => {
    if (!renk) return null;
    const n = parseInt(renk.slice(1), 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  });
}

// Asıl boyut: saydam yerler saydam kalır.
function asilRgba(rgb) {
  const rgba = Buffer.alloc(BOYUT * BOYUT * 4);
  rgb.forEach((renk, i) => {
    if (!renk) return;
    rgba[i * 4] = renk[0];
    rgba[i * 4 + 1] = renk[1];
    rgba[i * 4 + 2] = renk[2];
    rgba[i * 4 + 3] = 255;
  });
  return rgba;
}

// Büyütülmüş önizleme: saydam yerler editördeki gibi açık damalı zeminle gösterilir.
function onizlemeRgba(rgb, olcek) {
  const kenar = BOYUT * olcek;
  const kare = olcek / 2;
  const rgba = Buffer.alloc(kenar * kenar * 4);
  for (let y = 0; y < kenar; y++) {
    const satir = Math.floor(y / olcek) * BOYUT;
    for (let x = 0; x < kenar; x++) {
      let renk = rgb[satir + Math.floor(x / olcek)];
      if (!renk) {
        const acik = (Math.floor(x / kare) + Math.floor(y / kare)) % 2 === 0;
        renk = acik ? [0xff, 0xff, 0xff] : [0xd5, 0xda, 0xe2];
      }
      const o = (y * kenar + x) * 4;
      rgba[o] = renk[0];
      rgba[o + 1] = renk[1];
      rgba[o + 2] = renk[2];
      rgba[o + 3] = 255;
    }
  }
  return rgba;
}

// ---- Yardımcılar ----

function htmlKacis(metin) {
  return String(metin).replace(/[&<>"']/g, (h) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[h]);
}

// Kontrol ve yön değiştirme karakterlerini atar, boşlukları toparlar, uzunluğu kırpar.
function metniTemizle(deger, max, cokSatir) {
  if (typeof deger !== 'string') return '';
  let metin = deger.normalize('NFC').replace(/[‪-‮⁦-⁩]/g, '');
  if (cokSatir) {
    metin = metin
      .replace(/\r\n?/g, '\n')
      .replace(/[\u0000-\u0009\u000B-\u001F\u007F]/g, '')
      .replace(/\n{3,}/g, '\n\n');
  } else {
    metin = metin.replace(/[\u0000-\u001F\u007F]/g, ' ').replace(/\s+/g, ' ');
  }
  return Array.from(metin.trim()).slice(0, max).join('').trim();
}

function dosyaAdi(ad) {
  const harfler = { ç: 'c', ğ: 'g', ı: 'i', ö: 'o', ş: 's', ü: 'u', Ç: 'c', Ğ: 'g', İ: 'i', I: 'i', Ö: 'o', Ş: 's', Ü: 'u' };
  const kok = ad
    .replace(/[çğıöşüÇĞİIÖŞÜ]/g, (h) => harfler[h])
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 30)
    .replace(/-+$/g, '');
  return 'cizim-' + (kok || 'isimsiz') + '-32x32.png';
}

function sinirAsildi(ip, simdi = Date.now()) {
  const liste = (gonderimler.get(ip) || []).filter((zaman) => simdi - zaman < PENCERE_MS);
  if (liste.length >= PENCERE_LIMIT) {
    gonderimler.set(ip, liste);
    return true;
  }
  liste.push(simdi);
  gonderimler.set(ip, liste);
  if (gonderimler.size > 1000) {
    for (const [anahtar, zamanlar] of gonderimler) {
      if (!zamanlar.some((zaman) => simdi - zaman < PENCERE_MS)) gonderimler.delete(anahtar);
    }
  }
  return false;
}

// Tarayıcıdan gelen istek başka bir siteden gönderilmişse reddedilir.
function kaynakUygun(istek) {
  const kaynak = istek.headers.get('origin');
  if (!kaynak) return true;
  let kaynakHost;
  try {
    kaynakHost = new URL(kaynak).host;
  } catch {
    return false;
  }
  const hostlar = [istek.headers.get('x-forwarded-host'), istek.headers.get('host')];
  try {
    hostlar.push(new URL(istek.url).host);
  } catch {
    // istek.url her zaman tam adres olmayabilir
  }
  return hostlar.some((host) => host && host === kaynakHost);
}

// E-postadaki onay bağlantısı için sitenin adresi (ör. https://denden.vercel.app).
function siteAdresi(istek) {
  const host = istek.headers.get('x-forwarded-host') || istek.headers.get('host') || '';
  return /^[a-z0-9.-]+(:\d+)?$/i.test(host) ? 'https://' + host : '';
}

function epostaIcerigi({ ad, not, tarih, doluPiksel, onayAdresi }) {
  const notHtml = not
    ? htmlKacis(not).replace(/\n/g, '<br>')
    : '<span style="color:#8A9A96">Not yazılmamış.</span>';
  const onayHtml = onayAdresi
    ? `<a href="${htmlKacis(onayAdresi)}" style="display:inline-block;margin:0 0 16px;padding:12px 18px;background:#B2E50F;color:#1A2626;font-weight:700;font-size:15px;border-radius:8px;text-decoration:none">Galeride yayınlamak için aç</a>`
    : '';
  const html = `<!doctype html>
<html lang="tr">
<body style="margin:0;padding:24px;background:#1A2626;font-family:Arial,Helvetica,sans-serif;color:#C1AB85">
  <div style="max-width:560px;margin:0 auto;background:#2C3E3E;border-radius:12px;padding:24px">
    <h1 style="margin:0 0 4px;font-size:20px;color:#7BA7AF">Yeni çizim geldi!</h1>
    <p style="margin:0 0 16px;font-size:13px;color:#C1AB85">${htmlKacis(tarih)}</p>
    <img src="cid:cizim-onizleme" width="512" height="512" alt="Gönderilen çizim"
      style="display:block;width:100%;max-width:512px;height:auto;border-radius:8px">
    <p style="margin:16px 0 4px;font-size:15px;color:#E8DCC4"><strong style="color:#F3701E">Çizen:</strong> ${htmlKacis(ad)}</p>
    <p style="margin:0 0 16px;font-size:15px;line-height:1.5;color:#E8DCC4"><strong style="color:#F3701E">Not:</strong> ${notHtml}</p>
    ${onayHtml}
    <p style="margin:0;font-size:12px;color:#8A9A96">${doluPiksel} piksel boyandı. Asıl boyuttaki 32×32 PNG ekte.</p>
  </div>
</body>
</html>`;
  const metin = [
    'Yeni çizim geldi!',
    '',
    'Çizen: ' + ad,
    'Not: ' + (not || '-'),
    'Tarih: ' + tarih,
    ...(onayAdresi ? ['', 'Galeride yayınlamak için: ' + onayAdresi] : []),
    '',
    'Çizim ekte (32×32 PNG ve büyütülmüş önizleme).'
  ].join('\n');
  return { html, metin };
}

// Resend ile gönderir. Başarısızsa ziyaretçiye gösterilecek hata yanıtını döndürür.
async function epostaGonder({ anahtar, ad, not, pikseller, doluPiksel, onayAdresi }) {
  const alici = (process.env.CIZIM_ALICI || VARSAYILAN_ALICI).trim();
  const rgb = rgbDizisi(pikseller);
  const asilPng = pngYap(BOYUT, BOYUT, asilRgba(rgb));
  const onizlemePng = pngYap(
    BOYUT * ONIZLEME_OLCEK,
    BOYUT * ONIZLEME_OLCEK,
    onizlemeRgba(rgb, ONIZLEME_OLCEK)
  );
  const tarih = new Intl.DateTimeFormat('tr-TR', {
    dateStyle: 'long',
    timeStyle: 'short',
    timeZone: 'Europe/Istanbul'
  }).format(new Date());
  const icerik = epostaIcerigi({ ad, not, tarih, doluPiksel, onayAdresi });

  let yanit;
  try {
    yanit = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer ' + anahtar,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        from: GONDEREN,
        to: [alici],
        subject: 'Yeni çizim: ' + ad,
        html: icerik.html,
        text: icerik.metin,
        attachments: [
          {
            filename: 'onizleme.png',
            content: onizlemePng.toString('base64'),
            content_id: 'cizim-onizleme'
          },
          {
            filename: dosyaAdi(ad),
            content: asilPng.toString('base64')
          }
        ]
      }),
      signal: AbortSignal.timeout(10000)
    });
  } catch (err) {
    console.error('Resend isteği başarısız:', err);
    return { ok: false, hataYaniti: hata(502, 'Çizim gönderilemedi. Biraz sonra tekrar dene.') };
  }

  if (!yanit.ok) {
    const ayrinti = await yanit.text().catch(() => '');
    console.error('Resend hatası', yanit.status, ayrinti.slice(0, 500));
    if (yanit.status === 429) {
      return {
        ok: false,
        hataYaniti: hata(503, /quota/i.test(ayrinti)
          ? 'Bugünlük gönderim sınırı doldu. Yarın tekrar dene.'
          : 'Şu an çok yoğun. Biraz sonra tekrar dene.')
      };
    }
    return { ok: false, hataYaniti: hata(502, 'Çizim gönderilemedi. Biraz sonra tekrar dene.') };
  }
  return { ok: true };
}

// ---- İstek ----

async function cizimGonder(istek) {
  if (istek.method !== 'POST') {
    return hata(405, 'Bu adrese yalnızca çizim gönderilebilir.', { Allow: 'POST' });
  }
  if (!kaynakUygun(istek)) return hata(403, 'Bu istek kabul edilmedi.');

  const bildirilenBoyut = Number(istek.headers.get('content-length') || 0);
  if (bildirilenBoyut > GOVDE_MAX) return hata(413, 'Çizim verisi çok büyük.');

  let govde;
  try {
    const metin = await istek.text();
    if (Buffer.byteLength(metin) > GOVDE_MAX) return hata(413, 'Çizim verisi çok büyük.');
    govde = JSON.parse(metin);
  } catch {
    return hata(400, 'İstek okunamadı.');
  }
  if (!govde || typeof govde !== 'object' || Array.isArray(govde)) {
    return hata(400, 'İstek okunamadı.');
  }

  // Bal küpü: gizli alanı yalnızca botlar doldurur. Bota başarılı gibi görünür.
  if (typeof govde.web === 'string' && govde.web.trim() !== '') return cevap(200, { ok: true });

  const ad = metniTemizle(govde.ad, AD_MAX, false);
  if (!ad) return hata(400, 'Adını yazmayı unutma.');
  const not = metniTemizle(govde.not, NOT_MAX, true);

  const pikseller = govde.pikseller;
  if (!Array.isArray(pikseller) || pikseller.length !== BOYUT * BOYUT) {
    return hata(400, 'Çizim verisi bozuk.');
  }
  let doluPiksel = 0;
  for (const renk of pikseller) {
    if (renk === null) continue;
    if (typeof renk !== 'string' || !RENK.test(renk)) return hata(400, 'Çizim verisi bozuk.');
    doluPiksel++;
  }
  if (!doluPiksel) return hata(400, 'Tuval boş. Önce bir şeyler çiz.');

  if (sinirAsildi(ipAdresi(istek))) {
    return hata(429, 'Çok sık gönderdin. Birkaç dakika sonra tekrar dene.');
  }

  const blobVar = blobAyarli();
  const anahtar = process.env.RESEND_API_KEY;
  if (!blobVar && !anahtar) {
    console.error('Ne Blob deposu ne RESEND_API_KEY ayarlı; çizim alınamadı.');
    return hata(500, 'Gönderim şu an kapalı. Biraz sonra tekrar dene.');
  }

  // 1) Galeri için onay bekleyenlere kaydet
  if (blobVar) {
    const kayit = {
      v: 1,
      id: yeniId(),
      ad,
      not,
      tarih: new Date().toISOString(),
      ...sikistir(pikseller)
    };
    try {
      await bekleyeneEkle(kayit);
    } catch (err) {
      console.error('Çizim kaydedilemedi:', err);
      return hata(502, 'Çizim kaydedilemedi. Biraz sonra tekrar dene.');
    }
  }

  // 2) İsteğe bağlı e-posta bildirimi
  if (anahtar) {
    const site = siteAdresi(istek);
    const sonuc = await epostaGonder({
      anahtar,
      ad,
      not,
      pikseller,
      doluPiksel,
      onayAdresi: blobVar && site ? site + '/admin.html#cizimler' : ''
    });
    // Çizim kaydedildiyse e-posta hatası ziyaretçiyi ilgilendirmez.
    if (!sonuc.ok && !blobVar) return sonuc.hataYaniti;
  }

  return cevap(200, { ok: true, kaydedildi: blobVar });
}

export default {
  fetch: cizimGonder
};
