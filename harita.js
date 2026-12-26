// DenDen haritası (Leaflet 1.9.4): faaliyetler.html ve faaliyet-detay.html kullanır.
//
//   DenDenHarita.kur(kutu, secenekler) → Promise<harita | null>
//     secenekler.yerler / rotalar  : verilmezse data/yerler.json ve data/rotalar.json okunur
//     secenekler.kategoriSeridi    : alt kenarda kategori çipleri
//     secenekler.tamEkranKutusu    : tam ekranda ekranı kaplayacak kutu (varsayılan: harita kutusu)
//     secenekler.ortu              : telefondaki "dokun" örtüsü; harita ekrandan çıkınca geri gelir
//     secenekler.faaliyetLinki     : rota penceresinde "Faaliyete git →" (varsayılan: açık; faaliyet
//                                    data/faaliyetler.json'da yoksa — silinmiş, kısa adı değişmiş — gösterilmez)
//   Rotalara yakın su noktaları (data/su-noktalari.json; scripts/su-noktalari.mjs yazar) varsa
//   sol altta açılıp kapanan "Su noktaları" katmanı çıkar; başlangıçta kapalıdır.
//     secenekler.rotaUclari        : true ise rotaların başına ve sonuna "Başlangıç" / "Bitiş" yazılır
//     secenekler.zeminYok          : (yok) => …; harita görüntüsü gelmeyince (internet yok) true, gelince false
//     secenekler.rotaOynat         : (rota) => …; verilirse rota penceresine "Rotayı oynat" düğmesi konur
//   DenDenHarita.veri()  → Promise<{ yerler, rotalar }>
//   DenDenHarita.km(noktalar) → rota uzunluğu (km, haversine; noktalar [lat, lng] ya da [lat, lng, yükseklik])
//   DenDenHarita.temelHarita(kutu) → Promise<{ L, harita }>: altlıklı boş harita (yönetim paneli)
(function () {
  const LEAFLET = '/kutuphane/leaflet/'; // 1.9.4; sitenin içinde, harita internetsiz de açılsın

  const RENK = { bg: '#1A2626', card: '#2C3E3E', text: '#C1AB85', heading: '#7BA7AF', krem: '#F3E9D2', accent: '#F3701E', highlight: '#B2E50F' };

  const svg = (d) => `<svg xmlns="http://www.w3.org/2000/svg" fill="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;

  // İkonlar: ilk dördü faaliyetler.html'deki ETIKET_META'dan, son ikisi eski haritanın CATEGORIES'inden
  const KATEGORILER = [
    { key: 'kamp', ad: 'Kamp', icon: svg('M5 19h4v-2h2v2h2v-2h2v2h4v-2h2v2h2v2H1v-2h2v-2h2v2Zm2-2H5v-3h2v3Zm6 0h-2v-2h2v2Zm6 0h-2v-3h2v3ZM9 14H7v-3h2v3Zm8 0h-2v-3h2v3Zm-6-3H9V8h2v3Zm4 0h-2V8h2v3Zm-2-3h-2V5h2v3Zm-2-3H9V3h2v2Zm4 0h-2V3h2v2Z') },
    { key: 'yürüyüş', ad: 'Yürüyüş', icon: svg('M18 23H10V21H12V19H14V21H16V17H18V23ZM10 15H12V19H10V17H6V15H8V13H4V11H10V15ZM20 17H18V15H20V17ZM14 15H12V13H14V15ZM22 15H20V13H18V11H20V7H22V15ZM4 7H8V9H4V11H2V3H4V7ZM18 11H16V9H18V11ZM16 9H14V3H16V9ZM12 7H10V5H12V7ZM14 3H4V1H14V3Z') },
    { key: 'yüzme', ad: 'Yüzme', icon: svg('M18 19h-6v-2h6v2ZM4 9h2v2H4v2h2v2H4v2H2V7h2v2Zm8 8h-2v-2h2v2Zm8 0h-2v-2h2v2Zm-10-2H8v-2h2v2Zm12 0h-2V9h2v6ZM8 13H6v-2h2v2Zm9-1h-2v-2h2v2Zm-7-1H8V9h2v2Zm2-2h-2V7h2v2Zm8 0h-2V7h2v2Zm-2-2h-6V5h6v2Z') },
    { key: 'mangal', ad: 'Mangal', icon: svg('M13 16h2v4h2v2H7v-2h2v-4h2v-2h2v2Zm-6 4H5v-2h2v2Zm12 0h-2v-2h2v2ZM5 18H3v-8h2v8Zm16 0h-2v-6h2v6Zm-6-6h-2v-2h2v2Zm4 0h-2v-2h2v2ZM7 10H5V8h2v2Zm6 0h-2V6h2v4Zm4 0h-2V8h2v2ZM9 8H7V6h2v2Zm2-2H9V2h2v4Z') },
    { key: 'gidilecek', ad: 'Gidilecek', icon: svg('M5 20h3v2H3v-6h2v4Zm16 2h-5v-2h3v-4h2v6Zm-11-2H8v-2h2v2Zm6 0h-2v-2h2v2Zm-2-2h-4v-2h4v2Zm-7-2H5v-3h2v3Zm12 0h-2v-3h2v3ZM5 13H3v-2h2v2Zm16 0h-2v-2h2v2ZM9 9H3v2H1V7h8v2Zm14 2h-2V9h-6V7h8v4ZM11 7H9V3h2v4Zm4 0h-2V3h2v4Zm-2-4h-2V1h2v2Z') },
    { key: 'diğer', ad: 'Diğer', icon: svg('M13 23h-2v-2h2v2Zm-2-2H9v-2h2v2Zm4 0h-2v-2h2v2Zm-6-2H7v-2h2v2Zm8 0h-2v-2h2v2ZM7 17H5v-3h2v3Zm12 0h-2v-3h2v3ZM5 14H3V6h2v8Zm9 0h-4v-2h4v2Zm7 0h-2V6h2v8Zm-11-2H8V8h2v4Zm6 0h-2V8h2v4Zm-2-4h-4V6h4v2ZM7 6H5V4h2v2Zm12 0h-2V4h2v2Zm-2-2H7V2h10v2Z') },
  ];
  const kategori = (key) => KATEGORILER.find((k) => k.key === key) || KATEGORILER[KATEGORILER.length - 1];

  const IKON = {
    konum: svg('M11 1h2v4h-2zM11 19h2v4h-2zM1 11h4v2H1zM19 11h4v2h-4zM9 5h6v2H9zM9 17h6v2H9zM5 9h2v6H5zM17 9h2v6h-2zM7 7h2v2H7zM15 7h2v2h-2zM7 15h2v2H7zM15 15h2v2h-2zM10 10h4v4h-4z'),
    tamEkran: svg('M3 3h7v2H5v5H3V3Zm11 0h7v7h-2V5h-5V3ZM3 14h2v5h5v2H3v-7Zm16 0h2v7h-7v-2h5v-5Z'),
    su: svg('M11 2h2v3h-2zM9 5h2v3H9zM13 5h2v3h-2zM7 8h2v3H7zM15 8h2v3h-2zM5 11h2v6H5zM17 11h2v6h-2zM7 17h2v3H7zM15 17h2v3h-2zM9 20h6v2H9zM9 14h2v3H9z'),
    kucult: svg('M8 3h2v7H3V8h5V3Zm6 0h2v5h5v2h-7V3ZM3 14h7v7H8v-5H3v-2Zm11 0h7v2h-5v5h-2v-7Z'),
  };

  // ---------- Yardımcılar ----------

  const kacis = (metin) => String(metin == null ? '' : metin)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');

  function haversine([lat1, lng1], [lat2, lng2]) {
    const R = 6371;
    const r = Math.PI / 180;
    const dLat = (lat2 - lat1) * r;
    const dLng = (lng2 - lng1) * r;
    const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * r) * Math.cos(lat2 * r) * Math.sin(dLng / 2) ** 2;
    return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  }

  // Rota noktası [lat, lng] ya da [lat, lng, yükseklik] olabilir; çizim ve mesafe için yalnızca [lat, lng].
  // Geçersiz noktada null döner.
  function noktaLatLng(nokta) {
    if (!Array.isArray(nokta) || nokta.length < 2) return null;
    const lat = Number(nokta[0]);
    const lng = Number(nokta[1]);
    return Number.isFinite(lat) && Number.isFinite(lng) ? [lat, lng] : null;
  }

  const temizNoktalar = (noktalar) => (Array.isArray(noktalar) ? noktalar : []).map(noktaLatLng).filter(Boolean);

  // Yatay uzunluk (km); yükseklik farkı hesaba katılmaz.
  function km(noktalar) {
    const n = temizNoktalar(noktalar);
    let toplam = 0;
    for (let i = 1; i < n.length; i++) toplam += haversine(n[i - 1], n[i]);
    return toplam;
  }

  const kmYaz = (n) => n.toLocaleString('tr-TR', { minimumFractionDigits: 1, maximumFractionDigits: 1 }) + ' km';
  const mYaz = (n) => Math.round(n).toLocaleString('tr-TR') + ' m';

  // ---------- Yükseklik ----------

  const YUKSEKLIK_ESIGI = 5; // m: bundan küçük dalgalanmalar tırmanış/inişe sayılmaz

  const yukseklikVar = (nokta) => Array.isArray(nokta) && nokta.length >= 3 && Number.isFinite(Number(nokta[2]));

  // Mesafe–yükseklik profili: [{ km, yukseklik, lat, lng }] (mesafe tüm noktalar üzerinden birikir;
  // yalnızca yüksekliği olan noktalar listeye girer).
  function profilVerisi(noktalar) {
    const sonuc = [];
    let toplam = 0;
    let onceki = null;
    for (const nokta of Array.isArray(noktalar) ? noktalar : []) {
      const ll = noktaLatLng(nokta);
      if (!ll) continue;
      if (onceki) toplam += haversine(onceki, ll);
      onceki = ll;
      if (yukseklikVar(nokta)) sonuc.push({ km: toplam, yukseklik: Number(nokta[2]), lat: ll[0], lng: ll[1] });
    }
    return sonuc;
  }

  // { tirmanis, inis, enYuksek, enAlcak } ya da yükseklikli nokta 2'den azsa null.
  // Tırmanış/iniş: son sayılan yükseklikten en az 5 m ayrılınca sayılır (GPS/DEM gürültüsü birikmez).
  function yukseklikOzeti(noktalar) {
    const y = (Array.isArray(noktalar) ? noktalar : []).filter(yukseklikVar).map((p) => Number(p[2]));
    if (y.length < 2) return null;
    let tirmanis = 0;
    let inis = 0;
    let referans = y[0];
    for (const e of y) {
      if (e - referans >= YUKSEKLIK_ESIGI) {
        tirmanis += e - referans;
        referans = e;
      } else if (referans - e >= YUKSEKLIK_ESIGI) {
        inis += referans - e;
        referans = e;
      }
    }
    return { tirmanis, inis, enYuksek: Math.max(...y), enAlcak: Math.min(...y) };
  }

  // ---------- GPX indir ----------

  const xmlKacis = (metin) => String(metin == null ? '' : metin)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

  function gpxOlustur(rota) {
    const ad = xmlKacis(rota.ad || rota.id || 'Rota');
    const noktalar = (Array.isArray(rota.noktalar) ? rota.noktalar : []).map((p) => {
      const ll = noktaLatLng(p);
      if (!ll) return '';
      const ele = yukseklikVar(p) ? `<ele>${Number(p[2])}</ele>` : '';
      return `      <trkpt lat="${ll[0]}" lon="${ll[1]}">${ele}</trkpt>`;
    }).filter(Boolean);
    return [
      '<?xml version="1.0" encoding="UTF-8"?>',
      '<gpx version="1.1" creator="DenDen" xmlns="http://www.topografix.com/GPX/1/1">',
      `  <metadata><name>${ad}</name></metadata>`,
      `  <trk>`,
      `    <name>${ad}</name>`,
      '    <trkseg>',
      ...noktalar,
      '    </trkseg>',
      '  </trk>',
      '</gpx>',
      ''
    ].join('\n');
  }

  function gpxIndir(rota) {
    const blob = new Blob([gpxOlustur(rota)], { type: 'application/gpx+xml' });
    const adres = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = adres;
    a.download = `${String(rota.id || 'rota').replace(/[^a-z0-9-]+/gi, '-') || 'rota'}.gpx`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(adres), 10000);
  }

  // Rota penceresi ve faaliyet sayfası için kısa özet: "5,1 km · ↑ 120 m · en yüksek 446 m"
  function rotaOzetParcalari(noktalar, { inis = false } = {}) {
    const parcalar = [kmYaz(km(noktalar))];
    const o = yukseklikOzeti(noktalar);
    if (o) {
      parcalar.push(`↑ ${mYaz(o.tirmanis)}`);
      if (inis) parcalar.push(`↓ ${mYaz(o.inis)}`);
      parcalar.push(`en yüksek ${mYaz(o.enYuksek)}`);
    }
    return parcalar;
  }

  let veriSozu = null;
  // data/faaliyetler.json'daki id'ler: rotanın bağlı faaliyeti hâlâ var mı?
  let faaliyetSozu = null;
  function faaliyetIdleri() {
    if (!faaliyetSozu) {
      faaliyetSozu = fetch('data/faaliyetler.json')
        .then((c) => {
          if (!c.ok) throw new Error('data/faaliyetler.json: ' + c.status);
          return c.json();
        })
        .then((liste) => new Set((Array.isArray(liste) ? liste : []).map((f) => f && f.id).filter(Boolean)));
      faaliyetSozu.catch(() => { faaliyetSozu = null; });
    }
    return faaliyetSozu;
  }

  function veri() {
    if (!veriSozu) {
      const oku = (yol) => fetch(yol).then((c) => {
        if (!c.ok) throw new Error(`${yol}: ${c.status}`);
        return c.json();
      });
      veriSozu = Promise.all([oku('data/yerler.json'), oku('data/rotalar.json')])
        .then(([yerler, rotalar]) => ({ yerler, rotalar }));
      veriSozu.catch(() => { veriSozu = null; });
    }
    return veriSozu;
  }

  // Su noktaları isteğe bağlıdır: dosya yoksa ya da okunamazsa katman çıkmaz, harita çalışır.
  function suNoktalari() {
    return fetch('data/su-noktalari.json')
      .then((c) => {
        if (!c.ok) throw new Error('data/su-noktalari.json: ' + c.status);
        return c.json();
      })
      .then((v) => (Array.isArray(v.noktalar) ? v.noktalar : []).filter((n) => Number.isFinite(n.lat) && Number.isFinite(n.lng)))
      .catch((hata) => {
        console.warn('Su noktaları okunamadı:', hata);
        return [];
      });
  }

  let leafletSozu = null;
  function leafletYukle() {
    if (window.L && window.L.map) return Promise.resolve(window.L);
    if (!leafletSozu) {
      leafletSozu = new Promise((tamam, hata) => {
        const css = document.createElement('link');
        css.rel = 'stylesheet';
        css.href = LEAFLET + 'leaflet.min.css';
        document.head.appendChild(css);

        const js = document.createElement('script');
        js.src = LEAFLET + 'leaflet.min.js';
        js.onload = () => (window.L ? tamam(window.L) : hata(new Error('Leaflet yüklenemedi')));
        js.onerror = () => hata(new Error('Leaflet yüklenemedi'));
        document.head.appendChild(js);
      });
      leafletSozu.catch(() => { leafletSozu = null; });
    }
    return leafletSozu;
  }

  // ---------- Stil ----------

  // Haritayı ve onu saran kutuyu (örtü, şerit, araçlar) kendi yığın bağlamına alır.
  function kapsa(...kutular) {
    kutular.forEach((k) => { if (k) k.classList.add('dh-kapsayici'); });
  }

  function stilEkle() {
    if (document.getElementById('denden-harita-stil')) return;
    const stil = document.createElement('style');
    stil.id = 'denden-harita-stil';
    stil.textContent = `
      /* Tailwind'in temel stilleri (img max-width, button/svg sıfırlamaları) Leaflet'i bozmasın */
      .dh-harita.leaflet-container { background: ${RENK.bg}; font: 13px/1.4 system-ui, -apple-system, "Segoe UI", sans-serif; }
      .dh-harita.leaflet-container img,
      .dh-harita.leaflet-container svg { max-width: none !important; max-height: none !important; }
      .dh-harita .leaflet-control-zoom a,
      .dh-harita .leaflet-bar a { box-sizing: content-box; }
      .dh-harita .leaflet-control-attribution { font-size: 10px; background: rgba(26,38,38,0.75); color: ${RENK.text}; }
      .dh-harita .leaflet-control-attribution a { color: ${RENK.heading}; }

      .leaflet-control .dh-dugme { display: flex !important; align-items: center; justify-content: center; width: 30px; height: 30px;
        background: #fff; color: #222; cursor: pointer; padding: 0; border: 0; }
      .leaflet-control .dh-dugme + .dh-dugme { border-top: 1px solid #ccc; }
      .leaflet-control .dh-dugme:hover { background: #f4f4f4; }
      .leaflet-control .dh-dugme svg { width: 18px; height: 18px; display: block; }
      .leaflet-control .dh-dugme.dh-bekliyor { opacity: 0.5; cursor: progress; }

      .dh-altlik { display: flex; border-radius: 999px; overflow: hidden; background: rgba(26,38,38,0.85);
        border: 1px solid rgba(255,255,255,0.15); box-shadow: 0 1px 4px rgba(0,0,0,0.4); }
      .dh-altlik button { border: 0; background: transparent; color: ${RENK.text}; font: 600 12px/1 system-ui, sans-serif;
        padding: 7px 11px; cursor: pointer; }
      .dh-altlik button[aria-pressed="true"] { background: ${RENK.heading}; color: #172525; }

      .dh-isaret { width: 30px; height: 30px; border-radius: 50%; display: flex; align-items: center; justify-content: center;
        background: ${RENK.bg}; color: ${RENK.krem}; border: 2px solid ${RENK.accent}; box-shadow: 0 1px 4px rgba(0,0,0,0.6); box-sizing: border-box; }
      .dh-isaret.dh-rota-basi { background: ${RENK.accent}; color: #172525; border-color: ${RENK.krem}; }
      .dh-isaret svg { width: 16px; height: 16px; display: block; }
      .dh-isaret.dh-su { background: ${RENK.heading}; color: #172525; border-color: ${RENK.krem}; }
      .leaflet-control.dh-su-kontrol { pointer-events: none; }
      .dh-su-kontrol > * { pointer-events: auto; }
      /* Telefonda açık pencerenin düğmeleri harita düğmelerinin altında kalmasın */
      @media (max-width: 640px) { .dh-pencere-acik .leaflet-top, .dh-pencere-acik .dh-su-kontrol { visibility: hidden; } .dh-pencere-acik .dh-su-kontrol > * { pointer-events: none; } }
      .dh-su-kontrol.dh-dar p { margin-left: 42px; } /* sol üstteki düğmeleri örtmesin */
      .dh-su-kontrol button { display: inline-flex; align-items: center; gap: 5px; min-height: 36px; padding: 0 12px; cursor: pointer;
        border: 1px solid rgba(255,255,255,0.15); border-radius: 999px; background: rgba(26,38,38,0.85); color: ${RENK.text};
        font: 600 12px/1 system-ui, sans-serif; box-shadow: 0 1px 4px rgba(0,0,0,0.4); }
      .dh-su-kontrol button[aria-pressed="true"] { background: ${RENK.heading}; color: #172525; }
      .dh-su-kontrol button svg { width: 14px; height: 14px; display: block; }
      .dh-su-kontrol p { max-width: 212px; margin: 0 0 6px; padding: 6px 9px; border-radius: 8px; background: rgba(26,38,38,0.92); color: ${RENK.krem}; font-size: 11px; line-height: 1.35; }
      .dh-su-kontrol p[hidden] { display: none; }
      .dh-harita .leaflet-tooltip.dh-uc { padding: 2px 7px; border: 0; border-radius: 6px; background: rgba(26,38,38,0.88); color: ${RENK.krem}; font-size: 12px; font-weight: 600; box-shadow: none; }
      .dh-harita .leaflet-tooltip.dh-uc::before { display: none; }
      .dh-konum-noktasi { width: 16px; height: 16px; border-radius: 50%; background: ${RENK.highlight};
        border: 3px solid #fff; box-shadow: 0 0 0 2px rgba(0,0,0,0.35); box-sizing: border-box; }

      .dh-harita .leaflet-popup-content-wrapper, .dh-harita .leaflet-popup-tip { background: ${RENK.card}; color: ${RENK.text};
        box-shadow: 0 3px 14px rgba(0,0,0,0.5); }
      .dh-harita .leaflet-popup-content-wrapper { border-radius: 12px; border: 1px solid rgba(178,229,15,0.25); }
      .dh-harita .leaflet-popup-content { margin: 12px 14px; font-size: 13px; line-height: 1.45; }
      .dh-harita a.leaflet-popup-close-button { color: ${RENK.text}; }
      .dh-harita a.leaflet-popup-close-button:hover { color: ${RENK.accent}; }
      .dh-pencere h4 { margin: 0 18px 6px 0; color: ${RENK.heading}; font-size: 15px; font-weight: 700; line-height: 1.3; }
      .dh-ust { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; margin-bottom: 6px; }
      .dh-rozet { display: inline-flex; align-items: center; gap: 4px; background: ${RENK.heading}; color: #172525;
        font-size: 11px; font-weight: 600; padding: 2px 8px; border-radius: 999px; }
      .dh-rozet svg { width: 12px; height: 12px; display: block; }
      .dh-km { color: ${RENK.highlight}; font-size: 12px; font-weight: 600; }
      .dh-pencere .dh-aciklama { margin: 0; white-space: pre-line; max-height: 9.5em; overflow-y: auto; }
      .dh-baglanti { display: inline-block; margin-top: 8px; color: ${RENK.accent} !important; font-weight: 600; text-decoration: none; }
      .dh-baglanti:hover { text-decoration: underline; }
      .dh-alt-baglantilar { display: flex; flex-wrap: wrap; gap: 4px 14px; align-items: center; }
      .dh-pencere button.dh-baglanti { background: none; border: 0; padding: 0; font: inherit; font-weight: 600; cursor: pointer; }

      /* Yükseklik profili */
      .dh-profil { color: ${RENK.text}; font: 12px/1.4 system-ui, -apple-system, "Segoe UI", sans-serif; }
      .dh-profil-cerceve { position: relative; height: 160px; background: ${RENK.card}; border-radius: 10px; overflow: hidden;
        touch-action: pan-y; cursor: crosshair; user-select: none; -webkit-user-select: none; }
      .dh-profil-cerceve svg { position: absolute; inset: 0; width: 100%; height: 100%; display: block; }
      .dh-profil-y { position: absolute; left: 6px; transform: translateY(-50%); font-size: 11px; font-weight: 600; color: ${RENK.krem};
        background: rgba(26,38,38,0.6); padding: 0 5px; border-radius: 4px; pointer-events: none; }
      .dh-profil-cizgi { position: absolute; top: 0; bottom: 0; width: 1px; background: rgba(243,233,210,0.75); display: none; pointer-events: none; }
      .dh-profil-nokta { position: absolute; width: 11px; height: 11px; border-radius: 50%; background: ${RENK.highlight};
        border: 2px solid ${RENK.krem}; transform: translate(-50%, -50%); display: none; pointer-events: none; box-sizing: border-box; }
      .dh-profil-etiket { position: absolute; top: 6px; transform: translateX(-50%); background: rgba(26,38,38,0.92); color: ${RENK.krem};
        font-weight: 600; padding: 3px 8px; border-radius: 6px; white-space: nowrap; display: none; pointer-events: none; }
      .dh-goster .dh-profil-cizgi, .dh-goster .dh-profil-nokta, .dh-goster .dh-profil-etiket { display: block; }
      .dh-profil-x { display: flex; justify-content: space-between; font-size: 11px; opacity: 0.7; margin-top: 4px; }
      .dh-profil-kaynak { font-size: 11px; opacity: 0.55; margin: 2px 0 0; }

      .dh-uyari { position: absolute; top: 10px; left: 50%; transform: translateX(-50%); z-index: 1001; max-width: 80%;
        background: rgba(26,38,38,0.92); color: ${RENK.krem}; border: 1px solid rgba(255,255,255,0.15); border-radius: 8px;
        padding: 7px 12px; font-size: 13px; text-align: center; pointer-events: none; transition: opacity .3s; }
      .dh-hata { display: flex; align-items: center; justify-content: center; text-align: center; padding: 24px;
        background: ${RENK.card}; color: ${RENK.text}; font-size: 14px; }

      .dh-serit { position: absolute; left: 0; right: 0; bottom: 0; z-index: 1000; display: flex; gap: 6px; padding: 8px 10px;
        background: rgba(26,38,38,0.72); backdrop-filter: blur(4px); -webkit-backdrop-filter: blur(4px);
        overflow-x: auto; touch-action: pan-x; scrollbar-width: none; -webkit-overflow-scrolling: touch; }
      .dh-serit::-webkit-scrollbar { display: none; }
      @media (min-width: 768px) { .dh-serit { justify-content: center; } }
      .dh-serit .dh-cip { flex: 0 0 auto; display: inline-flex; align-items: center; gap: 5px; white-space: nowrap; cursor: pointer;
        border: 1px solid rgba(255,255,255,0.15); background: rgba(26,38,38,0.6); color: ${RENK.text};
        font: 600 12px/1 system-ui, sans-serif; padding: 6px 10px; border-radius: 999px; transition: background .15s; }
      .dh-serit .dh-cip:hover { background: rgba(26,38,38,0.85); }
      .dh-serit .dh-cip svg { width: 14px; height: 14px; display: block; }
      .dh-serit .dh-cip span { opacity: .7; font-weight: 500; }
      .dh-serit .dh-cip[aria-pressed="true"] { background: ${RENK.heading}; color: #172525; border-color: ${RENK.heading}; }
      .dh-serit .dh-cip[aria-pressed="true"] span { opacity: .8; }
      .dh-seritli .leaflet-bottom { bottom: 46px; }

      /* Tam ekran: telefonda adres çubuğu dahil tüm ekran (100dvh); harita kalan yeri doldurur,
         .dh-arac-serit (yönetim paneli) altta sabit kalır. */
      /* Leaflet katmanları, kategori şeridi ve örtünün z-index'leri (400–1100) kutunun dışına taşmasın:
         harita ve onu saran kutu kendi yığın bağlamını kurar, sayfadaki menü ve sabit başlık (z-50) üstte kalır.
         Tam ekran (.dh-tam-ekran) kendi z-index'iyle yine her şeyin üstündedir. */
      .dh-harita, .dh-kapsayici { isolation: isolate; }
      .dh-tam-ekran { position: fixed !important; inset: 0 !important; z-index: 10000 !important; margin: 0 !important;
        border-radius: 0 !important; border: 0 !important; max-width: none !important; width: 100% !important;
        height: 100vh !important; height: 100dvh !important; display: flex !important; flex-direction: column !important;
        background: ${RENK.bg}; }
      .dh-tam-ekran > .dh-harita { flex: 1 1 auto !important; height: auto !important; min-height: 0 !important;
        width: 100% !important; border-radius: 0 !important; border: 0 !important; }
      .dh-tam-ekran .dh-ortu { display: none !important; }
      .dh-tam-ekran > .dh-arac-serit { flex: 0 0 auto; margin: 0 !important; max-height: 45vh; max-height: 45dvh; overflow-y: auto;
        overscroll-behavior: contain; background: rgba(26,38,38,0.97); border-top: 1px solid rgba(255,255,255,0.12);
        padding: 10px 12px calc(10px + env(safe-area-inset-bottom)) !important; }
      .dh-tam-ekran .dh-tam-ekranda-gizle { display: none !important; }
      html.dh-kilitli, body.dh-kilitli { overflow: hidden !important; overscroll-behavior: none; }
    `;
    document.head.appendChild(stil);
  }

  // ---------- Açılır pencereler ----------

  function rozet(key) {
    const k = kategori(key);
    return `<span class="dh-rozet">${k.icon}${kacis(k.ad)}</span>`;
  }

  function yerPenceresi(yer) {
    const tarif = `https://www.google.com/maps/dir/?api=1&destination=${yer.lat},${yer.lng}`;
    return `<div class="dh-pencere">
      <h4>${kacis(yer.ad)}</h4>
      <div class="dh-ust">${rozet(yer.kategori)}</div>
      ${yer.aciklama ? `<p class="dh-aciklama">${kacis(yer.aciklama)}</p>` : ''}
      <a class="dh-baglanti" href="${tarif}" target="_blank" rel="noopener">Yol tarifi →</a>
    </div>`;
  }

  function rotaPenceresi(rota, faaliyetVar, oynatilir) {
    return `<div class="dh-pencere">
      <h4>${kacis(rota.ad)}</h4>
      <div class="dh-ust">${rozet(rota.kategori)}<span class="dh-km">${kacis(rotaOzetParcalari(rota.noktalar).join(' · '))}</span></div>
      ${rota.aciklama ? `<p class="dh-aciklama">${kacis(rota.aciklama)}</p>` : ''}
      <div class="dh-alt-baglantilar">
        ${oynatilir ? `<button type="button" class="dh-baglanti" data-oynat="${kacis(rota.id || '')}">Rotayı oynat ▶</button>` : ''}
        ${faaliyetVar ? `<a class="dh-baglanti" href="faaliyet-detay.html?id=${encodeURIComponent(rota.faaliyet)}">Faaliyete git →</a>` : ''}
        <button type="button" class="dh-baglanti dh-gpx" data-gpx="${kacis(rota.id || '')}">GPX indir ↓</button>
      </div>
    </div>`;
  }

  // ---------- Harita ----------

  function hataGoster(kutu, metin) {
    kutu.classList.remove('dh-harita');
    kutu.innerHTML = `<div class="dh-hata" style="width:100%;height:100%">${kacis(metin)}</div>`;
  }

  // Leaflet haritası + Uydu/Topoğrafik altlıkları (sağ üstte geçiş) + tekerlek ayarı.
  // Sitedeki haritalar ve yönetim panelindeki konum/rota alanları bunu kullanır.
  function haritaOlustur(L, kutu, tamEkrandaMi = () => false, zeminYok = null) {
    kutu.classList.add('dh-harita');
    const harita = L.map(kutu, { scrollWheelZoom: false, zoomControl: true, maxZoom: 19 });

    const uydu = L.layerGroup([
      L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {
        maxZoom: 19,
        attribution: 'Görüntü &copy; <a href="https://www.esri.com/" target="_blank" rel="noopener">Esri</a>, Maxar, Earthstar Geographics',
      }),
      L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}', {
        maxZoom: 19,
      }),
    ]);
    const topo = L.tileLayer('https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png', {
      maxZoom: 17,
      subdomains: 'abc',
      attribution: 'Harita verisi: &copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> katkıcıları, SRTM | Stil: &copy; <a href="https://opentopomap.org" target="_blank" rel="noopener">OpenTopoMap</a> (CC-BY-SA)',
    });
    // Zemin gelmiyor mu? İnternet kesikse ya da arka arkaya 3 görüntü gelmezse (yazı katmanı sayılmaz)
    if (zeminYok) {
      let gelmeyen = 0;
      const bak = () => zeminYok(navigator.onLine === false || gelmeyen >= 3);
      [uydu.getLayers()[0], topo].forEach((k) => {
        k.on('tileerror', () => { gelmeyen++; bak(); });
        k.on('tileload', () => { gelmeyen = 0; bak(); });
      });
      window.addEventListener('offline', bak);
      window.addEventListener('online', () => { gelmeyen = 0; bak(); harita.eachLayer((k) => { if (k.redraw) k.redraw(); }); });
      bak();
    }
    const altliklar = { uydu: { katman: uydu, ad: 'Uydu', enFazla: 19 }, topo: { katman: topo, ad: 'Topoğrafik', enFazla: 17 } };
    let aktifAltlik = null;
    let altlikDugmeleri = {};
    function altlikSec(ad) {
      if (aktifAltlik === ad) return;
      if (aktifAltlik) harita.removeLayer(altliklar[aktifAltlik].katman);
      aktifAltlik = ad;
      const a = altliklar[ad];
      harita.setMaxZoom(a.enFazla);
      if (harita._loaded && harita.getZoom() > a.enFazla) harita.setZoom(a.enFazla);
      a.katman.addTo(harita);
      Object.entries(altlikDugmeleri).forEach(([k, d]) => d.setAttribute('aria-pressed', String(k === ad)));
    }

    const AltlikKontrol = L.Control.extend({
      options: { position: 'topright' },
      onAdd() {
        const div = L.DomUtil.create('div', 'leaflet-control dh-altlik');
        div.setAttribute('role', 'group');
        div.setAttribute('aria-label', 'Harita altlığı');
        Object.entries(altliklar).forEach(([k, a]) => {
          const d = L.DomUtil.create('button', '', div);
          d.type = 'button';
          d.textContent = a.ad;
          d.setAttribute('aria-pressed', 'false');
          L.DomEvent.on(d, 'click', () => altlikSec(k));
          altlikDugmeleri[k] = d;
        });
        L.DomEvent.disableClickPropagation(div);
        return div;
      },
    });
    new AltlikKontrol().addTo(harita);
    altlikSec('uydu');

    // Fare tekerleği: yalnızca haritaya tıklandıktan sonra, fare haritadayken (sayfa kaydırılırken takılmasın)
    kutu.addEventListener('mousedown', () => harita.scrollWheelZoom.enable());
    kutu.addEventListener('mouseleave', () => { if (!tamEkrandaMi()) harita.scrollWheelZoom.disable(); });
    return harita;
  }

  // Tam ekran: kutu (harita + varsa .dh-arac-serit) ekranı kaplar (100dvh), arkadaki sayfa kaymaz.
  // Aynı düğme, Esc ya da telefonun geri tuşu kapatır (geri tuşu sayfadan çıkmaz: açılınca geçmişe bir adım eklenir).
  // Girince/çıkınca harita aynı merkezle yeniden boyutlanır. degisince(acik) durum değişince çağrılır.
  let tamEkranSayaci = 0;
  function tamEkran(L, harita, kutu, degisince = () => {}) {
    if (kutu) kutu.classList.add('dh-kapsayici'); // içindeki katmanlar menünün üstüne çıkmasın
    const no = ++tamEkranSayaci;
    let acik = false;
    const dugmeler = [];

    // invalidateSize (pan: true) boyut değişince merkezi korur; sonradan yapılan kaydırmayı da geri almaz.
    function boyutla() {
      const yenile = () => harita.invalidateSize({ pan: true, animate: false });
      yenile();
      setTimeout(yenile, 50);
      setTimeout(yenile, 350); // telefonda adres çubuğu yerine oturunca
    }

    function uygula(yeni) {
      if (yeni === acik) return;
      acik = yeni;
      kutu.classList.toggle('dh-tam-ekran', acik);
      const acikSayisi = document.querySelectorAll('.dh-tam-ekran').length;
      document.documentElement.classList.toggle('dh-kilitli', acikSayisi > 0);
      document.body.classList.toggle('dh-kilitli', acikSayisi > 0);
      dugmeler.forEach((d) => {
        d.innerHTML = acik ? IKON.kucult : IKON.tamEkran;
        d.title = acik ? 'Tam ekrandan çık' : 'Tam ekran';
        d.setAttribute('aria-label', d.title);
        d.setAttribute('aria-pressed', String(acik));
      });
      if (acik) harita.scrollWheelZoom.enable(); else harita.scrollWheelZoom.disable();
      boyutla();
      degisince(acik);
    }

    const bizimAdim = () => Boolean(history.state && history.state.dhTamEkran === no);

    function ayarla(yeni) {
      if (yeni === acik) return;
      if (yeni) {
        uygula(true);
        try {
          history.pushState({ ...(history.state || {}), dhTamEkran: no }, '');
        } catch (err) {
          // geçmiş kullanılamıyorsa geri tuşu yalnızca sayfadaki gibi çalışır
        }
      } else {
        uygula(false);
        if (bizimAdim()) history.back(); // eklenen adımı geri al; popstate'te zaten kapalı
      }
    }

    window.addEventListener('popstate', () => {
      if (acik && !bizimAdim()) uygula(false);
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && acik) {
        e.preventDefault();
        ayarla(false);
      }
    });

    function dugmeOlustur(ust) {
      const d = L.DomUtil.create('button', 'dh-dugme', ust);
      d.type = 'button';
      d.title = 'Tam ekran';
      d.setAttribute('aria-label', 'Tam ekran');
      d.setAttribute('aria-pressed', 'false');
      d.innerHTML = IKON.tamEkran;
      L.DomEvent.on(d, 'click', (e) => {
        L.DomEvent.stop(e);
        ayarla(!acik);
      });
      dugmeler.push(d);
      return d;
    }

    // Yalnızca tam ekran düğmesi olan küçük kontrol (yönetim paneli)
    function kontrolEkle(konum = 'topleft') {
      const Kontrol = L.Control.extend({
        options: { position: konum },
        onAdd() {
          const div = L.DomUtil.create('div', 'leaflet-bar leaflet-control');
          dugmeOlustur(div);
          L.DomEvent.disableClickPropagation(div);
          return div;
        },
      });
      new Kontrol().addTo(harita);
    }

    return { acikMi: () => acik, ayarla, dugmeOlustur, kontrolEkle };
  }

  // Yönetim paneli için: Leaflet'i yükler, temel haritayı (altlıklarla) kurar.
  // tamEkranKutusu verilirse sol üste tam ekran düğmesi eklenir.
  async function temelHarita(kutu, ayar = {}) {
    stilEkle();
    kapsa(kutu, ayar.tamEkranKutusu);
    const L = await leafletYukle();
    let tam = null;
    const harita = haritaOlustur(L, kutu, () => Boolean(tam && tam.acikMi()));
    if (ayar.tamEkranKutusu) {
      tam = tamEkran(L, harita, ayar.tamEkranKutusu, ayar.tamEkranDegisince);
      tam.kontrolEkle();
    }
    return { L, harita, tam };
  }

  async function kur(kutu, secenekler = {}) {
    stilEkle();
    kapsa(kutu, secenekler.tamEkranKutusu); // Leaflet yüklenirken de örtü menünün altında kalsın
    let L, yerler = secenekler.yerler, rotalar = secenekler.rotalar;
    try {
      const veriLazim = !yerler || !rotalar;
      const [lib, v] = await Promise.all([leafletYukle(), veriLazim ? veri() : null]);
      L = lib;
      if (v) {
        yerler = yerler || v.yerler;
        rotalar = rotalar || v.rotalar;
      }
    } catch (hata) {
      console.error('Harita yüklenemedi:', hata);
      hataGoster(kutu, 'Harita şu an yüklenemedi. Biraz sonra tekrar dene.');
      return null;
    }
    yerler = (yerler || []).filter((y) => Number.isFinite(y.lat) && Number.isFinite(y.lng));
    rotalar = (rotalar || [])
      .map((r) => ({ ...r, cizgi: temizNoktalar(r.noktalar) }))
      .filter((r) => r.cizgi.length >= 2);

    // Bağlı faaliyet bulunamazsa (ya da liste okunamazsa) bağlantı gösterilmez: kırık sayfaya gitmesin.
    let faaliyetler = new Set();
    if (secenekler.faaliyetLinki !== false && rotalar.some((r) => r.faaliyet)) {
      try {
        faaliyetler = await faaliyetIdleri();
      } catch (hata) {
        console.warn('Faaliyet listesi okunamadı; rota bağlantıları gizlendi.', hata);
      }
    }
    const tamEkranKutusu = secenekler.tamEkranKutusu || kutu;
    let tamEkranda = false;
    const harita = haritaOlustur(L, kutu, () => tamEkranda, secenekler.zeminYok);

    // Kısa uyarı
    let uyariZamani = null;
    function uyar(metin) {
      let u = kutu.querySelector(':scope > .dh-uyari');
      if (!u) {
        u = L.DomUtil.create('div', 'dh-uyari', kutu);
        u.setAttribute('role', 'status');
      }
      u.textContent = metin;
      u.style.opacity = metin ? '1' : '0';
      clearTimeout(uyariZamani);
      uyariZamani = setTimeout(() => { u.style.opacity = '0'; }, 3500);
    }

    // Konumum + Tam ekran
    let konumIsareti = null; // yalnızca bu sayfada, bellekte durur; hiçbir yere yazılmaz ve gönderilmez
    const tam = tamEkran(L, harita, tamEkranKutusu, (acik) => { tamEkranda = acik; });
    harita.dhTamEkran = tam; // 3D görünüm (rota-3d.js) aynı tam ekranı kullanır

    function konumBul(dugme) {
      if (!navigator.geolocation) { uyar('Tarayıcın konum özelliğini desteklemiyor.'); return; }
      if (dugme.classList.contains('dh-bekliyor')) return;
      dugme.classList.add('dh-bekliyor');
      uyar('Konumun aranıyor…');
      navigator.geolocation.getCurrentPosition((konum) => {
        dugme.classList.remove('dh-bekliyor');
        const yer = [konum.coords.latitude, konum.coords.longitude];
        const sapma = Math.max(1, Math.round(konum.coords.accuracy));
        const sapmaYazi = sapma < 1000 ? `${sapma} m` : kmYaz(sapma / 1000);
        const saat = new Date(konum.timestamp).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' });
        if (konumIsareti) harita.removeLayer(konumIsareti);
        const daire = L.circle(yer, { radius: sapma, color: RENK.highlight, weight: 1, fillColor: RENK.highlight, fillOpacity: 0.15, interactive: false });
        const nokta = L.marker(yer, {
          icon: L.divIcon({ className: '', html: '<div class="dh-konum-noktasi"></div>', iconSize: [16, 16], iconAnchor: [8, 8] }),
          keyboard: false,
          zIndexOffset: 1000,
        }).bindTooltip(`Buradasın · ${sapmaYazi} şaşabilir · ${saat}`, { permanent: true, direction: 'top', offset: [0, -10], className: 'dh-uc' });
        konumIsareti = L.layerGroup([daire, nokta]).addTo(harita);
        // Rota sayfasında çizgi de görünsün: rotanın dışındaysan ikisi birden sığar
        const cizgiler = L.latLngBounds(rotalar.flatMap((r) => r.cizgi));
        if (secenekler.rotaUclari && !cizgiler.contains(yer)) harita.fitBounds(cizgiler.extend(yer), { padding: [90, 50], maxZoom: 16, animate: false });
        else harita.setView(yer, Math.max(harita.getZoom(), 14), { animate: false });
        uyar('');
      }, (hata) => {
        dugme.classList.remove('dh-bekliyor');
        uyar(hata.code === 1 ? 'Konum izni verilmedi.' : 'Konumun alınamadı. Açık alanda yeniden dene.');
      }, { enableHighAccuracy: true, timeout: 45000, maximumAge: 5000 }); // internetsiz GPS'in ilk bulması uzun sürebilir
    }

    const AracKontrol = L.Control.extend({
      options: { position: 'topleft' },
      onAdd() {
        const div = L.DomUtil.create('div', 'leaflet-bar leaflet-control');
        const konumD = L.DomUtil.create('button', 'dh-dugme', div);
        konumD.type = 'button';
        konumD.title = 'Konumum';
        konumD.setAttribute('aria-label', 'Konumum');
        konumD.innerHTML = IKON.konum;
        L.DomEvent.on(konumD, 'click', () => konumBul(konumD));

        tam.dugmeOlustur(div);

        L.DomEvent.disableClickPropagation(div);
        return div;
      },
    });
    new AracKontrol().addTo(harita);

    // Kayıtlar
    const isaretIkonu = (key, rotaBasi) => L.divIcon({
      className: '',
      html: `<div class="dh-isaret${rotaBasi ? ' dh-rota-basi' : ''}">${kategori(key).icon}</div>`,
      iconSize: [30, 30],
      iconAnchor: [15, 15],
      popupAnchor: [0, -14],
    });
    const pencereAyari = { maxWidth: 280, minWidth: 200, autoPanPadding: [20, 20] };

    const ogeler = []; // { kategori, katman, sinirlar }
    const rotaKayitlari = new Map(); // id -> rota (GPX indir)
    yerler.forEach((yer) => {
      const isaret = L.marker([yer.lat, yer.lng], { icon: isaretIkonu(yer.kategori), title: yer.ad, riseOnHover: true })
        .bindPopup(yerPenceresi(yer), pencereAyari);
      ogeler.push({ kategori: kategori(yer.kategori).key, katman: isaret, sinirlar: L.latLngBounds([[yer.lat, yer.lng]]) });
    });
    rotalar.forEach((rota) => {
      const icerik = rotaPenceresi(rota, Boolean(rota.faaliyet) && faaliyetler.has(rota.faaliyet), Boolean(secenekler.rotaOynat));
      rotaKayitlari.set(String(rota.id || ''), rota);
      const golge = L.polyline(rota.cizgi, { color: RENK.bg, weight: 7, opacity: 0.75, interactive: false });
      const cizgi = L.polyline(rota.cizgi, { color: RENK.accent, weight: 4, opacity: 1 }).bindPopup(icerik, pencereAyari);
      const bas = L.marker(rota.cizgi[0], { icon: isaretIkonu(rota.kategori, true), title: rota.ad, riseOnHover: true })
        .bindPopup(icerik, pencereAyari);
      const uclar = [];
      if (secenekler.rotaUclari) {
        const [ilk, son] = [rota.cizgi[0], rota.cizgi[rota.cizgi.length - 1]];
        const donus = haversine(ilk, son) < 0.05; // başladığı yerde bitiyor
        const yazi = (metin) => [metin, { permanent: true, direction: 'bottom', offset: [0, 12], className: 'dh-uc' }];
        bas.bindTooltip(...yazi(donus ? 'Başlangıç ve bitiş' : 'Başlangıç'));
        if (!donus) {
          uclar.push(L.circleMarker(son, { radius: 7, color: RENK.accent, weight: 4, fillColor: RENK.krem, fillOpacity: 1, interactive: false }).bindTooltip(...yazi('Bitiş')));
        }
      }
      const grup = L.featureGroup([golge, cizgi, ...uclar, bas]);
      ogeler.push({ kategori: kategori(rota.kategori).key, katman: grup, sinirlar: cizgi.getBounds() });
    });
    ogeler.forEach((o) => o.katman.addTo(harita));

    // Rota penceresindeki "GPX indir"
    harita.on('popupclose', () => harita.getContainer().classList.remove('dh-pencere-acik'));
    harita.on('popupopen', (e) => {
      harita.getContainer().classList.add('dh-pencere-acik');
      const oynat = e.popup.getElement() && e.popup.getElement().querySelector('[data-oynat]');
      if (oynat && !oynat.dataset.bagli) {
        oynat.dataset.bagli = '1';
        oynat.addEventListener('click', () => {
          const rota = rotaKayitlari.get(oynat.dataset.oynat);
          if (rota) secenekler.rotaOynat(rota);
        });
      }
      const dugme = e.popup.getElement() && e.popup.getElement().querySelector('[data-gpx]');
      if (!dugme || dugme.dataset.bagli) return;
      dugme.dataset.bagli = '1';
      dugme.addEventListener('click', () => {
        const rota = rotaKayitlari.get(dugme.dataset.gpx);
        if (rota) gpxIndir(rota);
      });
    });

    function sigdir(liste, animasyon) {
      const sinir = L.latLngBounds([]);
      liste.forEach((o) => sinir.extend(o.sinirlar));
      if (sinir.isValid()) harita.fitBounds(sinir, { padding: [40, 40], maxZoom: 15, animate: animasyon });
      else harita.setView([37.0, 36.2], 8, { animate: animasyon });
    }

    // Kategori şeridi
    let aktifKategori = '';
    if (secenekler.kategoriSeridi) {
      const sayilar = {};
      ogeler.forEach((o) => { sayilar[o.kategori] = (sayilar[o.kategori] || 0) + 1; });
      const mevcut = KATEGORILER.filter((k) => sayilar[k.key]);
      if (mevcut.length) {
        const serit = L.DomUtil.create('div', 'dh-serit', kutu);
        serit.setAttribute('role', 'group');
        serit.setAttribute('aria-label', 'Kategoriye göre süz');
        const cipler = mevcut.map((k) => {
          const cip = L.DomUtil.create('button', 'dh-cip', serit);
          cip.type = 'button';
          cip.dataset.kategori = k.key;
          cip.setAttribute('aria-pressed', 'false');
          cip.innerHTML = `${k.icon}${kacis(k.ad)} <span>${sayilar[k.key]}</span>`;
          cip.addEventListener('click', () => {
            aktifKategori = aktifKategori === k.key ? '' : k.key;
            cipler.forEach((c) => c.setAttribute('aria-pressed', String(c.dataset.kategori === aktifKategori)));
            harita.closePopup();
            const gorunen = ogeler.filter((o) => !aktifKategori || o.kategori === aktifKategori);
            ogeler.forEach((o) => {
              if (gorunen.includes(o)) o.katman.addTo(harita); else harita.removeLayer(o.katman);
            });
            sigdir(gorunen, true);
          });
          return cip;
        });
        L.DomEvent.disableClickPropagation(serit);
        L.DomEvent.disableScrollPropagation(serit);
        kutu.classList.add('dh-seritli');
      }
    }

    sigdir(ogeler, false);

    // Su noktaları: yalnızca gösterilen rotalara yakın olanlar. Beklenmez, harita önce açılır.
    suNoktalari().then((hepsi) => {
      const noktalar = hepsi.filter((n) => (n.rotalar || []).some((id) => rotalar.some((r) => r.id === id)));
      if (!noktalar.length) return;
      const katman = L.layerGroup(noktalar.map((n) => L.marker([n.lat, n.lng], {
        icon: L.divIcon({ className: '', html: `<div class="dh-isaret dh-su">${IKON.su}</div>`, iconSize: [30, 30], iconAnchor: [15, 15], popupAnchor: [0, -14] }),
        title: n.ad || n.tur,
        riseOnHover: true,
      }).bindPopup(`<div class="dh-pencere"><h4>${kacis(n.ad || n.tur)}</h4><p class="dh-aciklama">${n.ad ? kacis(n.tur) + '. ' : ''}${n.icilmez ? 'OpenStreetMap’te içilmez diye işaretli.' : 'Çalıştığı ve suyun içilebilir olduğu garanti edilmez.'}</p></div>`, pencereAyari)), {
        attribution: 'Su noktaları: &copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> katkıcıları',
      });
      const SuKontrol = L.Control.extend({
        options: { position: 'bottomleft' },
        onAdd() {
          const div = L.DomUtil.create('div', 'leaflet-control dh-su-kontrol');
          const not = L.DomUtil.create('p', '', div);
          not.hidden = true;
          not.textContent = 'Su noktaları OpenStreetMap\'ten alınmıştır. Çalıştığı ve suyun içilebilir olduğu garanti edilmez.';
          const d = L.DomUtil.create('button', '', div);
          d.type = 'button';
          d.setAttribute('aria-pressed', 'false');
          d.innerHTML = `${IKON.su}Su noktaları (${noktalar.length})`;
          d.addEventListener('click', () => {
            const acik = !harita.hasLayer(katman);
            if (acik) katman.addTo(harita); else harita.removeLayer(katman);
            d.setAttribute('aria-pressed', String(acik));
            not.hidden = !acik;
          });
          L.DomEvent.disableClickPropagation(div);
          return div;
        },
      });
      const suKontrol = new SuKontrol().addTo(harita);
      // Dar ekranda sağ alttaki kaynak yazısı sola kadar uzanır; düğme onun üstünde dursun
      const kaynak = harita.attributionControl && harita.attributionControl.getContainer();
      if (kaynak && 'ResizeObserver' in window) {
        const yerlestir = () => {
          const carpisiyor = kaynak.offsetWidth > kutu.clientWidth - 260;
          suKontrol.getContainer().classList.toggle('dh-dar', carpisiyor);
          suKontrol.getContainer().style.marginBottom = carpisiyor ? `${kaynak.offsetHeight + 6}px` : '';
        };
        const izleyici = new ResizeObserver(yerlestir);
        izleyici.observe(kaynak);
        izleyici.observe(kutu);
      }
    });

    // Telefondaki örtü: dokununca kalkar, harita ekrandan çıkınca geri gelir
    const ortu = secenekler.ortu;
    if (ortu) {
      ortu.classList.add('dh-ortu');
      ortu.addEventListener('click', () => ortu.classList.add('hidden'));
      if ('IntersectionObserver' in window) {
        new IntersectionObserver((girdiler) => {
          girdiler.forEach((g) => { if (!g.isIntersecting && !tamEkranda) ortu.classList.remove('hidden'); });
        }).observe(tamEkranKutusu);
      }
    }

    return harita;
  }

  // ---------- Yükseklik profili (düz SVG) ----------
  // kutu içine mesafe–yükseklik alan grafiği çizer; parmak/fare gezdirince mesafe ve yükseklik yazar,
  // ayar.harita verilirse haritada o noktada bir işaret dolaşır. Yükseklik yoksa çizmez, false döner.
  // Çizerse { oynat(km, oynuyor) } döner (rota-oynat.js): grafikte o mesafeyi gösterir, yüksekliği verir.
  // Oynarken parmak/fare dinlenmez; durunca bırakılan yere geri döner. oynat(null) gizler.
  let profilSayaci = 0;
  function profilCiz(kutu, rota, ayar = {}) {
    stilEkle();
    const veri = profilVerisi(rota.noktalar);
    if (veri.length < 2) return false;
    const no = ++profilSayaci;
    const G = 600;
    const Y = 160;
    const toplamKm = veri[veri.length - 1].km;
    const yukseklikler = veri.map((v) => v.yukseklik);
    const enAlcak = Math.min(...yukseklikler);
    const enYuksek = Math.max(...yukseklikler);
    let alt = enAlcak;
    let ust = enYuksek;
    if (ust - alt < 20) {
      const orta = (ust + alt) / 2;
      alt = orta - 10;
      ust = orta + 10;
    }
    const pay = (ust - alt) * 0.12;
    alt -= pay;
    ust += pay;
    const x = (k) => (toplamKm > 0 ? (k / toplamKm) * G : 0);
    const y = (e) => Y - ((e - alt) / (ust - alt)) * Y;
    const cizgi = veri.map((v, i) => `${i ? 'L' : 'M'}${x(v.km).toFixed(1)} ${y(v.yukseklik).toFixed(1)}`).join('');
    const alan = `${cizgi}L${G} ${Y}L0 ${Y}Z`;
    const yuzde = (e) => `${((y(e) / Y) * 100).toFixed(2)}%`;

    kutu.innerHTML = `
      <div class="dh-profil">
        <div class="dh-profil-cerceve" role="img" aria-label="Yükseklik profili: ${kacis(kmYaz(toplamKm))}, en düşük ${kacis(mYaz(enAlcak))}, en yüksek ${kacis(mYaz(enYuksek))}">
          <svg viewBox="0 0 ${G} ${Y}" preserveAspectRatio="none" aria-hidden="true">
            <defs>
              <linearGradient id="dh-profil-renk-${no}" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0" stop-color="${RENK.accent}" stop-opacity="0.55"/>
                <stop offset="1" stop-color="${RENK.accent}" stop-opacity="0.06"/>
              </linearGradient>
            </defs>
            ${[0.25, 0.5, 0.75].map((o) => `<line x1="0" x2="${G}" y1="${Y * o}" y2="${Y * o}" stroke="rgba(255,255,255,0.08)" vector-effect="non-scaling-stroke"/>`).join('')}
            <path d="${alan}" fill="url(#dh-profil-renk-${no})"/>
            <path d="${cizgi}" fill="none" stroke="${RENK.accent}" stroke-width="2" stroke-linejoin="round" vector-effect="non-scaling-stroke"/>
          </svg>
          <span class="dh-profil-y" style="top:${yuzde(enYuksek)}">${kacis(mYaz(enYuksek))}</span>
          <span class="dh-profil-y" style="top:${yuzde(enAlcak)}">${kacis(mYaz(enAlcak))}</span>
          <div class="dh-profil-cizgi"></div>
          <div class="dh-profil-nokta"></div>
          <div class="dh-profil-etiket" aria-live="polite"></div>
        </div>
        <div class="dh-profil-x"><span>0 km</span><span>${kacis(kmYaz(toplamKm))}</span></div>
        <p class="dh-profil-kaynak">Yükseklik: Copernicus DEM · Open-Meteo</p>
      </div>`;

    const cerceve = kutu.querySelector('.dh-profil-cerceve');
    const dikey = cerceve.querySelector('.dh-profil-cizgi');
    const nokta = cerceve.querySelector('.dh-profil-nokta');
    const etiket = cerceve.querySelector('.dh-profil-etiket');
    const harita = ayar.harita;
    let isaret = null;
    let oynayanKm = null;
    let oynuyor = false;

    // Mesafeye en yakın profil noktası (ikili arama)
    function enYakin(hedef) {
      let a = 0;
      let b = veri.length - 1;
      while (b - a > 1) {
        const m = (a + b) >> 1;
        if (veri[m].km < hedef) a = m; else b = m;
      }
      return hedef - veri[a].km <= veri[b].km - hedef ? a : b;
    }

    function noktaKoy(v, r) {
      const px = (x(v.km) / G) * r.width;
      const py = (y(v.yukseklik) / Y) * r.height;
      cerceve.classList.add('dh-goster');
      dikey.style.left = `${px}px`;
      nokta.style.left = `${px}px`;
      nokta.style.top = `${py}px`;
      etiket.textContent = `${kmYaz(v.km)} · ${mYaz(v.yukseklik)}`;
      const yarim = etiket.offsetWidth / 2;
      etiket.style.left = `${Math.min(r.width - yarim - 4, Math.max(yarim + 4, px))}px`;
    }

    function goster(clientX) {
      if (oynuyor) return;
      const r = cerceve.getBoundingClientRect();
      if (!r.width) return;
      const oran = Math.min(1, Math.max(0, (clientX - r.left) / r.width));
      const v = veri[enYakin(oran * toplamKm)];
      noktaKoy(v, r);
      if (harita && window.L) {
        if (!isaret) {
          isaret = window.L.circleMarker([v.lat, v.lng], {
            radius: 7, color: RENK.krem, weight: 2, fillColor: RENK.highlight, fillOpacity: 1, interactive: false
          });
        }
        isaret.setLatLng([v.lat, v.lng]);
        if (!harita.hasLayer(isaret)) isaret.addTo(harita);
      }
    }

    function gizle() {
      if (isaret && harita) harita.removeLayer(isaret);
      if (oynayanKm === null) cerceve.classList.remove('dh-goster');
      else oynat(oynayanKm, oynuyor);
    }

    // Mesafedeki yükseklik, iki profil noktası arasında doğrusal
    function yukseklikBul(hedef) {
      const i = enYakin(hedef);
      const j = veri[i].km <= hedef ? Math.min(i + 1, veri.length - 1) : Math.max(i - 1, 0);
      const fark = veri[j].km - veri[i].km;
      const t = fark ? Math.min(1, Math.max(0, (hedef - veri[i].km) / fark)) : 0;
      return veri[i].yukseklik + (veri[j].yukseklik - veri[i].yukseklik) * t;
    }

    function oynat(hedef, suruyor = false) {
      oynayanKm = hedef;
      oynuyor = hedef !== null && suruyor;
      etiket.setAttribute('aria-live', oynuyor ? 'off' : 'polite'); // ekran okuyucu her karede konuşmasın
      if (hedef === null) {
        gizle();
        return null;
      }
      if (oynuyor && isaret && harita) harita.removeLayer(isaret);
      const v = { km: Math.min(hedef, toplamKm), yukseklik: yukseklikBul(hedef) };
      const r = cerceve.getBoundingClientRect();
      if (r.width) noktaKoy(v, r);
      return v.yukseklik;
    }

    cerceve.addEventListener('pointerdown', (e) => goster(e.clientX));
    cerceve.addEventListener('pointermove', (e) => goster(e.clientX));
    cerceve.addEventListener('pointerleave', gizle);
    cerceve.addEventListener('pointercancel', gizle);
    return { oynat };
  }

  window.DenDenHarita = {
    kur, veri, km, kmYaz, mYaz, KATEGORILER, kategori, temelHarita, noktaLatLng,
    yukseklikOzeti, profilVerisi, profilCiz, rotaOzetParcalari, gpxOlustur, gpxIndir
  };
})();
