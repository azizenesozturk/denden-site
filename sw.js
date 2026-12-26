// DİKKAT: Bu dosyanın adı ve adresi hep /sw.js kalsın; adı değiştirilmesin, taşınmasın, silinmesin.
// Telefonlardaki kayıtlı sürüm güncellemeyi bu adresten alır; adres değişirse eskisi yerinde kalır, TEMIZLE de ulaşamaz.
//
// İnternetsiz açılma: Ana sayfa, Faaliyetler ve faaliyet sayfaları (rotalar, yükseklik grafikleri, GPX).
// uygulama.js kaydeder. Kurallar:
//   - İnternet varken hep yeni sürüm gelir (önce ağ); ağ yoksa ya da BEKLEME kadar yanıt gelmezse kayıtlı kopya.
//   - Fotoğraflardan yalnızca görülenler, en çok FOTO_SINIRI tane saklanır.
//   - Başka sitelere hiç karışmaz: harita görüntüleri (Esri, OpenTopoMap), arazi ve hava tahmini SAKLANMAZ.
//   - Panel, api, 3D kütüphanesi, ses ve video saklanmaz.
// CEKIRDEK'e yeni dosya eklemek yeterli; sürüm adı yalnızca saklama biçimi değişirse artırılır.
//
// ACİL DURUM: Kayıtlı sürüm bozulursa TEMIZLE = true yapıp yayınla. Siteyi internetliyken açan her telefonda
// kayıtlar silinir, site eskisi gibi doğrudan internetten çalışır. Düzelince yeniden false yap.
const TEMIZLE = false;
const DEPO = 'denden-cekirdek-1';
const FOTOLAR = 'denden-fotolar-1';
const BEKLEME = 6000;                    // ms
const TAZELEME = 60 * 60 * 1000;         // ms: çekirdek en çok saatte bir topluca yenilenir
const FOTO_SINIRI = 60;
const FOTO_BOYU = 1.5 * 1024 * 1024;     // bayt

const SAYFALAR = ['/index.html', '/faaliyetler.html', '/faaliyet-detay.html'];
const CEKIRDEK = [
  ...SAYFALAR,
  '/css/site.css',
  '/ortak.js', '/logo-ifade.js', '/harita.js', '/hava.js', '/rota-3d.js', '/rota-oynat.js', '/yil-oynat.js', '/uygulama.js',
  '/kutuphane/leaflet/leaflet.min.js', '/kutuphane/leaflet/leaflet.min.css',
  '/data/faaliyetler.json', '/data/rotalar.json', '/data/yerler.json', '/data/su-noktalari.json',
  '/data/duyuru.json', '/data/blog.json', '/data/calismalarim.json',
  '/images/logo.png', '/manifest.webmanifest',
];
const CEKIRDEK_KUMESI = new Set(CEKIRDEK);

const saklanir = (yanit) => yanit.ok && yanit.status === 200 && yanit.type === 'basic' && !yanit.redirected;

// Hepsi gelirse yazılır; yarım güncelleme eski sayfayı yeni kodla karıştırmasın
const etiket = (yanit) => (yanit.headers.get('etag') || '').replace(/^W\//, '');
async function cekirdegiAl() {
  const yanitlar = await Promise.all(CEKIRDEK.map(async (yol) => {
    const yanit = await fetch(yol, { cache: 'no-cache' });
    if (!saklanir(yanit)) throw new Error('Alınamadı: ' + yol);
    // İçerik hemen okunur: okunmayan yanıtlar bağlantıları tutup ötekileri bekletir
    return new Response(await yanit.blob(), { headers: { 'content-type': yanit.headers.get('content-type') || '', etag: etiket(yanit) } });
  }));
  const depo = await caches.open(DEPO);
  await Promise.all(yanitlar.map((yanit, i) => depo.put(CEKIRDEK[i], yanit)));
  await depo.put('/__tazelendi', new Response(String(Date.now())));
}

async function gerekirseTazele(aralik = TAZELEME) {
  const damga = await (await caches.open(DEPO)).match('/__tazelendi');
  const once = damga ? Number(await damga.text()) : 0;
  if (Date.now() - once > aralik) await cekirdegiAl();
}

self.addEventListener('install', (e) => {
  e.waitUntil((TEMIZLE ? Promise.resolve() : cekirdegiAl()).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    const eski = (await caches.keys()).filter((ad) => ad.startsWith('denden-') && (TEMIZLE || (ad !== DEPO && ad !== FOTOLAR)));
    await Promise.all(eski.map((ad) => caches.delete(ad)));
    await self.clients.claim();
  })());
});

async function fotoSakla(istek, yanit) {
  if (!saklanir(yanit) || Number(yanit.headers.get('content-length')) > FOTO_BOYU) return;
  const govde = await yanit.blob();
  if (govde.size > FOTO_BOYU) return;
  const depo = await caches.open(FOTOLAR);
  await depo.delete(istek); // yeniden eklenince sona geçer: en eski görülen önce silinir
  await depo.put(istek, new Response(govde, { headers: { 'content-type': yanit.headers.get('content-type') || '' } }));
  const anahtarlar = await depo.keys();
  await Promise.all(anahtarlar.slice(0, Math.max(0, anahtarlar.length - FOTO_SINIRI)).map((a) => depo.delete(a)));
}

// Sayfadan: { tazele: true, fotolar: [yol] } · fotolar: sayfa açılırken bu dosya henüz çalışmıyorsa görülenler
self.addEventListener('message', (e) => {
  if (TEMIZLE) return;
  const { tazele, fotolar } = e.data || {};
  const isler = [];
  if (tazele) isler.push(gerekirseTazele());
  for (const yol of (Array.isArray(fotolar) ? fotolar : []).slice(0, FOTO_SINIRI)) {
    const u = new URL(yol, self.location.origin);
    if (!fotoMu(u)) continue;
    isler.push(fetch(u.href, { cache: 'force-cache' }).then((y) => fotoSakla(u.href, y)));
  }
  e.waitUntil(Promise.allSettled(isler));
});

const fotoMu = (u) => u.origin === self.location.origin && u.pathname.startsWith('/images/') && /\.(jpe?g|png|webp|svg|gif)$/i.test(u.pathname);

// Kayıtlı kopya kullanıldıysa sayfa "İnternet yok" yazısını göstersin
async function haberVer(e) {
  const istemci = await self.clients.get(e.resultingClientId || e.clientId);
  if (istemci) istemci.postMessage({ kayitli: true });
}

function agdanAl(e) {
  return new Promise((tamam, hata) => {
    const sure = setTimeout(() => hata(new Error('Ağ yavaş')), BEKLEME);
    fetch(e.request).then(tamam, hata).finally(() => clearTimeout(sure));
  });
}

async function cekirdek(e, anahtar) {
  const depo = await caches.open(DEPO);
  const kayitli = await depo.match(anahtar);
  try {
    const yanit = await (kayitli ? agdanAl(e) : fetch(e.request));
    if (saklanir(yanit)) {
      e.waitUntil(depo.put(anahtar, yanit.clone()));
      // Yeni yayın: açılmamış sayfalar da birlikte yenilensin (dakikada en çok bir)
      if (kayitli && etiket(kayitli) !== etiket(yanit)) e.waitUntil(gerekirseTazele(60 * 1000).catch(() => {}));
    }
    // Sunucu hatasında kayıtlı kopya daha işe yarar; 404 gibi yanıtlar olduğu gibi geçer
    return yanit.status >= 500 && kayitli ? kayitli : yanit;
  } catch (err) {
    if (!kayitli) throw err;
    e.waitUntil(haberVer(e));
    return kayitli;
  }
}

async function foto(e) {
  try {
    const yanit = await fetch(e.request);
    if (saklanir(yanit)) e.waitUntil(fotoSakla(e.request.url, yanit.clone()).catch(() => {}));
    return yanit;
  } catch (err) {
    const kayitli = await (await caches.open(FOTOLAR)).match(e.request.url);
    if (kayitli) return kayitli;
    if (e.request.destination !== 'image' || e.request.url.includes('-kucuk.')) throw err; // küçük kapak yoksa sayfa büyüğünü dener
    // Kırık resim simgesi yerine boş zemin
    return new Response('<svg xmlns="http://www.w3.org/2000/svg" width="4" height="3"/>', { headers: { 'content-type': 'image/svg+xml' } });
  }
}

const YOK = `<!DOCTYPE html><html lang="tr"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>İnternet yok · DenDen</title><style>body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;padding:24px;box-sizing:border-box;
background:#1A2626;color:#C1AB85;font:16px/1.5 system-ui,sans-serif;text-align:center}h1{color:#F3E9D2;font-size:22px}a{display:inline-block;margin-top:12px;padding:12px 18px;
border-radius:8px;background:#F3701E;color:#1A2626;font-weight:700;text-decoration:none}</style></head><body><main><h1>İnternet yok</h1>
<p>Bu sayfa internetsiz açılmıyor. Rotalar kayıtlı.</p><a href="/faaliyetler.html">Faaliyetler</a></main></body></html>`;

// TEMIZLE açıkken dinleyici hiç eklenmez: bütün istekler doğrudan internete gider
if (!TEMIZLE) self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== self.location.origin || e.request.headers.has('range')) return;
  if (/^\/(api|admin|_vercel)(\/|\.|$)/.test(u.pathname)) return;
  // Panel kayıtların en yenisini ister; onun istekleri hiç buradan geçmesin
  if (e.request.referrer && /^\/admin/.test(new URL(e.request.referrer).pathname)) return;

  const anahtar = u.pathname === '/' ? '/index.html' : u.pathname;
  if (CEKIRDEK_KUMESI.has(anahtar)) e.respondWith(cekirdek(e, anahtar));
  else if (e.request.mode === 'navigate') {
    e.respondWith(fetch(e.request).catch(() => new Response(YOK, { status: 503, headers: { 'content-type': 'text/html; charset=utf-8' } })));
  } else if (fotoMu(u)) e.respondWith(foto(e));
});
