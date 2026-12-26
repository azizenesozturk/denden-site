// admin.html "İstatistik" sekmesi: Vercel Web Analytics özetini /api/istatistik'ten alıp gösterir.
// Giriş ve çıkış admin/panel.js'te; şifre o oturumda saklanır. Bütün metinler textContent ile yazılır.

(() => {
  'use strict';

  const API = '/api/istatistik';
  const ANAHTAR = 'dendenYonetimSifresi';
  const kok = document.getElementById('bolum-istatistik');
  if (!kok) return;

  const SAYFA_ADLARI = {
    '/': 'Ana Sayfa',
    '/faaliyetler': 'Faaliyetler',
    '/faaliyet-detay': 'Faaliyet detayları',
    '/blog': 'Blog',
    '/blog-detay': 'Blog yazıları',
    '/calismalarim': 'Çalışmalarım',
    '/ciz': 'Çiz',
    '/duyuru': 'Duyurular',
    '/hakkimda': 'Hakkımda',
    '/iletisim': 'İletişim',
    '/oyun': 'Oyun',
    '/defter': 'Defter'
  };
  const KAYNAKLAR = [
    ['instagram', 'Instagram'],
    ['facebook', 'Facebook'],
    ['whatsapp', 'WhatsApp'],
    ['google', 'Google'],
    ['youtube', 'YouTube'],
    ['github', 'GitHub']
  ];
  const CIHAZLAR = { mobile: 'Telefon', desktop: 'Bilgisayar', tablet: 'Tablet' };

  // Bilgisayardaki deneme sunucusunda bu servis yoktur (404): hata yerine sakin bir bilgi gösterilir. Canlıyı etkilemez.
  const yereldeYok = (durum) => durum === 404 && ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);

  let sonSifre = '';
  let yuklendi = false;
  let yukleniyor = false;
  let nesil = 0; // çıkışta artar; eski isteğin sonucu ekrana basılmaz

  // ---------------------------------------------------------------- yardımcılar

  function el(etiket, sinif, metin) {
    const e = document.createElement(etiket);
    if (sinif) e.className = sinif;
    if (metin !== undefined) e.textContent = metin;
    return e;
  }

  function sifre() {
    try {
      return sessionStorage.getItem(ANAHTAR) || sonSifre;
    } catch (error) {
      return sonSifre;
    }
  }

  const sayiYaz = (n) => Number(n || 0).toLocaleString('tr-TR');

  function gunYaz(tarih, ayrintili) {
    const [y, a, g] = String(tarih).split('-').map(Number);
    const d = new Date(Date.UTC(y, a - 1, g));
    if (Number.isNaN(d.getTime())) return String(tarih);
    return d.toLocaleDateString('tr-TR', ayrintili
      ? { day: 'numeric', month: 'long', year: 'numeric', weekday: 'long', timeZone: 'UTC' }
      : { day: 'numeric', month: 'short', timeZone: 'UTC' });
  }

  function sayfaAdi(yol) {
    const ham = String(yol || '');
    let anahtar = ham.split(/[?#]/)[0].replace(/\.html$/, '').replace(/\/+$/, '') || '/';
    if (anahtar === '/index') anahtar = '/';
    return SAYFA_ADLARI[anahtar] || ham || '/';
  }

  function kaynakAdi(alan) {
    const ham = String(alan || '').trim();
    if (!ham) return 'Doğrudan';
    const kucuk = ham.toLowerCase();
    const bulunan = KAYNAKLAR.find(([parca]) => kucuk.includes(parca));
    return bulunan ? bulunan[1] : ham;
  }

  const cihazAdi = (tur) => CIHAZLAR[String(tur || '').toLowerCase()] || String(tur || 'Bilinmiyor');

  let ulkeAdlari = null;
  try {
    ulkeAdlari = new Intl.DisplayNames(['tr'], { type: 'region' });
  } catch (error) {
    ulkeAdlari = null;
  }
  function ulkeAdi(kod) {
    const ham = String(kod || '').trim();
    if (!ham) return 'Bilinmiyor';
    if (ulkeAdlari && /^[A-Za-z]{2}$/.test(ham)) {
      try {
        return ulkeAdlari.of(ham.toUpperCase()) || ham;
      } catch (error) {
        return ham;
      }
    }
    return ham;
  }

  // Aynı ada düşen satırları birleştirir (ör. l.instagram.com + instagram.com → Instagram).
  function adlandir(liste, adVer) {
    const harita = new Map();
    for (const satir of Array.isArray(liste) ? liste : []) {
      const ad = adVer(satir.ad);
      const onceki = harita.get(ad) || { ad, ziyaretci: 0, goruntuleme: 0 };
      onceki.ziyaretci += Number(satir.ziyaretci) || 0;
      onceki.goruntuleme += Number(satir.goruntuleme) || 0;
      harita.set(ad, onceki);
    }
    return [...harita.values()].sort((a, b) => b.ziyaretci - a.ziyaretci || b.goruntuleme - a.goruntuleme);
  }

  // ---------------------------------------------------------------- iskelet

  const ust = el('div', 'flex items-center justify-between gap-3 flex-wrap mb-4');
  const durumYazi = el('p', 'text-text text-sm');
  const yenileBtn = el('button', 'bg-card text-text px-4 py-2 rounded-lg font-semibold', 'Yenile');
  yenileBtn.type = 'button';
  ust.append(durumYazi, yenileBtn);

  const mesajYazi = el('p', 'text-danger-yazi text-sm font-semibold mb-4 hidden');
  mesajYazi.setAttribute('role', 'alert');

  const icerik = el('div', 'space-y-6');
  const not = el('p', 'text-text/70 text-xs mt-6',
    "Veriler Vercel Web Analytics'ten, son 30 gün. Senin kendi girişlerin de sayılır.");

  // Oyun skorları (api/skor.js): ilk 100, uygunsuz adlar için Sil. İstatistikten bağımsız yüklenir.
  const skorKutu = el('div', 'bg-card rounded-xl p-4 sm:p-5 mt-6');
  const skorBaslik = el('div', 'flex items-center justify-between gap-3 mb-3');
  skorBaslik.append(el('h2', 'text-heading text-lg font-bold', 'Oyun skorları'));
  const skorDurum = el('p', 'text-text text-xs');
  skorBaslik.append(skorDurum);
  const skorMesaj = el('p', 'text-danger-yazi text-sm font-semibold mb-3 hidden');
  skorMesaj.setAttribute('role', 'alert');
  const skorListe = el('ol', 'divide-y divide-bg/60 text-sm');
  skorKutu.append(skorBaslik, skorMesaj, skorListe);

  kok.append(ust, mesajYazi, icerik, not, skorKutu);

  function skorMesaji(metin) {
    skorMesaj.textContent = metin || '';
    skorMesaj.classList.toggle('hidden', !metin);
  }

  function skorlariCiz(liste) {
    skorDurum.textContent = sayiYaz(liste.length) + ' kayıt';
    if (!liste.length) {
      skorListe.replaceChildren(el('li', 'text-text py-2', 'Henüz skor yok.'));
      return;
    }
    skorListe.replaceChildren(...liste.map((k) => {
      const satir = el('li', 'flex items-center gap-3 py-1.5');
      const sil = el('button', 'shrink-0 text-danger-yazi hover:underline text-xs font-semibold px-2 py-1 rounded', 'Sil');
      sil.type = 'button';
      sil.setAttribute('aria-label', k.ad + ' adlı skoru sil');
      sil.addEventListener('click', () => skorSil(k.ad, sil));
      satir.append(
        el('span', 'w-8 shrink-0 text-right text-text/70', String(k.sira)),
        el('span', 'flex-1 min-w-0 truncate text-krem', k.ad),
        el('span', 'shrink-0 text-text tabular-nums', sayiYaz(k.skor) + ' m'),
        sil
      );
      return satir;
    }));
  }

  async function skorIstegi(secenekler) {
    const yanit = await fetch('/api/skor' + (secenekler.method ? '' : '?tum=1'), {
      ...secenekler,
      headers: { ...(secenekler.headers || {}), Authorization: 'Bearer ' + sifre() }
    });
    const sonuc = await yanit.json().catch(() => null);
    if (yanit.status === 401) {
      document.dispatchEvent(new CustomEvent('yonetim:oturum-dustu'));
      throw new Error('');
    }
    if (yereldeYok(yanit.status)) return { yerel: true };
    if (!yanit.ok || !sonuc || !sonuc.ok) throw new Error((sonuc && sonuc.hata) || 'Skorlar alınamadı (' + yanit.status + ').');
    return sonuc;
  }

  async function skorlariYukle() {
    const buNesil = nesil;
    skorDurum.textContent = 'Yükleniyor…';
    skorMesaji('');
    try {
      const sonuc = await skorIstegi({});
      if (buNesil !== nesil) return;
      if (sonuc.yerel) {
        skorDurum.textContent = '';
        skorListe.replaceChildren(el('li', 'text-text py-2', 'Skorlar yalnızca canlı sitede görünür.'));
        return;
      }
      skorlariCiz(Array.isArray(sonuc.liste) ? sonuc.liste : []);
    } catch (error) {
      if (buNesil !== nesil) return;
      skorDurum.textContent = '';
      skorMesaji(error.message);
    }
  }

  async function skorSil(ad, dugme) {
    if (!window.confirm('"' + ad + '" skor tablosundan silinsin mi?')) return;
    const buNesil = nesil;
    dugme.disabled = true;
    skorMesaji('');
    try {
      const sonuc = await skorIstegi({
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ad })
      });
      if (buNesil !== nesil) return;
      skorlariCiz(Array.isArray(sonuc.liste) ? sonuc.liste : []);
    } catch (error) {
      if (buNesil !== nesil) return;
      dugme.disabled = false;
      skorMesaji(error.message);
    }
  }

  function mesaj(metin) {
    mesajYazi.textContent = metin || '';
    mesajYazi.classList.toggle('hidden', !metin);
  }

  // ---------------------------------------------------------------- bölümler

  function ozetKarti(baslik, deger, birim) {
    const kart = el('div', 'bg-card rounded-xl p-3 sm:p-5 min-w-0');
    kart.append(
      el('p', 'text-heading text-xs sm:text-sm font-semibold mb-1', baslik),
      el('p', 'text-krem text-2xl sm:text-4xl font-bold leading-tight', sayiYaz(deger.ziyaretci)),
      el('p', 'text-text text-[11px] sm:text-xs', birim),
      el('p', 'text-text text-[11px] sm:text-xs mt-1', sayiYaz(deger.goruntuleme) + ' sayfa görüntüleme')
    );
    return kart;
  }

  function grafik(gunluk) {
    const kart = el('div', 'bg-card rounded-xl p-4 sm:p-5');
    kart.append(el('h2', 'text-heading text-lg font-bold mb-1', 'Günlük ziyaretçi'));
    const bilgi = el('p', 'text-text text-xs sm:text-sm mb-3 min-h-[1.25rem]');
    bilgi.setAttribute('aria-live', 'polite');
    kart.append(bilgi);

    const enBuyuk = Math.max(1, ...gunluk.map((g) => g.ziyaretci));
    const cubuklar = el('div', 'flex items-end gap-px sm:gap-1 h-40 w-full');
    const etiketler = el('div', 'flex gap-px sm:gap-1 w-full mt-1');
    const dugmeler = [];

    function goster(i) {
      const g = gunluk[i];
      bilgi.textContent = gunYaz(g.tarih, true) + ' · ' + sayiYaz(g.ziyaretci) + ' ziyaretçi · ' +
        sayiYaz(g.goruntuleme) + ' sayfa görüntüleme';
      dugmeler.forEach((d, j) => d.firstChild.classList.toggle('opacity-60', j !== i));
    }

    gunluk.forEach((g, i) => {
      const dugme = el('button', 'flex-1 min-w-0 h-full flex items-end rounded-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-accent');
      dugme.type = 'button';
      dugme.setAttribute('aria-label', gunYaz(g.tarih, true) + ': ' + g.ziyaretci + ' ziyaretçi, ' + g.goruntuleme + ' sayfa görüntüleme');
      const cubuk = el('div', 'w-full bg-accent rounded-t-sm transition-opacity');
      cubuk.style.height = g.ziyaretci > 0 ? Math.max(2, (g.ziyaretci / enBuyuk) * 100) + '%' : '2px';
      if (g.ziyaretci === 0) cubuk.classList.add('opacity-30');
      dugme.appendChild(cubuk);
      dugme.addEventListener('mouseenter', () => goster(i));
      dugme.addEventListener('focus', () => goster(i));
      dugme.addEventListener('click', () => goster(i));
      cubuklar.appendChild(dugme);
      dugmeler.push(dugme);

      // Telefonda her 5 günde bir etiket, bilgisayarda her gün.
      const gun = String(Number(g.tarih.slice(8, 10)));
      const goster5 = i % 5 === 0 || i === gunluk.length - 1;
      etiketler.appendChild(el('span',
        'flex-1 min-w-0 text-center text-text/70 text-[9px] sm:text-[10px] leading-tight overflow-hidden' + (goster5 ? '' : ' invisible md:visible'),
        gun));
    });

    cubuklar.addEventListener('mouseleave', () => {
      bilgi.textContent = 'Ayrıntı için bir çubuğa dokun ya da üstüne gel.';
      dugmeler.forEach((d) => d.firstChild.classList.remove('opacity-60'));
    });
    bilgi.textContent = 'Ayrıntı için bir çubuğa dokun ya da üstüne gel.';

    if (gunluk.length) {
      const aralik = el('div', 'flex justify-between text-text/70 text-[10px] sm:text-xs mt-1');
      aralik.append(el('span', '', gunYaz(gunluk[0].tarih)), el('span', '', gunYaz(gunluk[gunluk.length - 1].tarih)));
      kart.append(cubuklar, etiketler, aralik);
    } else {
      kart.append(el('p', 'text-text text-sm', 'Henüz veri yok.'));
    }
    return kart;
  }

  function listeKarti(baslik, satirlar) {
    const kart = el('div', 'bg-card rounded-xl p-4 sm:p-5 min-w-0');
    kart.append(el('h2', 'text-heading text-lg font-bold mb-3', baslik));
    if (!satirlar.length) {
      kart.append(el('p', 'text-text text-sm', 'Henüz veri yok.'));
      return kart;
    }
    const enBuyuk = Math.max(1, ...satirlar.map((s) => s.ziyaretci));
    const liste = el('ul', 'space-y-1.5');
    satirlar.forEach((s) => {
      const satir = el('li', 'relative rounded-md overflow-hidden');
      const dolgu = el('div', 'absolute inset-y-0 left-0 bg-accent/15');
      dolgu.style.width = (s.ziyaretci / enBuyuk) * 100 + '%';
      const yazi = el('div', 'relative flex items-center justify-between gap-3 px-2 py-1.5 text-sm');
      yazi.title = sayiYaz(s.goruntuleme) + ' sayfa görüntüleme';
      yazi.append(
        el('span', 'text-text truncate min-w-0', s.ad),
        el('span', 'text-krem font-semibold shrink-0', sayiYaz(s.ziyaretci))
      );
      satir.append(dolgu, yazi);
      liste.appendChild(satir);
    });
    kart.append(liste);
    return kart;
  }

  function ciz(veri) {
    const birim = veri.tekil ? 'ziyaretçi' : 'ziyaret';
    const ozet = veri.ozet || {};
    const bos = { ziyaretci: 0, goruntuleme: 0 };

    const kartlar = el('div', 'grid grid-cols-3 gap-2 sm:gap-4');
    kartlar.append(
      ozetKarti('Bugün', ozet.bugun || bos, birim),
      ozetKarti('Son 7 gün', ozet.hafta || bos, birim),
      ozetKarti('Son 30 gün', ozet.ay || bos, birim)
    );

    const listeler = el('div', 'grid grid-cols-1 md:grid-cols-2 gap-4');
    listeler.append(
      listeKarti('En çok bakılan sayfalar', adlandir(veri.sayfalar, sayfaAdi)),
      listeKarti('Nereden geldiler', adlandir(veri.kaynaklar, kaynakAdi)),
      listeKarti('Cihaz', adlandir(veri.cihazlar, cihazAdi)),
      listeKarti('Ülke', adlandir(veri.ulkeler, ulkeAdi))
    );

    icerik.replaceChildren(kartlar, grafik(Array.isArray(veri.gunluk) ? veri.gunluk : []), listeler);
    if (!veri.tekil) {
      icerik.appendChild(el('p', 'text-text/70 text-xs',
        'Tekil ziyaretçi sayısı alınamadı; kartlardaki sayılar günlük ziyaretçilerin toplamı (aynı kişi farklı günlerde birden çok sayılır).'));
    }
  }

  // ---------------------------------------------------------------- yükleme

  async function yukle() {
    if (yukleniyor) return;
    yukleniyor = true;
    skorlariYukle();
    const buNesil = nesil;
    yenileBtn.disabled = true;
    durumYazi.textContent = 'Yükleniyor…';
    mesaj('');
    try {
      const yanit = await fetch(API, { headers: { Authorization: 'Bearer ' + sifre() } });
      let sonuc = null;
      try {
        sonuc = await yanit.json();
      } catch (error) {
        sonuc = null;
      }
      if (buNesil !== nesil) return;
      if (yanit.status === 401) {
        durumYazi.textContent = '';
        document.dispatchEvent(new CustomEvent('yonetim:oturum-dustu'));
        return;
      }
      if (yereldeYok(yanit.status)) {
        durumYazi.textContent = 'İstatistikler yalnızca canlı sitede görünür.';
        return;
      }
      if (!yanit.ok || !sonuc || !sonuc.ok) {
        throw new Error((sonuc && sonuc.hata) || 'İstatistik alınamadı (' + yanit.status + ').');
      }
      yuklendi = true;
      ciz(sonuc);
      durumYazi.textContent = 'Son güncelleme: ' +
        new Date().toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' });
    } catch (error) {
      if (buNesil !== nesil) return;
      durumYazi.textContent = '';
      mesaj(error.message || 'İstatistik alınamadı.');
    } finally {
      yukleniyor = false;
      yenileBtn.disabled = false;
    }
  }

  yenileBtn.addEventListener('click', yukle);

  function oturumAcildi(event) {
    if (event.detail && event.detail.sifre) sonSifre = event.detail.sifre;
  }
  document.addEventListener('yonetim:istatistik', (event) => {
    oturumAcildi(event);
    if (!yuklendi) yukle();
  });
  document.addEventListener('yonetim:giris', (event) => {
    oturumAcildi(event);
    if (!yuklendi && !kok.classList.contains('hidden')) yukle();
  });
  document.addEventListener('yonetim:cikis', () => {
    nesil += 1;
    sonSifre = '';
    yuklendi = false;
    icerik.replaceChildren();
    skorListe.replaceChildren();
    skorDurum.textContent = '';
    skorMesaji('');
    durumYazi.textContent = '';
    mesaj('');
  });
})();
