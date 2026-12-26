// "2026'yı oynat": yılın faaliyetlerini büyük haritada tarih sırasıyla gezer. faaliyetler.html kullanır
// (harita.js, rota-3d.js ve rota-oynat.js'ten sonra yüklenir).
//
//   DenDenYil.kur({ kutu, harita, faaliyetler, rotalar, yerler, kapakYolu, kapakYedek, baslarken })
//     kutu       : haritayı saran (tam ekran olan) kutu
//     kapakYolu  : kapak yolu → küçük kopyasının yolu · kapakYedek: küçük kopya yoksa çağrılır
//     baslarken  : tur başlarken çağrılır (açık rota animasyonunu kapatmak için)
//
// Durağın yeri: faaliyete bağlı rota; yoksa adı faaliyetle birebir aynı olan yer ya da rota. İkisi de yoksa
// konum uydurulmaz, faaliyet atlanır. Sayaç ve özet yılın bütün kayıtlarını sayar (atlananlar dahil).
// Tur 3D arazide oynar; 3D açılmazsa 2D haritada. "Hareketi azalt" açıksa uçmaz, duraklar düğmeyle geçilir.
(function () {
  const UCUS = 3.2;          // sn
  const CIZIM = 5;           // sn: rotanın çizilmesi
  const BEKLEME = 1500;      // ms: rota çizildikten sonra
  const YER_BEKLEME = 3000;  // ms: rotası olmayan durakta
  const azHareket = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const el = (etiket, sinif, metin) => {
    const e = document.createElement(etiket);
    if (sinif) e.className = sinif;
    if (metin !== undefined) e.textContent = metin;
    return e;
  };
  const sadeAd = (ad) => String(ad || '').toLocaleLowerCase('tr-TR').replace(/\s+/g, ' ').trim();
  const kmDegeri = (f) => Math.max(0, parseFloat(f.mesafeKm) || 0);

  // ---------- Veri ----------

  // Yapılmış faaliyetlerin yılları, yeniden eskiye. Gelecek tarihli (duyurulan) geziler sayılmaz.
  function yapilanlar(faaliyetler, bugun) {
    return faaliyetler
      .filter((f) => f && /^\d{4}-\d{2}-\d{2}/.test(f.tarih || '') && f.tarih.slice(0, 10) <= bugun)
      .sort((a, b) => (a.tarih < b.tarih ? -1 : a.tarih > b.tarih ? 1 : 0));
  }
  const yillar = (liste) => [...new Set(liste.map((f) => f.tarih.slice(0, 4)))].sort().reverse();

  // → { duraklar: [{ f, sira, km, iz | null, konum }], atlanan: [f], ozet }
  function turHazirla(yilListesi, rotalar, yerler) {
    const { izCikar } = window.DenDenOynat;
    const duraklar = [];
    const atlanan = [];
    let km = 0;
    let enYuksek = null;
    let enUzun = null;
    yilListesi.forEach((f, i) => {
      const uzunluk = kmDegeri(f);
      km += uzunluk;
      if (uzunluk > 0 && (!enUzun || uzunluk > enUzun.km)) enUzun = { km: uzunluk, ad: f.rota };
      const bagli = rotalar.filter((r) => r.faaliyet === f.id);
      const yukseklikler = [parseFloat(f.zirveM), ...bagli.map((r) => (window.DenDenHarita.yukseklikOzeti(r.noktalar) || {}).enYuksek)]
        .filter((m) => m > 0);
      const m = Math.max(0, ...yukseklikler);
      if (m && (!enYuksek || m > enYuksek.m)) enYuksek = { m, ad: f.rota };

      const iz = bagli.map((r) => izCikar(r.noktalar)).find((z) => z.length >= 2) || null;
      const ayniAd = (k) => sadeAd(k.ad) === sadeAd(f.rota);
      const yer = iz ? null : yerler.find((y) => ayniAd(y) && Number.isFinite(y.lat) && Number.isFinite(y.lng));
      const rota = iz || yer ? null : rotalar.filter(ayniAd).map((r) => izCikar(r.noktalar)).find((z) => z.length);
      const nokta = iz ? iz[0] : yer || (rota && rota[0]);
      if (nokta) duraklar.push({ f, sira: i + 1, km, iz, konum: [nokta.lat, nokta.lng] });
      else atlanan.push(f);
    });
    return { duraklar, atlanan, ozet: { gezi: yilListesi.length, km, enYuksek, enUzun } };
  }

  // Ünlü uyumuna göre belirtme eki: 2024'ü, 2025'i, 2026'yı, 2027'yi, 2030'u
  function yilEki(yil) {
    const n = Number(yil);
    const birler = ['', 'i', 'yi', 'ü', 'ü', 'i', 'yı', 'yi', 'i', 'u'][n % 10];
    const onlar = ['', 'u', 'yi', 'u', 'ı', 'yi', 'ı', 'i', 'i', 'ı'][Math.floor(n / 10) % 10];
    return `${yil}'${birler || onlar || (n % 1000 ? 'ü' : 'i')}`;
  }

  // ---------- 2D görünüm (3D açılamazsa); rota-3d.js'teki tur işlevleriyle aynı biçimde ----------

  function gorunum2D(harita) {
    const L = window.L;
    const cizim = window.DenDenOynat.cizim2D(harita);
    const git = (noktalar, enYakin, sure, bosluk) => new Promise((tamam) => {
      const ayar = { paddingTopLeft: [bosluk.left, bosluk.top], paddingBottomRight: [bosluk.right, bosluk.bottom], maxZoom: enYakin };
      harita.once('moveend', tamam);
      setTimeout(tamam, sure * 1000 + 500); // yer değişmezse moveend gelmez
      if (sure) harita.flyToBounds(L.latLngBounds(noktalar), { ...ayar, duration: sure });
      else harita.fitBounds(L.latLngBounds(noktalar), { ...ayar, animate: false });
    });
    return {
      duraga({ iz, konum, sure, bosluk }) {
        cizim.sil();
        cizim.ciz(konum, []);
        return git(iz ? iz.map((n) => [n.lat, n.lng]) : [konum], 14, sure, bosluk);
      },
      izCiz: ({ konum, gecilen }) => cizim.ciz(konum, gecilen),
      genel({ noktalar, sure, bosluk }) {
        cizim.sil();
        return git(noktalar, 11, sure, bosluk);
      },
      cerceve: ({ noktalar, sure, bosluk }) => git(noktalar, 14, sure, bosluk),
      dur: () => harita.stop(),
      kapat: () => cizim.sil(),
    };
  }

  // ---------- Stil ----------

  function stilEkle() {
    if (document.getElementById('denden-yil-stil')) return;
    const stil = document.createElement('style');
    stil.id = 'denden-yil-stil';
    stil.textContent = `
      /* Tur sırasında haritanın kendi düğmeleri gizlenir (kaynak yazısı kalır); örtü animasyonu karartmaz */
      .dy-tur .leaflet-top, .dy-tur .dh-serit, .dy-tur .dh-su-kontrol, .dy-tur .maplibregl-ctrl-top-right { display: none !important; }
      .dy-tur .dh-ortu { background: transparent !important; color: transparent !important; }
      /* Kaynak yazısı kartın sağında kalsın */
      @media (min-width: 641px) { .dy-tur .maplibregl-ctrl-attrib { max-width: calc(100vw - 420px); } .dy-tur .maplibregl-ctrl-bottom-right { max-width: calc(100% - 344px); } }
      .dy-sayac { position: absolute; z-index: 1102; top: 12px; left: 12px; padding: 8px 12px; border-radius: 12px; pointer-events: none;
        background: rgba(26,38,38,0.85); color: #F3E9D2; font: 600 13px/1.35 system-ui, -apple-system, "Segoe UI", sans-serif; font-variant-numeric: tabular-nums; }
      .dy-sayac b { display: block; color: #F3701E; font-size: 18px; line-height: 1.2; }
      .dy-sayac span { color: #B2E50F; }
      /* Harita ile çubuk arasında sıfır yükseklikte çıpa: kart hep haritanın altına oturur */
      .dy-cipa { position: relative; z-index: 1102; height: 0; flex: 0 0 auto; pointer-events: none; }
      .dy-kart { position: absolute; bottom: 40px; left: 12px; width: min(320px, calc(100% - 24px)); display: flex; overflow: hidden;
        border-radius: 14px; background: rgba(44,62,62,0.95); box-shadow: 0 6px 24px rgba(0,0,0,0.5); color: #C1AB85;
        font: 14px/1.35 system-ui, -apple-system, "Segoe UI", sans-serif; opacity: 0; transform: translateY(12px); transition: opacity .35s, transform .35s; }
      .dy-kart.dy-acik { opacity: 1; transform: none; }
      .dy-kart img { width: 96px; height: 84px; flex: 0 0 auto; object-fit: cover; background: #1A2626; }
      .dy-kart .dy-yazi { min-width: 0; padding: 10px 12px; align-self: center; }
      .dy-kart h3 { margin: 0 0 2px; color: #F3E9D2; font-size: 16px; font-weight: 700; line-height: 1.25; }
      .dy-kart p { margin: 0; }
      .dy-ozet { display: block; padding: 12px 16px; }
      .dy-ozet h3 { color: #F3701E; font-size: 18px; margin-bottom: 6px; }
      .dy-ozet dl { margin: 0; display: grid; grid-template-columns: auto 1fr; gap: 4px 14px; align-items: baseline; }
      .dy-ozet dt { font-size: 13px; }
      .dy-ozet dd { margin: 0; text-align: right; color: #B2E50F; font-weight: 700; }
      .dy-ozet dd small { display: block; color: #F3E9D2; font-size: 12px; font-weight: 500; }
      .dy-ozet .dy-not { margin-top: 8px; font-size: 12px; opacity: 0.8; }
      .dy-gizli .dy-not { display: none; }

      /* Dik tam ekran (Instagram kaydı): kart büyük ve ortada; uygulamanın üst ve alt yazılarının dışında kalır */
      @media (orientation: portrait) {
        .dh-tam-ekran .dy-sayac { top: max(16px, 8vh); left: 50%; transform: translateX(-50%); text-align: center; font-size: 16px; padding: 10px 18px; white-space: nowrap; }
        .dh-tam-ekran .dy-sayac b { font-size: 26px; }
        .dh-tam-ekran .dy-kart { left: 50%; width: min(420px, calc(100% - 48px)); transform: translate(-50%, 12px); }
        .dh-tam-ekran .dy-kart.dy-acik { transform: translate(-50%, 0); }
        .dh-tam-ekran .dy-kart:not(.dy-ozet) { display: block; }
        .dh-tam-ekran .dy-kart img { display: block; width: 100%; height: 22vh; }
        .dh-tam-ekran .dy-kart h3 { font-size: 20px; }
        .dh-tam-ekran .dy-kart .dy-yazi { padding: 12px 16px; font-size: 16px; }
        .dh-tam-ekran.dy-gizli .dy-kart { bottom: 16vh; }
      }
      @media (prefers-reduced-motion: reduce) { .dy-kart { transition: none; } }
    `;
    document.head.append(stil);
  }

  // ---------- Tur ----------

  function kur({ kutu, harita, faaliyetler, rotalar, yerler, kapakYolu = (y) => y, kapakYedek = () => {}, baslarken = () => {} }) {
    const H = window.DenDenHarita;
    const L = window.L;
    if (!harita || !L) return null;
    const simdi = new Date();
    const bugun = [simdi.getFullYear(), simdi.getMonth() + 1, simdi.getDate()].map((n) => String(n).padStart(2, '0')).join('-');
    const hepsi = yapilanlar(faaliyetler, bugun);
    const turlar = new Map(yillar(hepsi)
      .map((y) => [y, turHazirla(hepsi.filter((f) => f.tarih.startsWith(y)), rotalar, yerler)])
      .filter(([, t]) => t.duraklar.length));
    if (!turlar.size) return null;
    stilEkle();

    let yil = [...turlar.keys()][0];
    let tur = null;           // oynayan tur; null: kapalı
    let gorunum = null;
    let sira = 0;             // duraklar.length: özet kartı
    let vardi = false;        // bu durağa ulaşıldı mı
    let cizilenKm = 0;
    let oynuyor = false;
    let is = 0;               // artınca süren uçuş/çizim/bekleme geçersiz olur
    let aciliyor = false;
    let acilis = null;        // yüklenmekte olan 3D'den vazgeçmek için (AbortController)
    let ucBozuk = !window.DenDen3D;

    // Çubuk
    const cubuk = el('div', 'dh-arac-serit relative z-[1101] bg-card p-3 flex flex-wrap items-center gap-2');
    cubuk.setAttribute('role', 'group');
    cubuk.setAttribute('aria-label', 'Yıl turu');
    const dugme = (sinif, metin, tikla) => {
      const d = el('button', `${sinif} min-h-[44px] text-sm font-semibold rounded-lg px-3 transition`, metin);
      d.type = 'button';
      d.addEventListener('click', tikla);
      return d;
    };
    const ANA = 'bg-accent text-bg hover:opacity-90';
    const YAN = 'border border-accent/50 text-accent hover:bg-accent/10 disabled:opacity-40';
    const baslatD = dugme(ANA, '', () => baslat());
    const oncekiD = dugme(YAN, 'Önceki', () => gec(sira - 1));
    const oynatD = dugme(ANA, 'Durdur', () => (oynuyor ? durdur() : devam()));
    const sonrakiD = dugme(YAN, 'Sonraki', () => gec(sira + 1));
    const tamD = dugme('border border-heading text-heading hover:bg-heading/10', 'Tam ekran', () => harita.dhTamEkran.ayarla(!harita.dhTamEkran.acikMi()));
    const gizleD = dugme('border border-heading text-heading hover:bg-heading/10', 'Düğmeleri gizle', () => {
      gizle(true);
      if (!oynuyor && !azHareket()) devam();
    });
    const kapatD = dugme('border border-white/15 text-text hover:bg-white/5', 'Kapat', () => kapat());
    const uyari = el('p', 'w-full text-krem text-sm empty:hidden');
    uyari.setAttribute('role', 'status');
    let secim = null;
    if (turlar.size > 1) {
      secim = el('select', 'min-h-[44px] bg-bg text-text text-sm rounded-lg px-3 border border-white/15');
      secim.setAttribute('aria-label', 'Yıl');
      secim.append(...[...turlar.keys()].map((y) => {
        const o = el('option', '', y);
        o.value = y;
        return o;
      }));
      secim.addEventListener('change', () => { yil = secim.value; ciz(); });
    }
    const kapaliyken = [secim, baslatD].filter(Boolean);
    const acikken = [oncekiD, oynatD, sonrakiD, tamD, gizleD, kapatD];
    cubuk.append(...kapaliyken, ...acikken, uyari);

    const sayac = el('div', 'dy-sayac');
    const cipa = el('div', 'dy-cipa');
    const kart = el('div', 'dy-kart');
    kart.setAttribute('aria-live', 'polite');
    cipa.append(kart);
    kutu.append(cipa, cubuk);

    const goster = (e, acik) => e.classList.toggle('hidden', !acik);
    const tamEkranda = () => harita.dhTamEkran.acikMi();

    function ciz() {
      baslatD.textContent = `${yilEki(yil)} oynat`;
      kapaliyken.forEach((d) => goster(d, !tur));
      acikken.forEach((d) => goster(d, Boolean(tur)));
      goster(oynatD, Boolean(tur) && !azHareket());
      goster(gizleD, Boolean(tur) && tamEkranda());
      const sonda = tur && sira >= tur.duraklar.length;
      oynatD.textContent = aciliyor ? 'Hazırlanıyor…' : oynuyor ? 'Durdur' : sonda ? 'Tekrar oynat' : 'Devam et';
      oncekiD.disabled = aciliyor || sira <= 0;
      sonrakiD.disabled = aciliyor || Boolean(sonda);
      tamD.textContent = tamEkranda() ? 'Tam ekrandan çık' : 'Tam ekran';
      kutu.classList.toggle('dy-tur', Boolean(tur));
    }

    function gizle(gizli) {
      if (kutu.classList.contains('dy-gizli') === gizli) return;
      kutu.classList.toggle('dy-gizli', gizli);
      goster(cubuk, !gizli);
      harita.invalidateSize({ animate: false });
      yenidenSigdir();
    }

    // Tam ekran, düğmeleri gizleme ya da telefonu döndürme: kartın yeri değişir, rota altında kalmasın.
    // Harita yeni boyunu alana kadar kısa beklenir.
    let sigdirBekler = 0;
    function yenidenSigdir() {
      clearTimeout(sigdirBekler);
      sigdirBekler = setTimeout(() => {
        if (!tur || !gorunum || aciliyor) return;
        const durak = tur.duraklar[sira];
        if (oynuyor && !vardi) { yurut(); return; } // uçuş yeni boya göre sürsün
        const noktalar = !durak ? tur.duraklar.map((d) => d.konum) : durak.iz ? durak.iz.map((n) => [n.lat, n.lng]) : [durak.konum];
        gorunum.cerceve({ noktalar, sure: azHareket() ? 0 : 0.6, bosluk: bosluk() });
      }, 250);
    }
    window.addEventListener('resize', yenidenSigdir);

    function sayacYaz(siraNo, km) {
      sayac.replaceChildren(el('b', '', yil), document.createTextNode(`${siraNo}. gezi`), ...(km > 0 ? [' · ', el('span', '', H.kmYaz(km))] : []));
    }

    function durakKarti({ f }) {
      const resim = el('img');
      resim.alt = '';
      resim.dataset.kapak = f.kapak || '';
      resim.addEventListener('error', () => kapakYedek(resim));
      resim.src = kapakYolu(f.kapak);
      const yazi = el('div', 'dy-yazi');
      yazi.append(el('h3', '', f.rota), el('p', '', window.tarihYaz(f.tarih)));
      kart.className = 'dy-kart';
      kart.replaceChildren(...(f.kapak ? [resim] : []), yazi);
    }

    function ozetKarti() {
      const { gezi, km, enYuksek, enUzun } = tur.ozet;
      const liste = el('dl');
      const satir = (ad, deger, alt) => {
        const dd = el('dd', '', deger);
        if (alt) dd.append(el('small', '', alt));
        liste.append(el('dt', '', ad), dd);
      };
      satir('Gezi', String(gezi));
      if (km > 0) satir('Toplam', H.kmYaz(km));
      if (enYuksek) satir('En yüksek nokta', H.mYaz(enYuksek.m), enYuksek.ad);
      if (enUzun) satir('En uzun yürüyüş', H.kmYaz(enUzun.km), enUzun.ad);
      kart.className = 'dy-kart dy-ozet';
      kart.replaceChildren(el('h3', '', `${yil} özeti`), liste);
      if (tur.atlanan.length) kart.append(el('p', 'dy-not', `Konumu kayıtlı ${tur.duraklar.length} gezi haritada gösterildi.`));
    }

    // Rota, sayaç ile kart arasındaki boş alana sığsın
    function bosluk() {
      const h = (kutu.querySelector('.maplibregl-map') || harita.getContainer()).getBoundingClientRect();
      const ust = sayac.getBoundingClientRect().bottom - h.top + 16;
      const alt = h.bottom - kart.getBoundingClientRect().top + 16;
      const fazla = Math.max(0, ust + alt + 90 - h.height); // çok kısa haritada en az 90 px kalsın
      return { top: Math.max(10, ust - fazla / 2), bottom: Math.max(10, alt - fazla / 2), left: 36, right: 36 };
    }

    const bekle = (ms) => new Promise((tamam) => setTimeout(tamam, ms));

    // Rotayı kaldığı yerden çizer; iptal edilirse yarım kalır
    function izOynat(iz, no) {
      const toplam = iz[iz.length - 1].km;
      return new Promise((tamam) => {
        let son = performance.now();
        const adim = (zaman) => {
          if (no !== is) { tamam(); return; }
          cizilenKm = Math.min(toplam, cizilenKm + (Math.min(100, Math.max(0, zaman - son)) / 1000) * (toplam / CIZIM));
          son = zaman;
          izKoy(iz);
          if (cizilenKm < toplam) requestAnimationFrame(adim); else tamam();
        };
        requestAnimationFrame(adim);
      });
    }
    function izKoy(iz) {
      gorunum.izCiz({ oran: cizilenKm / iz[iz.length - 1].km, ...window.DenDenOynat.izdeBul(iz, cizilenKm) });
    }

    // Şimdiki durağı (ya da özeti) oynatır; bitince ve hâlâ oynuyorsa sonrakine geçer.
    async function yurut() {
      const no = ++is;
      const sure = azHareket() ? 0 : UCUS;
      ciz();
      if (sira >= tur.duraklar.length) {
        oynuyor = false;
        ozetKarti();
        sayacYaz(tur.ozet.gezi, tur.ozet.km);
        ciz();
        await gorunum.genel({ noktalar: tur.duraklar.map((d) => d.konum), sure, bosluk: bosluk() });
        if (no === is) kart.classList.add('dy-acik');
        return;
      }
      const durak = tur.duraklar[sira];
      if (!vardi) {
        cizilenKm = 0;
        durakKarti(durak);
        sayacYaz(durak.sira, durak.km);
        const sonraki = tur.duraklar[sira + 1];
        if (sonraki && sonraki.f.kapak) new Image().src = kapakYolu(sonraki.f.kapak);
        await gorunum.duraga({ iz: durak.iz, konum: durak.konum, sure, bosluk: bosluk() });
        if (no !== is) return;
        vardi = true;
      }
      kart.classList.add('dy-acik');
      if (durak.iz) {
        if (azHareket()) {
          cizilenKm = durak.iz[durak.iz.length - 1].km;
          izKoy(durak.iz);
        } else await izOynat(durak.iz, no);
        if (no !== is) return;
      }
      if (!oynuyor) return;
      await bekle(durak.iz ? BEKLEME : YER_BEKLEME);
      if (no === is && oynuyor) gec(sira + 1);
    }

    function gec(yeni) {
      if (!tur || aciliyor) return;
      sira = Math.min(tur.duraklar.length, Math.max(0, yeni));
      vardi = false;
      yurut();
    }

    function durdur() {
      if (!tur || aciliyor) return;
      is++;
      oynuyor = false;
      gorunum.dur();
      kart.classList.add('dy-acik'); // uçarken durdurulduysa da hangi gezi olduğu görünsün
      ciz();
    }

    function devam() {
      if (!tur || aciliyor) return;
      oynuyor = !azHareket();
      if (sira >= tur.duraklar.length) gec(0); else yurut();
    }

    async function baslat() {
      if (tur) return;
      baslarken();
      harita.closePopup();
      tur = turlar.get(yil);
      const vazgec = new AbortController();
      acilis = vazgec;
      sira = 0;
      vardi = false;
      oynuyor = !azHareket();
      uyari.textContent = '';
      aciliyor = true;
      kart.className = 'dy-kart';
      kart.replaceChildren();
      sayac.replaceChildren(el('b', '', yil), document.createTextNode('Harita hazırlanıyor…'));
      kutu.append(sayac);
      ciz();
      let acilan = null;
      if (!ucBozuk && navigator.onLine === false) uyari.textContent = '3D için internet gerekiyor, 2D oynatılıyor.';
      else if (!ucBozuk) {
        try {
          acilan = await window.DenDen3D.ac({ haritaKutusu: harita.getContainer(), tam: harita.dhTamEkran, signal: vazgec.signal, tur: true, merkez: tur.duraklar[0].konum });
        } catch (err) {
          if (vazgec.signal.aborted) return; // yüklenirken kapatıldı
          console.error('3D açılamadı:', err);
          ucBozuk = true;
          uyari.textContent = '3D bu cihazda açılamadı, 2D oynatılıyor.';
        }
      }
      if (vazgec.signal.aborted) return;
      gorunum = acilan || gorunum2D(harita);
      if (acilan) {
        acilan.tasininca = durdur;
        acilan.kopunca = () => {
          kapat();
          uyari.textContent = '3D görüntü kesildi. Yeniden başlatırsan 2D oynar.';
          ucBozuk = true;
        };
      } else harita.invalidateSize({ animate: false });
      aciliyor = false;
      yurut();
    }

    function kapat() {
      if (!tur) return;
      is++;
      const konumlar = tur.duraklar.map((d) => d.konum);
      tur = null;
      oynuyor = false;
      aciliyor = false;
      if (acilis) acilis.abort();
      if (gorunum) gorunum.kapat();
      gorunum = null;
      sayac.remove();
      kart.className = 'dy-kart';
      kart.replaceChildren();
      uyari.textContent = '';
      gizle(false);
      ciz();
      harita.invalidateSize({ animate: false });
      harita.fitBounds(L.latLngBounds(konumlar), { padding: [40, 40], maxZoom: 15, animate: false });
    }

    // Haritaya dokununca dursun ve gizlenen düğmeler geri gelsin
    kutu.addEventListener('click', (e) => {
      if (!tur || cubuk.contains(e.target) || e.target.closest('a, summary, button:not(.dh-ortu)')) return;
      gizle(false);
      durdur();
    }, true);
    harita.on('dragstart', () => { if (tur) durdur(); });
    // Tam ekrandan geri tuşu ya da Esc ile çıkılınca da düğmeler geri gelsin
    let sonTam = tamEkranda();
    new MutationObserver(() => {
      if (sonTam === tamEkranda()) return;
      sonTam = tamEkranda();
      if (!sonTam) gizle(false);
      ciz();
      yenidenSigdir();
    }).observe(kutu, { attributes: true, attributeFilter: ['class'] });

    ciz();
    return {
      kapat,
      // Rota animasyonu açıkken yıl düğmesi yer kaplamasın
      gorunsun: (acik) => { if (!tur) goster(cubuk, acik); },
    };
  }

  window.DenDenYil = { kur, turHazirla, yapilanlar, yillar, yilEki };
})();
