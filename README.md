# DenDen

🔗 **Canlı site:** [denden.vercel.app](https://denden.vercel.app/)

Kişisel portfolyo ve dağcılık/doğa keşfi günlüğü sitesi.

## Hikayesi

Bir dağcılık kulübü için web sitesi yapmak istiyordum, ama onlara hazırlamadan önce kendimi denemek istedim. Bu fikirle yola çıkıp önce kendime bir site yaptım. İleride aynı altyapıyla kulüp için de bir site hazırlamayı planlıyorum.

Sunucuyla uğraşmamak için sadece HTML, CSS ve JavaScript ile (statik/sunucusuz mimari) yazdım. Bu yaklaşım yeterli geldiği için kulüp sitesini de aynı şekilde kodlayacağım. İçerik (yazı ve fotoğraf) eklemeyi kolaylaştırmak için ileride kendime özel küçük scriptler de yazmayı planlıyorum.

## Bölümler

- **Faaliyetler** — Geçmiş rotalarım ve yaklaşan faaliyetlerim, ayrıca rotalarımı ve kaydettiğim yerleri gösteren interaktif harita
- **Blog** — Faaliyet anıları ve yazılarım
- **Duyuru** — Güncel duyurular
- **Çalışmalarım** — Yazılım projelerim
- **Oyun** — Basit bir tarayıcı oyunu
- **Çiz** — Ziyaretçilerin 32x32 piksel çizim yapıp gönderebildiği sayfa; onayladığım çizimler sayfanın altındaki galeride görünür
- **Bağış** — Destek olmak isteyenler için (yakında)

## Teknoloji

- HTML, CSS (Tailwind CDN), Vanilla JavaScript
- Veri yönetimi için JSON dosyaları
- Sunucusuz mimari — statik site olarak Vercel üzerinde barındırılıyor
- Çiz sayfası için Vercel Functions (`api/`), çizimleri saklamak için Vercel Blob, isteğe bağlı e-posta bildirimi için [Resend](https://resend.com)
- Yönetim paneli (`admin.html`): içerik telefondan eklenir, değişiklikler GitHub API ile depoya commit olarak yazılır

## Çiz sayfası ayarı

Vercel projesinde:

1. **Storage → Create → Blob** ile erişimi **Private** olan bir depo oluşturup projeye bağla. `BLOB_READ_WRITE_TOKEN` kendiliğinden eklenir.
2. **Settings → Environment Variables**'a `YONETIM_SIFRESI` ekle (en az 8 karakter). Çizimleri `admin.html` → **Çizimler** sekmesinde bu şifreyle onaylarsın.
3. İsteğe bağlı: yeni çizimler e-postayla da gelsin istersen `RESEND_API_KEY` ekle (Resend hesabı denden131345@gmail.com ile açılmalı; `CIZIM_ALICI` ile adres değiştirilebilir).

Değişken ekledikten sonra siteyi yeniden yayınla (Redeploy).

Akış: ziyaretçi çizip gönderir → çizim onay bekleyenlere düşer → Çizimler sekmesinden **Yayınla** → Çiz sayfasındaki galeride görünür. Notlar galeride görünmez, yalnızca yönetim sekmesinde (ve e-postada) okunur.

Editör dosyaları `editor/` klasöründe; oyundaki piksel editöründen uyarlandı.

## Yönetim paneli

`admin.html` (şifre: `YONETIM_SIFRESI`) ile Faaliyet, Blog, Duyuru ve Çalışmalarım kayıtları eklenir, düzenlenir, silinir; ziyaretçi çizimleri onaylanır. Fotoğraflar telefonda küçültülüp (uzun kenar 2000 px) yüklenir.

Her kayıt `data/*.json` dosyasına ve `images/...` klasörüne **tek commit** olarak yazılır; Vercel bu commit'i görüp siteyi 1-2 dakikada günceller. Kod: `admin/` (panel) ve `api/icerik.js` (sunucu).

Kurulum (bir kere):

1. GitHub → [yeni fine-grained token](https://github.com/settings/personal-access-tokens/new): **Repository access → Only select repositories → denden-site**, **Permissions → Contents → Read and write**.
2. Vercel → **Settings → Environment Variables**'a `GITHUB_TOKEN` olarak ekle, sonra **Redeploy**.

Not: Panelden kayıt yaptıktan sonra bilgisayarda çalışmaya başlamadan önce `git pull` yap; yoksa `git push` reddedilir.

## İletişim

Sorularınız veya birlikte doğa keşfine çıkmak isterseniz, sitedeki İletişim sayfasından bana ulaşabilirsiniz.