// 3D arazide rota animasyonu: rota-oynat.js ve yil-oynat.js kullanır. MapLibre (kutuphane/maplibre, sürüm 6.23.1, BSD-3) yalnızca
// ac() çağrılınca yüklenir. Uydu görüntüsü Esri'den, arazinin yüksekliği AWS'teki açık "Terrain Tiles"tan gelir.
//
//   DenDen3D.ac({ haritaKutusu, tam }) → Promise<gorunum> (açılamazsa hata verir, 2D harita geri gelir)
//     haritaKutusu : 2D haritanın kutusu; 3D açıkken gizlenir
//     tam          : 2D haritanın tam ekran aracı (harita.dhTamEkran)
//   gorunum.rotaKoy(iz) · gorunum.ciz({ km, konum, saniye, takip }) · gorunum.bitir()
//   Yıl turu (ac'a tur: true, merkez: [lat, lng] verilir; rota yalnızca çizildikçe görünür):
//     gorunum.duraga({ iz, konum, sure, bosluk }) → Promise · gorunum.izCiz({ oran, konum })
//     gorunum.genel({ noktalar, sure, bosluk }) → Promise · gorunum.dur()
//     gorunum.cerceve({ noktalar, sure, bosluk }) → Promise (ekran boyu değişince yeniden sığdırır)
//   gorunum.kapat() · gorunum.kopunca = () => {} (ekran kartı bağlantısı koparsa)
(function () {
  const KUTUPHANE = '/kutuphane/maplibre/';
  const ABARTI = 1.4;        // dağlar biraz daha belirgin görünsün
  const EGIM = 62;           // kameranın yatıklığı (derece)
  const ACILMA_SURESI = 20000;
  const KARO_BEKLEME = 8000; // görüntüler bu sürede tamamlanmazsa yine de başla
  const RENK = { arka: '#1A2626', rota: '#F3701E', iz: '#B2E50F', kenar: '#F3E9D2' };

  const azHareket = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const STIL = {
    version: 8,
    sources: {
      uydu: {
        type: 'raster',
        tiles: ['https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'],
        tileSize: 256,
        maxzoom: 17,
        attribution: 'Görüntü &copy; <a href="https://www.esri.com/" target="_blank" rel="noopener">Esri</a>, Maxar, Earthstar Geographics',
      },
      arazi: {
        type: 'raster-dem',
        tiles: ['https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png'],
        encoding: 'terrarium',
        tileSize: 256,
        maxzoom: 12, // yaklaşık 30 m; daha ayrıntılısı yalnızca indirmeyi büyütür
        attribution: 'Arazi: <a href="https://github.com/tilezen/joerd/blob/master/docs/attribution.md" target="_blank" rel="noopener">Terrain Tiles</a> (SRTM ve GMTED2010: U.S. Geological Survey; EU-DEM: Avrupa Birliği tarafından finanse edilen Copernicus verisi ve bilgileriyle üretilmiştir)',
      },
    },
    layers: [
      { id: 'zemin', type: 'background', paint: { 'background-color': RENK.arka } },
      { id: 'uydu', type: 'raster', source: 'uydu' },
    ],
    terrain: { source: 'arazi', exaggeration: ABARTI },
    sky: { 'sky-color': '#7BA7AF', 'horizon-color': '#C9DADC', 'fog-color': '#C9DADC', 'sky-horizon-blend': 0.6, 'horizon-fog-blend': 0.5, 'fog-ground-blend': 0.8 },
  };

  const cizgiVerisi = (noktalar) => ({
    type: 'Feature',
    properties: {},
    geometry: { type: 'LineString', coordinates: noktalar.map(([lat, lng]) => [lng, lat]) },
  });

  // Geçilen kısım renkli, kalanı saydam. Veri yeniden yüklenmediği için iz işaretin gerisinde kalmaz.
  const izRengi = (oran) => ['step', ['line-progress'], RENK.iz, oran >= 1 ? 1.01 : Math.max(oran, 0.00001), 'rgba(0,0,0,0)'];

  // a'dan b'ye bakış yönü (derece, kuzey 0)
  function yon(a, b) {
    const r = Math.PI / 180;
    const x = Math.sin((b[1] - a[1]) * r) * Math.cos(b[0] * r);
    const y = Math.cos(a[0] * r) * Math.sin(b[0] * r) - Math.sin(a[0] * r) * Math.cos(b[0] * r) * Math.cos((b[1] - a[1]) * r);
    return (Math.atan2(x, y) / r + 360) % 360;
  }
  // İki yön arasındaki kısa fark (-180…180)
  const yonFarki = (eski, yeni) => ((yeni - eski + 540) % 360) - 180;

  let kutuphaneSozu = null;
  function kutuphane() {
    if (!kutuphaneSozu) {
      const stil = new Promise((tamam, hata) => {
        const l = document.createElement('link');
        l.rel = 'stylesheet';
        l.href = `${KUTUPHANE}maplibre-gl.css`;
        l.onload = tamam;
        l.onerror = () => { l.remove(); hata(new Error('3D stili yüklenemedi')); };
        document.head.append(l);
      });
      kutuphaneSozu = Promise.all([import(`${KUTUPHANE}maplibre-gl.mjs`), stil]).then(([m]) => m);
      kutuphaneSozu.catch(() => { kutuphaneSozu = null; });
    }
    return kutuphaneSozu;
  }

  const sureli = (soz, ms) => {
    let zaman;
    return Promise.race([soz, new Promise((_, hata) => { zaman = setTimeout(() => hata(new Error('3D zamanında açılmadı')), ms); })])
      .finally(() => clearTimeout(zaman));
  };

  // signal: yüklenirken vazgeçilirse (AbortController) 2D harita hemen geri gelir, ac hata verir
  async function ac({ haritaKutusu, tam, iz, signal = null, tur = false, merkez = [37.1, 36.3] }) {
    const M = await sureli(kutuphane(), ACILMA_SURESI);
    if (signal && signal.aborted) throw new Error('3D kapatıldı');
    const kutu = document.createElement('div');
    kutu.className = haritaKutusu.className.split(' ').filter((s) => !s.startsWith('leaflet')).join(' ');
    kutu.setAttribute('role', 'region');
    kutu.setAttribute('aria-label', '3D rota haritası');
    haritaKutusu.after(kutu);
    haritaKutusu.style.display = 'none';

    let map = null;
    let isaret = null;
    let acik = true;
    function kapat() {
      if (!acik) return;
      acik = false;
      if (map) map.remove();
      kutu.remove();
      haritaKutusu.style.display = '';
    }

    if (signal) signal.addEventListener('abort', kapat);

    let rotaIzi = null;
    let kamera = null;      // { konum: [lat, lng], yon }; null: bir sonraki karede doğrudan yerine geçer
    let konumda = false;

    const sinir = () => rotaIzi.reduce((s, n) => s.extend([n.lng, n.lat]), new M.LngLatBounds());
    const yakinlik = () => {
      const km = rotaIzi[rotaIzi.length - 1].km;
      return Math.min(15, Math.max(13, 14.6 - 0.45 * Math.log2(Math.max(km, 0.1) / 3))) - (kutu.clientWidth < 500 ? 0.4 : 0);
    };
    const genelBakis = (sure) => map.fitBounds(sinir(), { padding: 40, pitch: 55, bearing: map.getBearing(), maxZoom: 15, duration: sure });

    const izBoya = (oran) => ['iz-parilti', 'iz'].forEach((id) => map.setPaintProperty(id, 'line-gradient', izRengi(oran)));

    function rotaKoy(yeni) {
      rotaIzi = yeni;
      kamera = null;
      konumda = false;
      map.getSource('rota').setData(cizgiVerisi(yeni.map((n) => [n.lat, n.lng])));
      izBoya(0);
      isaret.remove();
      genelBakis(0);
    }

    // takip: kamera işaretin arkasından uçsun. "Hareketi azalt" açıkken kamera kıpırdamaz, yalnızca işaret yürür.
    function ciz({ km, konum, saniye, takip }) {
      isaret.setLngLat([konum[1], konum[0]]);
      if (!konumda) {
        isaret.addTo(map);
        konumda = true;
      }
      const toplam = rotaIzi[rotaIzi.length - 1].km;
      izBoya(km / toplam);
      if (!takip || azHareket()) return;
      // Biraz ileriye bak; keskin virajda kamera savrulmasın diye yumuşat
      const ileriKm = Math.min(toplam, km + Math.max(0.25, toplam * 0.06));
      const ileri = window.DenDenOynat.izdeBul(rotaIzi, ileriKm).konum;
      const hedef = ileriKm - km > 0.05 ? yon(konum, ileri) : null;
      if (!kamera) {
        kamera = { konum, yon: hedef === null ? map.getBearing() : hedef };
      } else {
        const k = 1 - Math.exp(-saniye / 0.35);
        kamera.konum = [0, 1].map((i) => kamera.konum[i] + (konum[i] - kamera.konum[i]) * k);
        if (hedef !== null) kamera.yon += yonFarki(kamera.yon, hedef) * (1 - Math.exp(-saniye / 1.4));
      }
      map.jumpTo({ center: [kamera.konum[1], kamera.konum[0]], bearing: kamera.yon, pitch: EGIM, zoom: yakinlik() });
    }

    // ---------- Yıl turu ----------
    // Yerine varınca ve görüntüler gelince (en fazla "karoBekle" ms beklenir) biter
    async function git(noktalar, ayar, sure, bosluk, karoBekle = 3000) {
      const s = noktalar.reduce((t, n) => t.extend([n[1], n[0]]), new M.LngLatBounds());
      await new Promise((tamam) => {
        map.once('moveend', tamam);
        setTimeout(tamam, sure * 1000 + 1000);
        map.fitBounds(s, { bearing: 0, padding: bosluk, duration: sure * 1000, ...ayar });
      });
      if (!acik) return;
      await Promise.race([new Promise((tamam) => map.once('idle', tamam)), new Promise((tamam) => setTimeout(tamam, karoBekle))]);
    }
    function duraga({ iz: yeni, konum, sure, bosluk }) {
      map.getSource('rota').setData(cizgiVerisi(yeni ? yeni.map((n) => [n.lat, n.lng]) : []));
      izBoya(0);
      isaret.setLngLat([konum[1], konum[0]]).addTo(map);
      return git(yeni ? yeni.map((n) => [n.lat, n.lng]) : [konum], { pitch: 55, maxZoom: yeni ? 14.5 : 13 }, sure, bosluk);
    }
    // Özet: gidilen yerler birer nokta olarak kalır
    let noktaIsaretleri = [];
    const noktalariSil = () => { noktaIsaretleri.forEach((n) => n.remove()); noktaIsaretleri = []; };
    function genel({ noktalar, sure, bosluk }) {
      isaret.remove();
      izBoya(0);
      noktalariSil();
      noktaIsaretleri = noktalar.map(([lat, lng]) => {
        const n = document.createElement('div');
        n.className = 'dh-konum-noktasi';
        return new M.Marker({ element: n }).setLngLat([lng, lat]).addTo(map);
      });
      return git(noktalar, { pitch: 20, maxZoom: 11 }, sure, bosluk, 8000);
    }

    const gorunum = {
      duraga(ayar) { noktalariSil(); return duraga(ayar); },
      izCiz({ oran, konum }) { isaret.setLngLat([konum[1], konum[0]]); izBoya(oran); },
      genel,
      cerceve: ({ noktalar, sure, bosluk }) => git(noktalar, { maxZoom: noktalar.length > 1 ? 14.5 : 13 }, sure, bosluk),
      dur: () => map.stop(),
      rotaKoy,
      ciz,
      kapat,
      kopunca: null,
      kameraSifirla() { kamera = null; },
      // Rota bitince geri çekilip tamamını göster
      bitir() {
        kamera = null;
        if (!azHareket()) genelBakis(2500);
      },
      tasininca: null, // kullanıcı haritayı eliyle çevirdi/kaydırdı
    };

    try {
      map = new M.Map({
        container: kutu,
        style: STIL,
        center: [merkez[1], merkez[0]],
        zoom: 9,
        maxPitch: 75,
        maxZoom: 17,
        scrollZoom: false,
        attributionControl: { compact: true },
        locale: {
          'NavigationControl.ZoomIn': 'Yakınlaş',
          'NavigationControl.ZoomOut': 'Uzaklaş',
          'NavigationControl.ResetBearing': 'Kuzeye çevir',
          'AttributionControl.ToggleAttribution': 'Kaynaklar',
          'Map.Title': '3D rota haritası',
        },
      });
      map.addControl(new M.NavigationControl({ visualizePitch: true }));
      if (tam) {
        let arac = null;
        map.addControl({
          onAdd() {
            arac = document.createElement('div');
            arac.className = 'maplibregl-ctrl leaflet-bar leaflet-control';
            tam.dugmeOlustur(arac);
            return arac;
          },
          onRemove() { arac.remove(); },
        });
        // Fare tekerleği sayfayı kaydırsın; yalnızca tam ekranda yakınlaştırsın
        map.on('resize', () => (tam.acikMi() ? map.scrollZoom.enable() : map.scrollZoom.disable()));
        if (tam.acikMi()) map.scrollZoom.enable();
      }
      map.on('error', (e) => console.warn('3D harita:', e.error && e.error.message)); // tek tük karo hatası oynatmayı durdurmaz
      map.on('webglcontextlost', () => { if (acik && gorunum.kopunca) gorunum.kopunca(); });
      for (const olay of ['dragstart', 'rotatestart', 'pitchstart', 'zoomstart']) {
        map.on(olay, (e) => { if (e.originalEvent && gorunum.tasininca) gorunum.tasininca(); });
      }
      const nokta = document.createElement('div');
      nokta.className = 'dh-konum-noktasi';
      Object.assign(nokta.style, { width: '20px', height: '20px', boxShadow: `0 0 14px 4px ${RENK.iz}` });
      isaret = new M.Marker({ element: nokta, opacityWhenCovered: '0.5' });

      await sureli(new Promise((tamam) => map.once('style.load', tamam)), ACILMA_SURESI);
      const bos = cizgiVerisi([]);
      map.addSource('rota', { type: 'geojson', data: bos, tolerance: 0.1, lineMetrics: true });
      const katman = (id, source, renk, kalinlik, ek = {}) => map.addLayer({
        id, source, type: 'line',
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': renk, 'line-width': kalinlik, ...ek },
      });
      katman('rota-golge', 'rota', RENK.arka, 8, { 'line-opacity': 0.7 });
      katman('rota', 'rota', RENK.rota, 4);
      katman('iz-parilti', 'rota', RENK.iz, 18, { 'line-gradient': izRengi(0), 'line-opacity': 0.4, 'line-blur': 8 });
      katman('iz', 'rota', RENK.iz, 6, { 'line-gradient': izRengi(0) });
      if (tur) ['rota-golge', 'rota'].forEach((id) => map.setLayoutProperty(id, 'visibility', 'none'));
      if (iz) rotaKoy(iz);
      await Promise.race([new Promise((tamam) => map.once('idle', tamam)), new Promise((tamam) => setTimeout(tamam, KARO_BEKLEME))]);
      // Dar ekranda kaynak yazısı haritayı kapatmasın; (i) düğmesiyle açılır
      const kaynak = kutu.querySelector('.maplibregl-ctrl-attrib');
      if (kaynak && kutu.clientWidth < 640) {
        kaynak.classList.remove('maplibregl-compact-show');
        kaynak.removeAttribute('open');
      }
      if (!acik) throw new Error('3D kapatıldı');
      return gorunum;
    } catch (err) {
      kapat();
      throw err;
    }
  }

  window.DenDen3D = { ac, yon, yonFarki };
})();
