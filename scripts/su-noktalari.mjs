// Rotalara yakın çeşme ve su noktalarını OpenStreetMap'ten (Overpass) bir kez çekip data/su-noktalari.json'a yazar.
// Ziyaretçi dış servise gitmez, site yalnızca bu dosyayı okur (harita.js).
//   node scripts/su-noktalari.mjs          (dosyayı yazar)
//   node scripts/su-noktalari.mjs --dene   (yalnızca ne bulunduğunu yazar)
//
// Yeni rota ekleyince ya da ara sıra tazelemek için yeniden çalıştır. Sorgu başarısız olursa eski dosyaya dokunulmaz.
// Veri: © OpenStreetMap katkıcıları, ODbL.
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const KOK = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DOSYA = path.join(KOK, 'data/su-noktalari.json');
const YAKINLIK = 1000; // m: rota çizgisine en fazla bu kadar uzak
const SUNUCULAR = ['https://overpass-api.de/api/interpreter', 'https://overpass.kumi.systems/api/interpreter'];
const SUZGECLER = [
  '["amenity"~"^(drinking_water|fountain|water_point)$"]',
  '["natural"="spring"]',
  '["man_made"~"^(water_well|water_tap)$"]',
  '["drinking_water"="yes"]'
];

// Noktanın rota çizgisine uzaklığı (m); kısa mesafede düzlem varsayımı yeterli
export function cizgiyeUzaklik([lat, lng], noktalar) {
  const my = 111320;
  const mx = my * Math.cos((lat * Math.PI) / 180);
  const xy = noktalar.map((p) => [(p[1] - lng) * mx, (p[0] - lat) * my]);
  let enAz = Math.hypot(...xy[0]);
  for (let i = 1; i < xy.length; i++) {
    const [ax, ay] = xy[i - 1];
    const dx = xy[i][0] - ax;
    const dy = xy[i][1] - ay;
    const boy = dx * dx + dy * dy;
    const t = boy ? Math.min(1, Math.max(0, -(ax * dx + ay * dy) / boy)) : 0;
    enAz = Math.min(enAz, Math.hypot(ax + dx * t, ay + dy * t));
  }
  return enAz;
}

function tur(e) {
  if (e.natural === 'spring') return 'Kaynak';
  if (e.man_made === 'water_well') return 'Kuyu';
  if (['drinking_water', 'fountain'].includes(e.amenity) || e.man_made === 'water_tap') return 'Çeşme';
  return 'Su noktası';
}

// Overpass öğeleri → dosyadaki kayıtlar. Özel mülktekiler ve süs havuzları alınmaz.
export function ayikla(ogeler, rotalar) {
  const sonuc = new Map();
  for (const o of ogeler) {
    const e = o.tags || {};
    const yer = o.center || o;
    if (!Number.isFinite(yer.lat) || !Number.isFinite(yer.lon)) continue;
    if (['private', 'no'].includes(e.access)) continue;
    if (e.amenity === 'fountain' && ['decorative', 'splash_pad'].includes(e.fountain)) continue;
    const yakin = rotalar.filter((r) => cizgiyeUzaklik([yer.lat, yer.lon], r.noktalar) <= YAKINLIK).map((r) => r.id);
    if (!yakin.length) continue;
    const kayit = { id: `${o.type}/${o.id}`, tur: tur(e), lat: yer.lat, lng: yer.lon, rotalar: yakin };
    if (e.name && e.name !== kayit.tur) kayit.ad = e.name;
    if (e.drinking_water === 'no') kayit.icilmez = true;
    sonuc.set(kayit.id, kayit);
  }
  return [...sonuc.values()].sort((a, b) => a.id.localeCompare(b.id));
}

function sorgu(rotalar) {
  const parcalar = rotalar.flatMap((r) => {
    // Seyreltilmiş çizgi; kesin uzaklık ayikla()'da ölçülür, bu yüzden biraz geniş aranır
    const cizgi = r.noktalar.filter((_, i) => i % 5 === 0 || i === r.noktalar.length - 1).map((p) => `${p[0]},${p[1]}`).join(',');
    return SUZGECLER.map((s) => `nwr(around:${YAKINLIK + 500},${cizgi})${s};`);
  });
  return `[out:json][timeout:60];(${parcalar.join('')});out center tags;`;
}

async function cek(rotalar) {
  let sonHata;
  for (const sunucu of SUNUCULAR) {
    try {
      const yanit = await fetch(sunucu, {
        method: 'POST',
        headers: { 'User-Agent': 'su-noktalari-betigi/1.0' },
        body: new URLSearchParams({ data: sorgu(rotalar) }),
        signal: AbortSignal.timeout(70000)
      });
      if (!yanit.ok) throw new Error(`HTTP ${yanit.status}`);
      const cevap = await yanit.json();
      // Overpass zaman aşımını da 200 ile, "remark" yazarak bildirir
      if (!Array.isArray(cevap.elements) || cevap.remark) throw new Error(cevap.remark || 'Beklenmeyen cevap');
      return cevap.elements;
    } catch (hata) {
      console.warn(`${sunucu}: ${hata.message}`);
      sonHata = hata;
    }
  }
  throw sonHata;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const rotalar = JSON.parse(await fs.readFile(path.join(KOK, 'data/rotalar.json'), 'utf8'))
    .filter((r) => Array.isArray(r.noktalar) && r.noktalar.length >= 2);
  const noktalar = ayikla(await cek(rotalar), rotalar);
  for (const r of rotalar) console.log(`${r.ad}: ${noktalar.filter((n) => n.rotalar.includes(r.id)).length}`);
  if (process.argv.includes('--dene')) console.log(noktalar);
  else {
    await fs.writeFile(DOSYA, JSON.stringify({
      kaynak: '© OpenStreetMap katkıcıları, ODbL', tarih: new Date().toISOString().slice(0, 10), noktalar
    }, null, 2) + '\n');
    console.log(`${noktalar.length} nokta yazıldı.`);
  }
}
