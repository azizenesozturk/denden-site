// Galeri ve yönetim sayfasının ortak kullandığı yardımcılar.
// Sunucu çizimleri küçük bir biçimde saklar: p = renk listesi, d = her piksel için
// renk sırası (base64, 0 = boş), g = sıra başına bayt (1 ya da 2).
export const BOYUT = 32;
const RENK = /^#[0-9A-Fa-f]{6}$/;

export function pikselleriAc(cizim) {
  const adet = BOYUT * BOYUT;
  const pikseller = new Array(adet).fill(null);
  if (!cizim || !Array.isArray(cizim.p) || typeof cizim.d !== 'string') return pikseller;
  let ikili;
  try {
    ikili = atob(cizim.d);
  } catch (error) {
    return pikseller;
  }
  const genis = cizim.g === 2;
  for (let i = 0; i < adet; i++) {
    const deger = genis
      ? ikili.charCodeAt(i * 2) | (ikili.charCodeAt(i * 2 + 1) << 8)
      : ikili.charCodeAt(i);
    const renk = deger ? cizim.p[deger - 1] : null;
    pikseller[i] = renk && RENK.test(renk) ? renk : null;
  }
  return pikseller;
}

// 32x32 bir canvas'a çizer; büyütme CSS ile yapılır (image-rendering: pixelated).
export function cizimCanvas(cizim, sinif) {
  const canvas = document.createElement('canvas');
  canvas.width = BOYUT;
  canvas.height = BOYUT;
  if (sinif) canvas.className = sinif;
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', (cizim && cizim.ad ? cizim.ad + ' adlı kişinin çizimi' : 'Çizim'));
  const ctx = canvas.getContext('2d');
  pikselleriAc(cizim).forEach((renk, i) => {
    if (!renk) return;
    ctx.fillStyle = renk;
    ctx.fillRect(i % BOYUT, Math.floor(i / BOYUT), 1, 1);
  });
  return canvas;
}

export function tarihYaz(iso) {
  const tarih = new Date(iso);
  if (Number.isNaN(tarih.getTime())) return '';
  return tarih.toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', year: 'numeric' });
}
