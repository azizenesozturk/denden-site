# DenDen sitesi: çalışma kuralları

- İşe başlamadan önce `git pull --rebase` yap. Yönetim paneli (admin.html → api/icerik.js) de içerik kaydederken
  doğrudan GitHub'a commit atar; yerel kopya geride kalmış olabilir.
- Stil Tailwind v3 ile derlenir; CDN yok. HTML ya da JS'te Tailwind sınıfı ekleyip değiştirince
  `npm run build:css` çalıştır ve `css/site.css`'i de commit'e kat. Ayar: `tailwind.config.js` (renkler burada).
  Sınıfları dize parçalarından birleştirme (`'text-' + renk`); gerekirse `safelist`'e ekle.
  Kontrol: `node scripts/tailwind-kontrol.mjs` (derlenmiş CSS'te karşılığı olmayan sınıf kalmasın).
- package.json'a `build` betiği ekleme; Vercel'in yayın ayarı değişir.
- Fotoğraflar: panel yüklerken küçültür (admin/foto.js). Toplu küçültme: `node scripts/fotograflari-kucult.mjs`.

## Çalışma şekli

- Türkçe ve sade konuş. Raporlar en fazla 10 satır: ne değişti, ne denendi, ne denenmedi.
- Her işe başlamadan `git pull --rebase` yap; panel de GitHub'a kayıt atıyor.
- Aynı anda tek iş. Bitince yerelde nasıl bakacağımı söyle ve DUR. Kendiliğinden push etme.
- Komutlarım:
  - **"sırada ne var"**: listedeki ilk bitmemiş işi 3 satırda anlat.
  - **"başla"**: o işi yap.
  - **"kaydet"**: tek commit yap, push et, listede işi tamamlandı diye işaretle.
  - **"geri al"**: son kaydedilmemiş değişikliği geri al; önce neyin silineceğini söyle.
  - **"su noktalarını yenile"**: `node scripts/su-noktalari.mjs` çalıştır, ne değiştiğini söyle. Yeni rota eklenince gerekir; kendiliğinden olmaz.
- `data/` içindeki kayıtlarımı (faaliyet, rota, yer, yazı) ben istemeden değiştirme ya da silme.
- `hava.js` içindeki ESIKLER değerlerini ben istemeden değiştirme.
- Deneme verisi siteye gitmesin, yalnızca yerelde kalsın.
- Telefonda (360 px) ve masaüstünde dene. Yeni kütüphane eklemeden önce sor.
- Hava ve su bilgisinde "güvenli" ya da "içilebilir" diye kesin söz yazma.
- CLAUDE.md ve YAPILACAKLAR.md sitede yayınlanmasın: `.vercelignore` dosyasına ekle.
- İş listesi: `YAPILACAKLAR.md`.
