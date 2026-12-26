# DenDen: çalışma şekli ve yapılacaklar

## Çalışma şekli (CLAUDE.md dosyasına da yaz; dosya varsa sonuna ekle)

- Türkçe ve sade konuş. Raporlar en fazla 10 satır: ne değişti, ne denendi, ne denenmedi.
- Her işe başlamadan `git pull --rebase` yap; panel de GitHub'a kayıt atıyor.
- Aynı anda tek iş. Bitince yerelde nasıl bakacağımı söyle ve DUR. Kendiliğinden push etme.
- Komutlarım:
  - **"sırada ne var"**: listedeki ilk bitmemiş işi 3 satırda anlat.
  - **"başla"**: o işi yap.
  - **"kaydet"**: tek commit yap, push et, listede işi tamamlandı diye işaretle.
  - **"geri al"**: son kaydedilmemiş değişikliği geri al; önce neyin silineceğini söyle.
- `data/` içindeki kayıtlarımı (faaliyet, rota, yer, yazı) ben istemeden değiştirme ya da silme.
- `hava.js` içindeki ESIKLER değerlerini ben istemeden değiştirme.
- Deneme verisi siteye gitmesin, yalnızca yerelde kalsın.
- Telefonda (360 px) ve masaüstünde dene. Yeni kütüphane eklemeden önce sor.
- Hava ve su bilgisinde "güvenli" ya da "içilebilir" diye kesin söz yazma.
- CLAUDE.md ve YAPILACAKLAR.md sitede yayınlanmasın: `.vercelignore` dosyasına ekle.

## Yapılacaklar

- [x] Rotalara "Bu hafta sonu gidilir mi?" düğmesi

- [x] **1. Hava kartında iki küçük iş**
  - "Dikkatli ol" kartı şu an yeşile yakın görünüyor, "gidebilirsin" gibi okunuyor. Turuncu ya da amber yap. "Uygun görünüyor" yeşil, "Önerilmez" kırmızı olsun.
  - İki rotalı faaliyeti sahte veriyle yalnızca yerelde dene. Her rotanın kendi düğmesi ve kendi sonucu olsun.

- [x] **2. "Bu hafta sonu nereye gidilir?"**
  - Faaliyetler sayfasına bir düğme. Basınca bütün rotaları tek seferde karşılaştırsın, düğmeye basmadan istek gitmesin.
  - Sıra: Uygun görünüyor, Dikkatli ol, Önerilmez, Tahmin alınamadı. Aynı karardakileri yağış ve rüzgârı az olandan çoğa diz.
  - Her satırda rota adı, km, tırmanış, cumartesi ve pazar kararı, kararın sebebi, faaliyet sayfasına bağlantı.
  - Karar için `hava.js`'teki kodu kullan, kopyasını yazma.
  - Hiçbiri uygun değilse bunu açıkça yaz.

- [x] **3. Rota animasyonu**
  - Rota haritasına "Rotayı oynat" düğmesi. İşaret rotayı baştan sona yürüsün, geçtiği yol parlasın, yükseklik grafiğinde de aynı nokta ilerlesin.
  - Oynat, durdur, baştan başlat ve hız (1x, 2x, 4x). Telefon "hareketi azalt" ayarındaysa kendiliğinden oynamasın.

- [x] **3b. 3D rota animasyonu** (MapLibre; "Rotayı oynat"a basınca yüklenir, açılmazsa 2D çalışır)

- [x] **4. Çeşme ve su noktaları**
  - Kaynak OpenStreetMap. Rotalara yakın su noktalarını bir script ile bir kez çekip dosyaya kaydet; ziyaretçi her açtığında dış servise istek gitmesin.
  - Haritada açılıp kapanan ayrı bir katman olsun.
  - Not: "Su noktaları OpenStreetMap'ten alınmıştır. Çalıştığı ve suyun içilebilir olduğu garanti edilmez."

- [x] **5. Gerçek yürüyüş süresi** (önce planı göster, onayımı bekle)
  - Panelde faaliyete "gerçekte kaç saat sürdü" alanı ekle, faaliyet sayfasında göster.

- [x] **5b. Büyük haritada animasyon** (faaliyetler.html)
  - Rota penceresinde "Rotayı oynat"; faaliyet sayfasındaki animasyon kodu kullanılır.
  - "2026'yı oynat": gezileri tarih sırasıyla gezer; kart, sayaç, özet. Durdur, önceki, sonraki, kapat, tam ekranda düğmeleri gizle.
  - Yeri kayıtlı olmayan faaliyet atlanır, konum uydurulmaz.

- [ ] **6. Telefona kurulabilir site** (önce planı göster, onayımı bekle)
  - Ana ekrana eklenebilsin. Daha önce açılan rota, grafik ve GPX internetsiz de açılsın.
  - Harita görüntülerini toplu indirme; önce harita sağlayıcısının kurallarına bak ve bana söyle.

- [ ] **7. Uydu görüntüsünün izni**
  - Haritalardaki uydu görüntüsü Esri World Imagery; anahtarsız kullanımın serbest olduğu doğrulanamadı.
  - Esri'nin kurallarına bak: ücretsiz hesap ve anahtar gerekiyor mu? Gerekirse başka uydu kaynaklarını karşılaştır, bana sor.

## Şimdilik yapma

- Güvenli dönüş sistemi (sunucu ister, hata kaldırmaz)
- Üyelik, yorum ve sosyal medya özellikleri
- Android uygulaması
