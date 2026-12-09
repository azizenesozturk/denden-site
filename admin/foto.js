// Seçilen fotoğrafı yüklemeden önce küçültür: uzun kenar en fazla 1600 piksel, JPEG kalite 0,8.
// PNG yalnızca resimde saydamlık varsa kalır. Telefonun döndürme bilgisi uygulanır; EXIF yazılmaz (canvas).
// Kapaklar için ayrıca iki kopya üretilir (scripts/fotograflari-kucult.mjs ile aynı kurallar):
//   <ad>-kucuk.webp   640 px genişlik, kalite 0,75 (kartlar ve listeler)
//   <ad>-paylasim.jpg 1200×630 kırpılmış, kalite 0,78, en fazla 250 KB (paylaşım önizlemesi)
const EN_UZUN = 1600;
const JPEG_KALITE = 0.8;
const MAX_BAYT = 2.5 * 1024 * 1024;
const KUCUK = { genislik: 640, kalite: 0.75 };
const PAYLASIM = { genislik: 1200, yukseklik: 630, kalite: 0.78, enCok: 250 * 1024 };

export const kucukYolu = (yol) => String(yol).replace(/\.[a-z0-9]+$/i, '-kucuk.webp');
export const paylasimYolu = (yol) => String(yol).replace(/\.[a-z0-9]+$/i, '-paylasim.jpg');
export const kapakKopyaYollari = (yol) => (yol ? [kucukYolu(yol), paylasimYolu(yol)] : []);

function resimAc(kaynakBlob) {
  return new Promise((coz, reddet) => {
    const url = URL.createObjectURL(kaynakBlob);
    const resim = new Image();
    resim.onload = () => {
      URL.revokeObjectURL(url);
      coz(resim);
    };
    resim.onerror = () => {
      URL.revokeObjectURL(url);
      reddet(new Error('Bu fotoğraf açılamadı. JPEG ya da PNG olarak seçmeyi dene.'));
    };
    resim.src = url;
  });
}

async function kaynakAc(dosya) {
  if (typeof createImageBitmap === 'function') {
    try {
      return await createImageBitmap(dosya, { imageOrientation: 'from-image' });
    } catch (err) {
      // Bazı tarayıcılar seçeneği tanımaz; <img> ile denenir.
    }
  }
  return resimAc(dosya);
}

const kapat = (kaynak) => { if (kaynak && typeof kaynak.close === 'function') kaynak.close(); };

function blobAl(canvas, tur, kalite) {
  return new Promise((coz, reddet) => {
    canvas.toBlob((blob) => (blob ? coz(blob) : reddet(new Error('Fotoğraf hazırlanamadı.'))), tur, kalite);
  });
}

function tuval(genislik, yukseklik) {
  const canvas = document.createElement('canvas');
  canvas.width = genislik;
  canvas.height = yukseklik;
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  return { canvas, ctx };
}

// Resimde gerçekten saydam (alfa < 255) piksel var mı? JPEG'ler ve dosya türü saydamlık taşımayanlar için hiç bakılmaz.
function saydamMi(ctx, genislik, yukseklik) {
  try {
    const veri = ctx.getImageData(0, 0, genislik, yukseklik).data;
    for (let i = 3; i < veri.length; i += 4) if (veri[i] < 255) return true;
  } catch (err) {
    return false;
  }
  return false;
}

async function jpegYap(canvas, baslangic, enCok) {
  let kalite = baslangic;
  let blob = await blobAl(canvas, 'image/jpeg', kalite);
  while (blob.size > enCok && kalite > 0.45) {
    kalite -= 0.06;
    blob = await blobAl(canvas, 'image/jpeg', kalite);
  }
  return blob;
}

// { blob, uzanti: 'jpeg' | 'png', genislik, yukseklik }
export async function fotoHazirla(dosya) {
  if (!dosya || !/^image\//.test(dosya.type || 'image/')) throw new Error('Bu dosya bir fotoğraf değil.');
  const kaynak = await kaynakAc(dosya);
  const oran = Math.min(1, EN_UZUN / Math.max(kaynak.width, kaynak.height));
  const genislik = Math.max(1, Math.round(kaynak.width * oran));
  const yukseklik = Math.max(1, Math.round(kaynak.height * oran));
  const { canvas, ctx } = tuval(genislik, yukseklik);

  // PNG yalnızca saydamlık varsa (logo, kesilmiş görsel); diğer her şey JPEG.
  if (/^image\/(?:png|webp|gif)$/.test(dosya.type || '')) {
    ctx.drawImage(kaynak, 0, 0, genislik, yukseklik);
    if (saydamMi(ctx, genislik, yukseklik)) {
      const png = await blobAl(canvas, 'image/png');
      if (png.size <= MAX_BAYT) {
        kapat(kaynak);
        return { blob: png, uzanti: 'png', genislik, yukseklik };
      }
    }
    ctx.clearRect(0, 0, genislik, yukseklik);
  }
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, genislik, yukseklik);
  ctx.drawImage(kaynak, 0, 0, genislik, yukseklik);
  kapat(kaynak);
  const blob = await jpegYap(canvas, JPEG_KALITE, MAX_BAYT);
  if (blob.size > MAX_BAYT) throw new Error('Fotoğraf küçültüldükten sonra bile çok büyük.');
  return { blob, uzanti: 'jpeg', genislik, yukseklik };
}

// Hazırlanmış kapaktan iki kopya: { kucuk: Blob | null, paylasim: Blob }.
// Tarayıcı WebP üretemiyorsa (eski Safari PNG'ye düşer) küçük kopya null olur; site o zaman kapağın kendisini gösterir.
export async function kapakKopyalariHazirla(kapakBlob) {
  const kaynak = await kaynakAc(kapakBlob);
  try {
    const kg = Math.min(KUCUK.genislik, kaynak.width);
    const kh = Math.max(1, Math.round(kaynak.height * kg / kaynak.width));
    const k = tuval(kg, kh);
    k.ctx.drawImage(kaynak, 0, 0, kg, kh);
    let kucuk = await blobAl(k.canvas, 'image/webp', KUCUK.kalite);
    if (kucuk.type !== 'image/webp') kucuk = null;

    // 1200×630 ortadan kırpılmış (object-fit: cover gibi)
    const { genislik: pg, yukseklik: ph } = PAYLASIM;
    const olcek = Math.max(pg / kaynak.width, ph / kaynak.height);
    const sw = pg / olcek;
    const sh = ph / olcek;
    const p = tuval(pg, ph);
    p.ctx.fillStyle = '#ffffff';
    p.ctx.fillRect(0, 0, pg, ph);
    p.ctx.drawImage(kaynak, (kaynak.width - sw) / 2, (kaynak.height - sh) / 2, sw, sh, 0, 0, pg, ph);
    const paylasim = await jpegYap(p.canvas, PAYLASIM.kalite, PAYLASIM.enCok);
    return { kucuk, paylasim };
  } finally {
    kapat(kaynak);
  }
}

export function base64Yap(blob) {
  return new Promise((coz, reddet) => {
    const okuyucu = new FileReader();
    okuyucu.onload = () => coz(String(okuyucu.result).replace(/^data:[^,]*,/, ''));
    okuyucu.onerror = () => reddet(new Error('Fotoğraf okunamadı.'));
    okuyucu.readAsDataURL(blob);
  });
}
