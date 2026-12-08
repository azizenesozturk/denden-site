// Çizim özelliğinin sunucu tarafında ortak kullanılan parçaları.
// Adı alt çizgiyle başladığı için Vercel bu dosyayı ayrı bir fonksiyona çevirmez;
// cizim-gonder.js, galeri.js ve yonetim.js bunu içe aktarır.
//
// Depolama: Vercel Blob (özel / private mağaza). Vercel'de Storage > Blob ile oluşturulup
// projeye bağlanınca BLOB_READ_WRITE_TOKEN kendiliğinden eklenir.
//   galeri/bekleyen/<id>.json  onay bekleyen çizimler (ad + not + pikseller)
//   galeri/yayinda.json        galeride görünenler (ad + pikseller, not yok)

import { get, head, put, list, del, BlobPreconditionFailedError, BlobNotFoundError } from '@vercel/blob';

export const BOYUT = 32;
export const YAYINDA_YOLU = 'galeri/yayinda.json';
export const BEKLEYEN_ONEK = 'galeri/bekleyen/';
export const GALERI_MAX = 500;
export const ID_KALIBI = /^[a-z0-9]{6,12}-[a-f0-9]{8}$/;

export function cevap(durum, veri, ekBasliklar = {}) {
  return new Response(JSON.stringify(veri), {
    status: durum,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      ...ekBasliklar
    }
  });
}

export function hata(durum, mesaj, ekBasliklar) {
  return cevap(durum, { ok: false, hata: mesaj }, ekBasliklar);
}

export function ipAdresi(istek) {
  const ileten = istek.headers.get('x-forwarded-for');
  if (ileten) return ileten.split(',')[0].trim();
  return istek.headers.get('x-real-ip') || 'bilinmiyor';
}

export function blobAyarli() {
  return Boolean(process.env.BLOB_READ_WRITE_TOKEN || process.env.BLOB_STORE_ID);
}

export function yeniId() {
  const rastgele = new Uint8Array(4);
  crypto.getRandomValues(rastgele);
  return Date.now().toString(36) + '-' + Buffer.from(rastgele).toString('hex');
}

// Pikselleri küçük bir biçime çevirir: p = renk listesi, d = her piksel için
// renk sırası (0 = boş), base64. g = sıra başına bayt (renk sayısı 255'i aşarsa 2).
export function sikistir(pikseller) {
  const palet = [];
  const sira = new Map();
  const degerler = pikseller.map((renk) => {
    if (!renk) return 0;
    const anahtar = renk.toUpperCase();
    if (!sira.has(anahtar)) {
      palet.push(anahtar);
      sira.set(anahtar, palet.length);
    }
    return sira.get(anahtar);
  });
  const genis = palet.length > 255;
  const tampon = Buffer.alloc(degerler.length * (genis ? 2 : 1));
  degerler.forEach((deger, i) => {
    if (genis) tampon.writeUInt16LE(deger, i * 2);
    else tampon[i] = deger;
  });
  return { p: palet, d: tampon.toString('base64'), g: genis ? 2 : 1 };
}

export function ac({ p, d, g }) {
  const tampon = Buffer.from(d, 'base64');
  const adet = BOYUT * BOYUT;
  const pikseller = new Array(adet).fill(null);
  for (let i = 0; i < adet; i++) {
    const deger = g === 2 ? tampon.readUInt16LE(i * 2) : tampon[i];
    pikseller[i] = deger ? p[deger - 1] || null : null;
  }
  return pikseller;
}

// ---- Blob ----

async function jsonOku(yol, { taze = false } = {}) {
  const sonuc = await get(yol, { access: 'private', useCache: !taze });
  if (!sonuc || sonuc.statusCode !== 200 || !sonuc.stream) return null;
  const metin = await new Response(sonuc.stream).text();
  return { veri: JSON.parse(metin), etag: sonuc.blob.etag };
}

export async function yayindakiler({ taze = false } = {}) {
  const kayit = await jsonOku(YAYINDA_YOLU, { taze });
  const liste = kayit && kayit.veri && Array.isArray(kayit.veri.cizimler) ? kayit.veri.cizimler : [];
  return { liste, etag: kayit ? kayit.etag : null };
}

// Dosyanın güncel sürüm etiketi (ETag), önbellekten değil doğrudan Blob API'sinden.
// get() ile okunan ETag CDN'den gelir ve W/"..." biçiminde olabilir; o biçimle
// koşullu yazma (ifMatch) hep "çakışma" diye reddedilir.
async function surumEtiketi(yol) {
  try {
    const bilgi = await head(yol);
    return bilgi && bilgi.etag ? bilgi.etag : null;
  } catch (err) {
    if (err instanceof BlobNotFoundError) return null;
    throw err;
  }
}

// Galeri listesini değiştirir. Çakışma olursa güncel listeyi yeniden okuyup tekrar
// dener (ETag ile koşullu yazma). Son denemede, dosya varsa koşulsuz yazar.
export async function yayindakileriGuncelle(degistir) {
  const DENEME = 4;
  for (let deneme = 1; deneme <= DENEME; deneme++) {
    const sonDeneme = deneme === DENEME;
    const etag = await surumEtiketi(YAYINDA_YOLU);
    const { liste } = etag ? await yayindakiler({ taze: true }) : { liste: [] };
    const yeni = degistir(liste.slice());
    let kosul;
    if (!etag) kosul = { allowOverwrite: false };
    else if (sonDeneme) kosul = { allowOverwrite: true };
    else kosul = { ifMatch: etag };
    try {
      await put(YAYINDA_YOLU, JSON.stringify({ v: 1, cizimler: yeni }), {
        access: 'private',
        contentType: 'application/json',
        addRandomSuffix: false,
        cacheControlMaxAge: 60,
        ...kosul
      });
      return yeni;
    } catch (err) {
      const cakisma = err instanceof BlobPreconditionFailedError ||
        (!etag && /exist/i.test(String(err && err.message)));
      if (!cakisma || sonDeneme) throw err;
      console.warn(`Galeri listesi yazılamadı (${deneme}. deneme), tekrar deneniyor.`);
    }
  }
  throw new Error('Galeri listesi güncellenemedi.');
}

export async function bekleyeneEkle(kayit) {
  await put(BEKLEYEN_ONEK + kayit.id + '.json', JSON.stringify(kayit), {
    access: 'private',
    contentType: 'application/json',
    addRandomSuffix: false
  });
}

export async function bekleyeniOku(id) {
  const kayit = await jsonOku(BEKLEYEN_ONEK + id + '.json', { taze: true });
  return kayit ? kayit.veri : null;
}

export async function bekleyeniSil(id) {
  await del(BEKLEYEN_ONEK + id + '.json');
}

export async function bekleyenleriListele() {
  const bloblar = [];
  let imlec;
  do {
    const sonuc = await list({ prefix: BEKLEYEN_ONEK, cursor: imlec, limit: 1000 });
    bloblar.push(...sonuc.blobs);
    imlec = sonuc.hasMore ? sonuc.cursor : undefined;
  } while (imlec);
  const kayitlar = await Promise.all(bloblar.map(async (blob) => {
    try {
      const kayit = await jsonOku(blob.pathname, { taze: true });
      return kayit ? kayit.veri : null;
    } catch (err) {
      console.error('Bekleyen çizim okunamadı:', blob.pathname, err);
      return null;
    }
  }));
  return kayitlar
    .filter((kayit) => kayit && ID_KALIBI.test(kayit.id))
    .sort((a, b) => String(b.tarih).localeCompare(String(a.tarih)));
}
