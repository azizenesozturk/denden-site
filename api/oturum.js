// Panel "Beni hatırla" (Vercel Function): admin.html kullanır.
//   POST  (Authorization: Bearer <yönetim şifresi>)  → { ok, anahtar, bitis }
// Anahtar 30 gün geçerli ve imzalıdır (api/_yetki.js); panel şifre yerine bunu saklar ve gönderir.
// Yeni anahtar yalnızca şifreyle alınır: bir anahtar kendini uzatamaz.
import { cevap, hata } from './_ortak.js';
import { anahtarUret, yetkiHatasi } from './_yetki.js';

export async function oturum(istek) {
  if (istek.method !== 'POST') return hata(405, 'Desteklenmeyen istek.', { Allow: 'POST' });
  const yetkiYok = yetkiHatasi(istek, { yalnizSifre: true });
  if (yetkiYok) return yetkiYok;
  const { anahtar, bitis } = anahtarUret();
  return cevap(200, { ok: true, anahtar, bitis });
}

export default {
  fetch: oturum
};
