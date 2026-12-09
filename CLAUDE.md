# DenDen sitesi: çalışma kuralları

- İşe başlamadan önce `git pull --rebase` yap. Yönetim paneli (admin.html → api/icerik.js) de içerik kaydederken
  doğrudan GitHub'a commit atar; yerel kopya geride kalmış olabilir.
- Stil Tailwind v3 ile derlenir; CDN yok. HTML ya da JS'te Tailwind sınıfı ekleyip değiştirince
  `npm run build:css` çalıştır ve `css/site.css`'i de commit'e kat. Ayar: `tailwind.config.js` (renkler burada).
  Sınıfları dize parçalarından birleştirme (`'text-' + renk`); gerekirse `safelist`'e ekle.
  Kontrol: `node scripts/tailwind-kontrol.mjs` (derlenmiş CSS'te karşılığı olmayan sınıf kalmasın).
- package.json'a `build` betiği ekleme; Vercel'in yayın ayarı değişir.
- Fotoğraflar: panel yüklerken küçültür (admin/foto.js). Toplu küçültme: `node scripts/fotograflari-kucult.mjs`.
