// Rotaya hafta sonu hava tavsiyesi (Open-Meteo, anahtarsız): faaliyet-detay.html ve faaliyetler.html kullanır.
//
//   DenDenHava.dugmeEkle(kutu, noktalar) → "Bu hafta sonu gidilir mi?" düğmesi; tahmin yalnızca basınca yüklenir.
//   DenDenHava.karsilastirEkle(kutu, { rotalar, ozet, link }) → "Bu hafta sonu nereye gidilir?" düğmesi.
//     rotalar(): rota listesi (söz olabilir) · ozet(rota): km/tırmanış yazısı · link(rota): faaliyet adresi ya da null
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

  const SIRA = ['uygun', 'dikkat', 'onerilmez', 'yok']; // iyiden kötüye

  const API = 'https://api.open-meteo.com/v1/forecast';
  const ZAMAN_ASIMI = 15000;
  const ROTA_GRUP = 50; // bir istekte en çok bu kadar rota (100 nokta)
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
        hamle: Math.max(...degerler('wind_gusts_10m_max')),
        gunBatimi: gunler[0].veri.sunset.slice(11, 16)
      };
    });
  }

  // Noktaların tahmini, aynı sırayla liste olarak
  async function istek(secilen) {
    const iptal = new AbortController();
    const zaman = setTimeout(() => iptal.abort(), ZAMAN_ASIMI);
    try {
      const yanit = await fetch(adresKur(secilen), { signal: iptal.signal });
      if (!yanit.ok) throw new Error(`Open-Meteo ${yanit.status}`);
      const cevap = await yanit.json();
      return Array.isArray(cevap) ? cevap : [cevap];
    } finally {
      clearTimeout(zaman);
    }
  }

  async function tahminAl(noktalar) {
    const secilen = noktaSec(noktalar);
    if (!secilen.length) throw new Error('Rotada geçerli nokta yok');
    return degerlendir(await istek(secilen), secilen);
  }

  // Bütün rotalar → [{ rota, gunler }]; tahmini alınamayan rotada gunler null. Hepsi tek istekte gider;
  // yüksekliği olmayan rotalar ayrı istektedir, yoksa ötekilerin yüksekliği de gönderilemezdi.
  async function tahminlerAl(rotalar) {
    const isler = rotalar.map((rota) => ({ rota, secilen: noktaSec(rota.noktalar), gunler: null }));
    const gruplar = [];
    for (const yukseklikli of [true, false]) {
      const grup = isler.filter((i) => i.secilen.length && i.secilen.every((n) => n.yukseklik !== null) === yukseklikli);
      for (let i = 0; i < grup.length; i += ROTA_GRUP) gruplar.push(grup.slice(i, i + ROTA_GRUP));
    }
    const sonuclar = await Promise.allSettled(gruplar.map(async (grup) => {
      const cevap = await istek(grup.flatMap((i) => i.secilen));
      let sira = 0;
      for (const i of grup) {
        const parca = cevap.slice(sira, sira += i.secilen.length);
        try { i.gunler = degerlendir(parca, i.secilen); } catch (err) { console.error('Hava tahmini eksik:', i.rota.id, err); }
      }
    }));
    const hata = sonuclar.find((s) => s.status === 'rejected');
    if (hata && sonuclar.every((s) => s.status === 'rejected')) throw hata.reason;
    return isler.map(({ rota, gunler }) => ({ rota, gunler }));
  }

  // İki günü ya da iki rotanın iyi gününü karşılaştır: önce karar, sonra yağış, sonra rüzgâr
  function gunKiyasla(a, b) {
    return SIRA.indexOf(a.karar) - SIRA.indexOf(b.karar)
      || (a.karar === 'yok' ? 0 : a.yagis - b.yagis || a.hamle - b.hamle);
  }

  // Rotanın sırası daha iyi gününe göredir
  function sirala(sonuclar) {
    return sonuclar
      .map((s) => ({ ...s, iyiGun: s.gunler ? [...s.gunler].sort(gunKiyasla)[0] : { karar: 'yok' } }))
      .sort((a, b) => gunKiyasla(a.iyiGun, b.iyiGun));
  }

  // ---------- Görünüm ----------

  function el(etiket, sinif, metin) {
    const e = document.createElement(etiket);
    if (sinif) e.className = sinif;
    if (metin !== undefined) e.textContent = metin;
    return e;
  }

  function gunAdi(gun) {
    const tarih = new Date(`${gun}T12:00:00Z`);
    const yaz = (ayar) => tarih.toLocaleDateString('tr-TR', { timeZone: 'UTC', ...ayar });
    return `${yaz({ weekday: 'long' })}, ${yaz({ day: 'numeric', month: 'long' })}`;
  }

  function kart(gun) {
    const k = KARARLAR[gun.karar];
    const kutu = el('div', `bg-card rounded-xl p-4 border-l-4 ${k.kenar}`);
    kutu.append(
      el('p', 'text-heading text-sm font-semibold', gunAdi(gun.tarih)),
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

  // Karşılaştırma listesinde bir rota
  function satir({ rota, gunler, iyiGun }, { ozet, link }) {
    const kutu = el('li', `bg-card rounded-xl p-4 border-l-4 ${KARARLAR[iyiGun.karar].kenar}`);
    const ust = el('div', 'flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1');
    ust.append(el('h3', 'text-heading font-bold', rota.ad || rota.id), el('span', 'text-highlight text-xs sm:text-sm font-semibold', ozet(rota)));
    kutu.append(ust);
    if (gunler) {
      const ikili = el('div', 'grid grid-cols-1 sm:grid-cols-2 gap-3 mt-3');
      for (const gun of gunler) {
        const k = KARARLAR[gun.karar];
        const hucre = el('div');
        hucre.append(el('p', 'text-text text-sm', gunAdi(gun.tarih)), el('p', `${k.renk} font-bold`, k.yazi));
        if (gun.sebepler.length) hucre.append(el('p', 'text-krem text-sm', gun.sebepler.join(' · ')));
        ikili.append(hucre);
      }
      kutu.append(ikili);
    } else {
      kutu.append(el('p', `${KARARLAR.yok.renk} font-bold mt-3`, KARARLAR.yok.yazi));
    }
    const adres = link(rota);
    if (adres) {
      const a = el('a', 'inline-block text-accent text-sm font-semibold mt-3 py-1 hover:underline', 'Faaliyete git →');
      a.href = adres;
      kutu.append(a);
    }
    return kutu;
  }

  function ozetYazisi(sirali) {
    const say = (karar) => sirali.filter((s) => s.iyiGun.karar === karar).length;
    const alinamayan = say('yok');
    if (!sirali.length) return 'Kayıtlı rota yok.';
    if (alinamayan === sirali.length) return 'Hiçbir rota için tahmin alınamadı.';
    if (say('uygun')) return `${sirali.length} rotadan ${say('uygun')} tanesi en az bir gün uygun görünüyor.`;
    return alinamayan
      ? 'Tahmini alınabilen rotalar arasında bu hafta sonu uygun görünen yok.'
      : 'Bu hafta sonu uygun görünen rota yok.';
  }

  // Basınca yükleyen düğme; hata olursa "Tekrar dene"ye döner. yukle(): gösterilecek öğeler
  function yukleyenDugme(kutu, soru, yukle) {
    const dugme = el('button', 'mt-3 bg-accent text-bg text-sm font-semibold rounded-lg px-4 py-3 hover:opacity-90 transition', soru);
    dugme.type = 'button';
    const sonuc = el('div');
    sonuc.setAttribute('aria-live', 'polite');
    let yukleniyor = false;
    dugme.addEventListener('click', async () => {
      if (yukleniyor) return;
      yukleniyor = true;
      sonuc.replaceChildren(el('p', 'text-text text-sm mt-3', 'Tahmin yükleniyor…'));
      try {
        sonuc.replaceChildren(...await yukle(),
          el('p', 'text-text text-xs mt-2', 'Hava: Open-Meteo. Bu bir tahmindir, yola çıkmadan tekrar kontrol et.'));
        dugme.textContent = soru;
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

  function dugmeEkle(kutu, noktalar) {
    yukleyenDugme(kutu, 'Bu hafta sonu gidilir mi?', async () => {
      const gunler = await tahminAl(noktalar);
      const kartlar = el('div', 'grid grid-cols-1 sm:grid-cols-2 gap-3 mt-3');
      kartlar.append(...gunler.map(kart));
      return [kartlar];
    });
  }

  function karsilastirEkle(kutu, ayar) {
    yukleyenDugme(kutu, 'Bu hafta sonu nereye gidilir?', async () => {
      const rotalar = (await ayar.rotalar()).filter((r) => noktaSec(r.noktalar).length);
      const sirali = sirala(await tahminlerAl(rotalar));
      const liste = el('ol', 'space-y-3 mt-3');
      liste.append(...sirali.map((s) => satir(s, ayar)));
      const parcalar = [el('p', 'text-krem font-semibold mt-3', ozetYazisi(sirali))];
      if (sirali.length > 1) parcalar.push(el('p', 'text-text text-xs mt-1', 'Rotalar, iki günden daha iyi olanına göre sıralandı.'));
      return [...parcalar, liste];
    });
  }

  window.DenDenHava = { ESIKLER, noktaSec, adresKur, haftaSonu, kararVer, degerlendir, tahminAl, tahminlerAl, sirala, ozetYazisi, dugmeEkle, karsilastirEkle };
})();
