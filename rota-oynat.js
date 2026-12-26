// Rota animasyonu: faaliyet-detay.html kullanır (harita.js'ten sonra yüklenir).
//
//   DenDenOynat.kur({ kutu, harita, rotalar }) → haritanın altına oynatma çubuğu ekler
//     kutu    : haritayı saran (tam ekran olan) kutu
//     harita  : DenDenHarita.kur'un döndürdüğü Leaflet haritası
//     rotalar : [{ ad, noktalar, profil }] · profil: DenDenHarita.profilCiz'in döndürdüğü nesne ya da false
//
// Hiçbir zaman kendiliğinden oynamaz, düğmeye basılması gerekir. "Hareketi azalt" açıksa harita da
// işareti kayarak değil, atlayarak izler.
(function () {
  const RENK = { iz: '#B2E50F', kenar: '#F3E9D2' };
  const HIZLAR = [1, 2, 4];
  // 1x süresi: kısa rota çok hızlı, uzun rota çok yavaş geçmesin
  const sure = (km) => 20 + km * 2; // sn

  const azHareket = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // Noktalar → [{ km, lat, lng }] (km: baştan buraya kadar)
  function izCikar(noktalar) {
    const H = window.DenDenHarita;
    const iz = [];
    for (const p of (noktalar || []).map(H.noktaLatLng).filter(Boolean)) {
      const onceki = iz[iz.length - 1];
      const km = onceki ? onceki.km + H.km([[onceki.lat, onceki.lng], p]) : 0;
      iz.push({ km, lat: p[0], lng: p[1] });
    }
    return iz;
  }

  // Baştan "km" kadar gidilince: { konum: [lat, lng], gecilen: [[lat, lng], …] } (iki nokta arası doğrusal)
  function izdeBul(iz, km) {
    let a = 0;
    let b = iz.length - 1;
    while (b - a > 1) {
      const m = (a + b) >> 1;
      if (iz[m].km <= km) a = m; else b = m;
    }
    const fark = iz[b].km - iz[a].km;
    const t = fark > 0 ? Math.min(1, Math.max(0, (km - iz[a].km) / fark)) : 0;
    const konum = [iz[a].lat + (iz[b].lat - iz[a].lat) * t, iz[a].lng + (iz[b].lng - iz[a].lng) * t];
    return { konum, gecilen: [...iz.slice(0, a + 1).map((n) => [n.lat, n.lng]), konum] };
  }

  function el(etiket, sinif, metin) {
    const e = document.createElement(etiket);
    if (sinif) e.className = sinif;
    if (metin !== undefined) e.textContent = metin;
    return e;
  }

  function kur({ kutu, harita, rotalar }) {
    const L = window.L;
    const H = window.DenDenHarita;
    if (!harita || !L) return;
    const liste = rotalar
      .map((r) => ({ ...r, iz: izCikar(r.noktalar) }))
      .filter((r) => r.iz.length >= 2 && r.iz[r.iz.length - 1].km > 0);
    if (!liste.length) return;

    let rota = liste[0];
    let km = 0;
    let hiz = 1;
    let kare = 0;          // requestAnimationFrame no'su; 0: durdu
    let sonZaman = 0;
    let basladi = false;
    let takip = true;      // kullanıcı haritayı kaydırırsa bırakılır
    const toplam = () => rota.iz[rota.iz.length - 1].km;

    // Haritadaki parlayan iz ve yürüyen işaret (işaret, başlangıç simgesinin de üstünde: markerPane 600, popupPane 700)
    const ust = harita.createPane('dh-oynat');
    ust.style.zIndex = '640';
    ust.style.pointerEvents = 'none';
    const parilti = L.polyline([], { color: RENK.iz, weight: 14, opacity: 0.35, interactive: false });
    const cizgi = L.polyline([], { color: RENK.iz, weight: 5, opacity: 1, interactive: false });
    const isaret = L.circleMarker([0, 0], { pane: 'dh-oynat', radius: 8, color: RENK.kenar, weight: 3, fillColor: RENK.iz, fillOpacity: 1, interactive: false });
    const katman = L.layerGroup([parilti, cizgi, isaret]);

    // Çubuk: telefondaki "dokun" örtüsünün (z 1100) üstünde kalır; tam ekranda altta durur (dh-arac-serit)
    const cubuk = el('div', 'dh-arac-serit relative z-[1101] bg-card p-3 flex flex-wrap items-center gap-2');
    cubuk.setAttribute('role', 'group');
    cubuk.setAttribute('aria-label', 'Rota animasyonu');
    const dugme = (sinif, metin) => {
      const d = el('button', `${sinif} min-h-[44px] text-sm font-semibold rounded-lg px-3 transition`, metin);
      d.type = 'button';
      return d;
    };
    const oynatD = dugme('bg-accent text-bg hover:opacity-90', 'Rotayı oynat');
    const bastanD = dugme('border border-accent/50 text-accent hover:bg-accent/10 disabled:opacity-40', 'Baştan başlat');
    bastanD.disabled = true;
    const hizKutusu = el('div', 'flex gap-1');
    hizKutusu.setAttribute('role', 'group');
    hizKutusu.setAttribute('aria-label', 'Hız');
    const hizDugmeleri = HIZLAR.map((h) => {
      const d = dugme('min-w-[44px] border border-white/15 text-text aria-pressed:bg-heading aria-pressed:text-bg', `${h}x`);
      d.setAttribute('aria-pressed', String(h === hiz));
      d.addEventListener('click', () => {
        hiz = h;
        hizDugmeleri.forEach((x) => x.setAttribute('aria-pressed', String(x === d)));
      });
      return d;
    });
    hizKutusu.append(...hizDugmeleri);
    const durum = el('span', 'text-highlight text-sm font-semibold tabular-nums');

    // Rota ekranda çok küçükse (ör. uzak iki rota aynı haritada) ya da görünmüyorsa yaklaş;
    // kullanıcı zaten yaklaşmışsa dokunma.
    function yaklas() {
      const sinir = L.latLngBounds(rota.iz.map((n) => [n.lat, n.lng]));
      const ayar = { padding: [40, 40], maxZoom: 16, animate: !azHareket() };
      const uygun = Math.min(ayar.maxZoom, harita.getBoundsZoom(sinir, false, L.point(80, 80)));
      if (harita.getZoom() < uygun - 1 || !harita.getBounds().intersects(sinir)) harita.fitBounds(sinir, ayar);
    }

    // Oynarken telefondaki örtü saydamlaşır (yine dokununca kalkar), animasyonu karartmasın
    function ortuSaydam(saydam) {
      const ortu = kutu.querySelector('.dh-ortu');
      if (ortu) Object.assign(ortu.style, saydam ? { background: 'transparent', color: 'transparent' } : { background: '', color: '' });
    }

    function yaziGuncelle() {
      ortuSaydam(Boolean(kare));
      oynatD.textContent = kare ? 'Durdur' : !basladi ? 'Rotayı oynat' : km >= toplam() ? 'Tekrar oynat' : 'Devam et';
      bastanD.disabled = !basladi;
    }

    function ciz() {
      const { konum, gecilen } = izdeBul(rota.iz, km);
      parilti.setLatLngs(gecilen);
      cizgi.setLatLngs(gecilen);
      isaret.setLatLng(konum);
      if (!harita.hasLayer(katman)) katman.addTo(harita);
      if (kare && takip && !harita.getBounds().pad(-0.1).contains(konum)) harita.panTo(konum, { animate: !azHareket() });
      const yukseklik = rota.profil ? rota.profil.oynat(km, Boolean(kare)) : null;
      durum.textContent = [`${H.kmYaz(km)} / ${H.kmYaz(toplam())}`, yukseklik === null ? '' : H.mYaz(yukseklik)].filter(Boolean).join(' · ');
    }

    function adim(zaman) {
      // Sekme arkada kalınca zaman sıçramasın
      const gecen = Math.min(100, Math.max(0, zaman - sonZaman)) / 1000;
      sonZaman = zaman;
      km = Math.min(toplam(), km + (gecen * hiz * toplam()) / sure(toplam()));
      kare = km < toplam() ? requestAnimationFrame(adim) : 0;
      ciz();
      if (!kare) yaziGuncelle();
    }

    function oynat() {
      if (kare) return;
      if (km >= toplam()) km = 0;
      if (km === 0) {
        takip = true;
        yaklas();
      }
      basladi = true;
      sonZaman = performance.now();
      kare = requestAnimationFrame(adim);
      harita.closePopup();
      ciz();
      yaziGuncelle();
    }

    function durdur() {
      cancelAnimationFrame(kare);
      kare = 0;
      if (basladi) ciz();
      yaziGuncelle();
    }

    function sifirla() {
      durdur();
      if (rota.profil) rota.profil.oynat(null);
      harita.removeLayer(katman);
      km = 0;
      basladi = false;
      durum.textContent = '';
      yaziGuncelle();
    }

    oynatD.addEventListener('click', () => (kare ? durdur() : oynat()));
    bastanD.addEventListener('click', () => {
      durdur();
      km = 0;
      oynat();
    });
    harita.on('dragstart', () => { takip = false; });
    // Telefon döndürülünce grafikteki nokta yerinde kalsın
    window.addEventListener('resize', () => { if (basladi && !kare) ciz(); });

    if (liste.length > 1) {
      const secim = el('select', 'min-h-[44px] w-full sm:w-auto max-w-full bg-bg text-text text-sm rounded-lg px-3 border border-white/15');
      secim.setAttribute('aria-label', 'Oynatılacak rota');
      liste.forEach((r, i) => {
        const o = el('option', '', r.ad);
        o.value = String(i);
        secim.append(o);
      });
      secim.addEventListener('change', () => {
        sifirla();
        rota = liste[Number(secim.value)];
      });
      cubuk.append(secim);
    }
    cubuk.append(oynatD, bastanD, hizKutusu, durum);
    kutu.append(cubuk);
  }

  window.DenDenOynat = { kur, izCikar, izdeBul, sure };
})();
