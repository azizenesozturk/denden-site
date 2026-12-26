// Rotaya hafta sonu hava tavsiyesi (Open-Meteo, anahtarsız): faaliyet-detay.html kullanır.
//
//   DenDenHava.dugmeEkle(kutu, noktalar) → "Bu hafta sonu gidilir mi?" düğmesi; tahmin yalnızca basınca yüklenir.
//   Noktalar [lat, lng] ya da [lat, lng, yükseklik]. Hiçbirinde yükseklik yoksa en yüksek yer bilinemez,
//   yalnızca başlangıcın tahmini alınır.
(function () {
  // Karar eşikleri. "enAz": değer buna eşit ya da büyükse; "enCok": eşit ya da küçükse; "kodlar": WMO hava kodu.
  const ESIKLER = {
    onerilmez: {
      firtina: { kodlar: [95, 96, 99] },
      hamle: { enAz: 60 },     // km/s
      yagis: { enAz: 10 },     // mm
      kar: { enAz: 10 },       // cm
      enDusuk: { enCok: -5 },  // °C
      enYuksek: { enAz: 38 }   // °C
    },
    dikkat: {
      hamle: { enAz: 40 },
      yagis: { enAz: 2 },
      ihtimal: { enAz: 60 },   // %
      kar: { enAz: 1 },
      enDusuk: { enCok: 0 },
      enYuksek: { enAz: 33 },
      sis: { kodlar: [45, 48] }
    }
  };

  const API = 'https://api.open-meteo.com/v1/forecast';
  const ZAMAN_ASIMI = 15000;
  const GUNLUK = ['weather_code', 'temperature_2m_max', 'temperature_2m_min', 'precipitation_sum',
    'precipitation_probability_max', 'snowfall_sum', 'wind_gusts_10m_max', 'sunrise', 'sunset'];

  const sayi = (v) => (v || 0).toLocaleString('tr-TR', { maximumFractionDigits: 1 });

  // Ölçüt → cevaptaki alan ve sebep yazısı
  const OLCUTLER = {
    firtina: { alan: 'weather_code', yaz: () => 'fırtına bekleniyor' },
    hamle: { alan: 'wind_gusts_10m_max', yaz: (v) => `rüzgâr ${sayi(v)} km/s` },
    yagis: { alan: 'precipitation_sum', yaz: (v) => `yağış ${sayi(v)} mm` },
    ihtimal: { alan: 'precipitation_probability_max', yaz: (v) => `yağış ihtimali %${sayi(v)}` },
    kar: { alan: 'snowfall_sum', yaz: (v) => `kar ${sayi(v)} cm` },
    enDusuk: { alan: 'temperature_2m_min', yaz: (v) => `en düşük ${sayi(v)}°C` },
    enYuksek: { alan: 'temperature_2m_max', yaz: (v) => `en yüksek ${sayi(v)}°C` },
    sis: { alan: 'weather_code', yaz: () => 'sis bekleniyor' }
  };

  const KARARLAR = {
    onerilmez: { yazi: 'Önerilmez', renk: 'text-danger-yazi', kenar: 'border-zor' },
    dikkat: { yazi: 'Dikkatli ol', renk: 'text-amber-400', kenar: 'border-amber-400' },
    uygun: { yazi: 'Uygun görünüyor', renk: 'text-kolay', kenar: 'border-kolay' },
    yok: { yazi: 'Tahmin alınamadı', renk: 'text-text', kenar: 'border-text/40' }
  };

  // ---------- Karar ----------

  // Başlangıç ve en yüksek nokta: [{ yer, lat, lng, yukseklik }]
  function noktaSec(noktalar) {
    const gecerli = (noktalar || []).filter((p) => Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1]));
    if (!gecerli.length) return [];
    const nokta = (yer, p) => ({ yer, lat: p[0], lng: p[1], yukseklik: Number.isFinite(p[2]) ? p[2] : null });
    const secilen = [nokta('Başlangıçta', gecerli[0])];
    const yukseklikli = gecerli.filter((p) => Number.isFinite(p[2]));
    if (yukseklikli.length) {
      secilen.push(nokta('Zirvede', yukseklikli.reduce((a, b) => (b[2] > a[2] ? b : a))));
    }
    return secilen;
  }

  function adresKur(secilen) {
    const p = {
      latitude: secilen.map((n) => n.lat).join(','),
      longitude: secilen.map((n) => n.lng).join(','),
      daily: GUNLUK.join(','),
      timezone: 'Europe/Istanbul',
      forecast_days: 9
    };
    if (secilen.every((n) => n.yukseklik !== null)) p.elevation = secilen.map((n) => n.yukseklik).join(',');
    return `${API}?${new URLSearchParams(p)}`;
  }

  // Cevap bugünden başlar: ilk cumartesi ve ertesi gün. Bugün cumartesiyse bugün ve yarın,
  // pazarsa kendiliğinden gelecek hafta sonu.
  function haftaSonu(tarihler) {
    const i = tarihler.findIndex((t) => new Date(`${t}T12:00:00Z`).getUTCDay() === 6);
    return i < 0 || i + 1 >= tarihler.length ? null : [tarihler[i], tarihler[i + 1]];
  }

  function gunVerisi(tahmin, tarih) {
    const d = (tahmin && tahmin.daily) || {};
    const i = (d.time || []).indexOf(tarih);
    const gun = {};
    for (const alan of GUNLUK) {
      const v = i < 0 || !d[alan] ? null : d[alan][i];
      const tamam = alan === 'sunrise' || alan === 'sunset' ? typeof v === 'string' && v : Number.isFinite(v);
      if (!tamam) return null;
      gun[alan] = v;
    }
    return gun;
  }

  function asiyor(esik, v) {
    if (esik.kodlar) return esik.kodlar.includes(v);
    return esik.enAz !== undefined ? v >= esik.enAz : v <= esik.enCok;
  }

  // gunler: aynı günün her noktadaki verisi [{ yer, veri }]. Her ölçütte kötü olan nokta geçerlidir.
  function kararVer(gunler) {
    if (!gunler.length || gunler.some((g) => !g.veri)) return { karar: 'yok', sebepler: [] };
    for (const karar of ['onerilmez', 'dikkat']) {
      const sebepler = [];
      for (const [ad, esik] of Object.entries(ESIKLER[karar])) {
        const { alan, yaz } = OLCUTLER[ad];
        const asan = gunler.filter((g) => asiyor(esik, g.veri[alan]));
        if (!asan.length) continue;
        const kotu = asan.reduce((a, b) => {
          if (esik.kodlar) return a;
          return (esik.enAz !== undefined ? b.veri[alan] > a.veri[alan] : b.veri[alan] < a.veri[alan]) ? b : a;
        });
        // Her noktada aynıysa yer adı yazılmaz
        const ortak = asan.length === gunler.length
          && (esik.kodlar || gunler.every((g) => g.veri[alan] === kotu.veri[alan]));
        const metin = yaz(kotu.veri[alan]);
        sebepler.push(ortak ? metin.charAt(0).toLocaleUpperCase('tr-TR') + metin.slice(1) : `${kotu.yer} ${metin}`);
      }
      if (sebepler.length) return { karar, sebepler };
    }
    return { karar: 'uygun', sebepler: ['Rüzgâr, yağış ve sıcaklıkta uyarı yok'] };
  }

  // Cevap (iki noktada liste, tek noktada nesne) → [cumartesi, pazar]
  function degerlendir(cevap, secilen) {
    const liste = Array.isArray(cevap) ? cevap : [cevap];
    const ilk = liste.find((t) => t && t.daily && Array.isArray(t.daily.time));
    const tarihler = ilk && haftaSonu(ilk.daily.time);
    if (!tarihler) throw new Error('Cevapta hafta sonu yok');
    return tarihler.map((tarih) => {
      const gunler = secilen.map((n, i) => ({ yer: n.yer, veri: gunVerisi(liste[i], tarih) }));
      const sonuc = { tarih, ...kararVer(gunler) };
      if (sonuc.karar === 'yok') return sonuc;
      const degerler = (alan) => gunler.map((g) => g.veri[alan]);
      return {
        ...sonuc,
        enDusuk: Math.min(...degerler('temperature_2m_min')),
        enYuksek: Math.max(...degerler('temperature_2m_max')),
        yagis: Math.max(...degerler('precipitation_sum')),
        gunBatimi: gunler[0].veri.sunset.slice(11, 16)
      };
    });
  }

  async function tahminAl(noktalar) {
    const secilen = noktaSec(noktalar);
    if (!secilen.length) throw new Error('Rotada geçerli nokta yok');
    const iptal = new AbortController();
    const zaman = setTimeout(() => iptal.abort(), ZAMAN_ASIMI);
    try {
      const yanit = await fetch(adresKur(secilen), { signal: iptal.signal });
      if (!yanit.ok) throw new Error(`Open-Meteo ${yanit.status}`);
      return degerlendir(await yanit.json(), secilen);
    } finally {
      clearTimeout(zaman);
    }
  }

  // ---------- Görünüm ----------

  function el(etiket, sinif, metin) {
    const e = document.createElement(etiket);
    if (sinif) e.className = sinif;
    if (metin !== undefined) e.textContent = metin;
    return e;
  }

  function kart(gun) {
    const k = KARARLAR[gun.karar];
    const kutu = el('div', `bg-card rounded-xl p-4 border-l-4 ${k.kenar}`);
    const tarih = new Date(`${gun.tarih}T12:00:00Z`);
    const yaz = (ayar) => tarih.toLocaleDateString('tr-TR', { timeZone: 'UTC', ...ayar });
    kutu.append(
      el('p', 'text-heading text-sm font-semibold', `${yaz({ weekday: 'long' })}, ${yaz({ day: 'numeric', month: 'long' })}`),
      el('p', `${k.renk} text-lg font-bold mt-1`, k.yazi)
    );
    if (gun.karar === 'yok') return kutu;
    kutu.append(el('p', 'text-krem text-sm mt-1', gun.sebepler.join(' · ')));
    const liste = el('dl', 'mt-3 space-y-1 text-sm');
    for (const [ad, deger] of [
      ['En düşük / en yüksek', `${sayi(gun.enDusuk)}° / ${sayi(gun.enYuksek)}°`],
      ['Yağış', `${sayi(gun.yagis)} mm`],
      ['Gün batımı', gun.gunBatimi]
    ]) {
      const satir = el('div', 'flex justify-between gap-3');
      satir.append(el('dt', 'text-text', ad), el('dd', 'text-krem font-semibold whitespace-nowrap', deger));
      liste.append(satir);
    }
    kutu.append(liste);
    return kutu;
  }

  function dugmeEkle(kutu, noktalar) {
    const SORU = 'Bu hafta sonu gidilir mi?';
    const dugme = el('button', 'mt-3 bg-accent text-bg text-sm font-semibold rounded-lg px-4 py-3 hover:opacity-90 transition', SORU);
    dugme.type = 'button';
    const sonuc = el('div');
    sonuc.setAttribute('aria-live', 'polite');
    let yukleniyor = false;
    dugme.addEventListener('click', async () => {
      if (yukleniyor) return;
      yukleniyor = true;
      sonuc.replaceChildren(el('p', 'text-text text-sm mt-3', 'Tahmin yükleniyor…'));
      try {
        const gunler = await tahminAl(noktalar);
        const kartlar = el('div', 'grid grid-cols-1 sm:grid-cols-2 gap-3 mt-3');
        kartlar.append(...gunler.map(kart));
        sonuc.replaceChildren(kartlar,
          el('p', 'text-text text-xs mt-2', 'Hava: Open-Meteo. Bu bir tahmindir, yola çıkmadan tekrar kontrol et.'));
        dugme.textContent = SORU;
      } catch (err) {
        console.error('Hava tahmini alınamadı:', err);
        sonuc.replaceChildren(el('p', 'text-text text-sm mt-3', 'Hava tahmini yüklenemedi.'));
        dugme.textContent = 'Tekrar dene';
      } finally {
        yukleniyor = false;
      }
    });
    kutu.append(dugme, sonuc);
  }

  window.DenDenHava = { ESIKLER, noktaSec, adresKur, haftaSonu, kararVer, degerlendir, tahminAl, dugmeEkle };
})();
