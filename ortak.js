// Sitenin ortak yardımcıları

// "2026-10-31" → "31 Ekim 2026" (yerel tarih, saat dilimi kaymaz)
window.tarihYaz = function (iso) {
  if (typeof iso !== 'string') return iso;
  const parca = iso.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!parca) return iso;
  const yil = Number(parca[1]);
  const ay = Number(parca[2]);
  const gun = Number(parca[3]);
  const tarih = new Date(yil, ay - 1, gun);
  if (isNaN(tarih) || tarih.getFullYear() !== yil || tarih.getMonth() !== ay - 1 || tarih.getDate() !== gun) return iso;
  return tarih.toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', year: 'numeric' });
};
