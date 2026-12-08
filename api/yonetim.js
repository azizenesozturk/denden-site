// Çizim yönetimi (Vercel Function): admin.html'deki "Çizimler" sekmesi kullanır.
//   GET                         bekleyenler + galeridekiler
//   POST { islem, id }          islem: 'yayinla' | 'sil' | 'kaldir'
// Her istekte "Authorization: Bearer <şifre>" gerekir.
//
// Vercel > Settings > Environment Variables:
//   YONETIM_SIFRESI  en az 8 karakterlik, kendi belirlediğin şifre
import {
  cevap, hata, blobAyarli, ID_KALIBI, GALERI_MAX,
  yayindakiler, yayindakileriGuncelle, bekleyenleriListele, bekleyeniOku, bekleyeniSil
} from './_ortak.js';
import { sifreAyarli, sifreAyarsizHatasi, yetkiHatasi } from './_yetki.js';

async function yonetim(istek) {
  if (istek.method !== 'GET' && istek.method !== 'POST') {
    return hata(405, 'Desteklenmeyen istek.', { Allow: 'GET, POST' });
  }
  if (!sifreAyarli()) return sifreAyarsizHatasi();
  if (!blobAyarli()) {
    return hata(500, "Çizim deposu bağlı değil. Vercel'de Storage > Blob oluşturup projeye bağla.");
  }
  const yetkiYok = yetkiHatasi(istek);
  if (yetkiYok) return yetkiYok;

  try {
    if (istek.method === 'GET') {
      const [bekleyenler, yayinda] = await Promise.all([
        bekleyenleriListele(),
        yayindakiler({ taze: true })
      ]);
      return cevap(200, { ok: true, bekleyenler, yayinda: yayinda.liste });
    }

    const govde = await istek.json().catch(() => null);
    const islem = govde && govde.islem;
    const id = govde && govde.id;
    if (typeof id !== 'string' || !ID_KALIBI.test(id)) return hata(400, 'Geçersiz çizim.');

    if (islem === 'yayinla') {
      const kayit = await bekleyeniOku(id);
      if (!kayit) return hata(404, 'Çizim bulunamadı; zaten işlenmiş olabilir.');
      // Not galeriye taşınmaz, yalnızca sende kalır.
      const yayinKaydi = { id: kayit.id, ad: kayit.ad, tarih: kayit.tarih, p: kayit.p, d: kayit.d, g: kayit.g };
      await yayindakileriGuncelle((liste) =>
        [yayinKaydi, ...liste.filter((cizim) => cizim.id !== id)].slice(0, GALERI_MAX));
      await bekleyeniSil(id);
      return cevap(200, { ok: true, cizim: yayinKaydi });
    }
    if (islem === 'sil') {
      await bekleyeniSil(id);
      return cevap(200, { ok: true });
    }
    if (islem === 'kaldir') {
      await yayindakileriGuncelle((liste) => liste.filter((cizim) => cizim.id !== id));
      return cevap(200, { ok: true });
    }
    return hata(400, 'Bilinmeyen işlem.');
  } catch (err) {
    console.error('Yönetim işlemi başarısız:', err);
    const ayrinti = String((err && err.message) || err || '').slice(0, 160);
    return hata(502, 'İşlem yapılamadı' + (ayrinti ? ` (${ayrinti})` : '') + '. Biraz sonra tekrar dene.');
  }
}

export default {
  fetch: yonetim
};
