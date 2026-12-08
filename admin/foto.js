// Seçilen fotoğrafı yüklemeden önce küçültür (uzun kenar en fazla 2000 piksel).
// Telefon fotoğrafları 4-8 MB olabilir; küçültülünce 300-900 KB civarına iner.
const EN_UZUN = 2000;
const MAX_BAYT = 2.5 * 1024 * 1024;

function resimAc(dosya) {
  return new Promise((coz, reddet) => {
    const url = URL.createObjectURL(dosya);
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

function blobAl(canvas, tur, kalite) {
  return new Promise((coz, reddet) => {
    canvas.toBlob((blob) => (blob ? coz(blob) : reddet(new Error('Fotoğraf hazırlanamadı.'))), tur, kalite);
  });
}

// { blob, uzanti: 'jpeg' | 'png', genislik, yukseklik }
export async function fotoHazirla(dosya) {
  if (!dosya || !/^image\//.test(dosya.type || 'image/')) throw new Error('Bu dosya bir fotoğraf değil.');
  const kaynak = await kaynakAc(dosya);
  const oran = Math.min(1, EN_UZUN / Math.max(kaynak.width, kaynak.height));
  const genislik = Math.max(1, Math.round(kaynak.width * oran));
  const yukseklik = Math.max(1, Math.round(kaynak.height * oran));
  const canvas = document.createElement('canvas');
  canvas.width = genislik;
  canvas.height = yukseklik;
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  // PNG (ekran görüntüsü, saydam görsel) PNG kalır; çok büyükse JPEG'e çevrilir.
  if (dosya.type === 'image/png') {
    ctx.drawImage(kaynak, 0, 0, genislik, yukseklik);
    const png = await blobAl(canvas, 'image/png');
    if (png.size <= MAX_BAYT) {
      if (typeof kaynak.close === 'function') kaynak.close();
      return { blob: png, uzanti: 'png', genislik, yukseklik };
    }
  }
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, genislik, yukseklik);
  ctx.drawImage(kaynak, 0, 0, genislik, yukseklik);
  if (typeof kaynak.close === 'function') kaynak.close();
  let kalite = 0.82;
  let blob = await blobAl(canvas, 'image/jpeg', kalite);
  while (blob.size > MAX_BAYT && kalite > 0.45) {
    kalite -= 0.12;
    blob = await blobAl(canvas, 'image/jpeg', kalite);
  }
  if (blob.size > MAX_BAYT) throw new Error('Fotoğraf küçültüldükten sonra bile çok büyük.');
  return { blob, uzanti: 'jpeg', genislik, yukseklik };
}

export function base64Yap(blob) {
  return new Promise((coz, reddet) => {
    const okuyucu = new FileReader();
    okuyucu.onload = () => coz(String(okuyucu.result).replace(/^data:[^,]*,/, ''));
    okuyucu.onerror = () => reddet(new Error('Fotoğraf okunamadı.'));
    okuyucu.readAsDataURL(blob);
  });
}
