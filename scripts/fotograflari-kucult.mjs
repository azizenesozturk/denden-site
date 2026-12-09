// Tek seferlik: sitedeki fotoğrafları telefonda hızlı açılacak boyuta indirir.
//   node scripts/fotograflari-kucult.mjs            (değişiklikleri yazar)
//   node scripts/fotograflari-kucult.mjs --dene     (yalnızca ne olacağını yazar)
//
// 1) images/faaliyetler ve images/blog altındaki JPEG'ler: uzun kenar en fazla 1600 px, kalite 80 (mozjpeg),
//    telefonun döndürme bilgisi uygulanır, EXIF silinir. Ad ve uzantı aynı kalır. Küçülmeyen dosyaya dokunulmaz.
//    Zaten küçük ve EXIF'siz olan dosya yeniden sıkıştırılmaz (betik ikinci kez çalışırsa kalite düşmesin).
// 2) Her kapağın (data/faaliyetler.json ve data/blog.json'daki "kapak") yanına:
//    <ad>-kucuk.webp   640 px genişlik, kalite 75 (kartlar ve listeler)
//    <ad>-paylasim.jpg 1200×630 kırpılmış, kalite 78, en fazla 250 KB (paylaşım önizlemesi)
// 3) Büyük PNG'ler WebP'ye (kalite 80) çevrilir; HTML'deki ve data/calismalarim.json'daki yollar güncellenir.
//
// Yönetim paneli yeni yüklemelerde aynı kuralları tarayıcıda uygular (admin/foto.js).
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const KOK = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DENE = process.argv.includes('--dene');

const FOTO_KLASORLERI = ['images/faaliyetler', 'images/blog'];
const EN_UZUN = 1600;
const JPEG_KALITE = 80;
const KUCUK_GENISLIK = 640;
const KUCUK_KALITE = 75;
const PAYLASIM = { genislik: 1200, yukseklik: 630, kalite: 78, enCok: 250 * 1024 };
const WEBP_KALITE = 80;
const PNG_LISTESI = ['images/blog-hero.png', 'images/calismalarim-hero.png', 'images/faaliyetler-hero.png'];
const PNG_KLASORU = 'images/calismalarim';
const YOL_GUNCELLENECEKLER = ['blog.html', 'calismalarim.html', 'faaliyetler.html', 'index.html', 'data/calismalarim.json'];
const KOPYA = /-(?:kucuk|paylasim)\.(?:webp|jpe?g)$/i;

const tam = (yol) => path.join(KOK, yol);
const kb = (bayt) => (bayt / 1024).toLocaleString('tr-TR', { maximumFractionDigits: 0 }) + ' KB';
const mb = (bayt) => (bayt / 1024 / 1024).toLocaleString('tr-TR', { maximumFractionDigits: 1 }) + ' MB';
const toplam = { once: 0, sonra: 0 };

async function varMi(yol) {
  try { await fs.access(tam(yol)); return true; } catch { return false; }
}

async function dosyalar(klasor) {
  if (!(await varMi(klasor))) return [];
  const sonuc = [];
  for (const g of await fs.readdir(tam(klasor), { withFileTypes: true })) {
    const yol = klasor + '/' + g.name;
    if (g.isDirectory()) sonuc.push(...(await dosyalar(yol)));
    else sonuc.push(yol);
  }
  return sonuc;
}

async function yaz(yol, veri) {
  if (!DENE) await fs.writeFile(tam(yol), veri);
}

// Kopyalar için kaynak: kapağın kendisi (döndürme uygulanmış haliyle)
const kaynak = (veri) => sharp(veri, { failOn: 'none' }).rotate();

async function fotografiKucult(yol) {
  const once = await fs.readFile(tam(yol));
  toplam.once += once.length;
  const bilgi = await sharp(once, { failOn: 'none' }).metadata();
  const uzunKenar = Math.max(bilgi.width || 0, bilgi.height || 0);
  if (uzunKenar <= EN_UZUN && !bilgi.exif && !bilgi.orientation) {
    toplam.sonra += once.length;
    return 'zaten küçük';
  }
  const sonra = await kaynak(once)
    .resize({ width: EN_UZUN, height: EN_UZUN, fit: 'inside', withoutEnlargement: true })
    .jpeg({ quality: JPEG_KALITE, mozjpeg: true })
    .toBuffer();
  if (sonra.length >= once.length) {
    toplam.sonra += once.length;
    return 'küçülmedi, olduğu gibi';
  }
  await yaz(yol, sonra);
  toplam.sonra += sonra.length;
  return `${kb(once.length)} → ${kb(sonra.length)}`;
}

export const kucukYolu = (yol) => yol.replace(/\.[a-z0-9]+$/i, '-kucuk.webp');
export const paylasimYolu = (yol) => yol.replace(/\.[a-z0-9]+$/i, '-paylasim.jpg');

async function kapakKopyalari(kapak) {
  const veri = await fs.readFile(tam(kapak));
  const kucuk = await kaynak(veri)
    .resize({ width: KUCUK_GENISLIK, withoutEnlargement: true })
    .webp({ quality: KUCUK_KALITE })
    .toBuffer();
  let kalite = PAYLASIM.kalite;
  const kirp = () => kaynak(veri)
    .resize({ width: PAYLASIM.genislik, height: PAYLASIM.yukseklik, fit: 'cover', position: sharp.strategy.attention })
    .jpeg({ quality: kalite, mozjpeg: true })
    .toBuffer();
  let paylasim = await kirp();
  while (paylasim.length > PAYLASIM.enCok && kalite > 40) {
    kalite -= 6;
    paylasim = await kirp();
  }
  await yaz(kucukYolu(kapak), kucuk);
  await yaz(paylasimYolu(kapak), paylasim);
  toplam.sonra += kucuk.length + paylasim.length;
  return `küçük ${kb(kucuk.length)}, paylaşım ${kb(paylasim.length)} (kalite ${kalite})`;
}

async function pngdenWebp(yol) {
  const once = await fs.readFile(tam(yol));
  toplam.once += once.length;
  const webp = await sharp(once).webp({ quality: WEBP_KALITE }).toBuffer();
  const yeni = yol.replace(/\.png$/i, '.webp');
  await yaz(yeni, webp);
  if (!DENE) await fs.unlink(tam(yol));
  toplam.sonra += webp.length;
  return { yeni, metin: `${kb(once.length)} → ${kb(webp.length)}` };
}

async function kapaklar() {
  const liste = [];
  for (const dosya of ['data/faaliyetler.json', 'data/blog.json']) {
    try {
      const veri = JSON.parse(await fs.readFile(tam(dosya), 'utf8'));
      for (const k of veri) if (k && typeof k.kapak === 'string' && /^images\/.+\.(?:jpe?g|png|webp)$/i.test(k.kapak)) liste.push(k.kapak);
    } catch (hata) {
      console.warn(`${dosya} okunamadı:`, hata.message);
    }
  }
  return [...new Set(liste)];
}

async function main() {
  console.log(DENE ? 'Deneme: hiçbir dosya yazılmayacak.\n' : '');

  console.log('1) Fotoğraflar');
  for (const klasor of FOTO_KLASORLERI) {
    for (const yol of await dosyalar(klasor)) {
      if (KOPYA.test(yol)) continue;
      if (!/\.jpe?g$/i.test(yol)) {
        console.log(`   ${yol}: JPEG değil, dokunulmadı`);
        continue;
      }
      console.log(`   ${yol}: ${await fotografiKucult(yol)}`);
    }
  }

  console.log('\n2) Kapak kopyaları');
  for (const kapak of await kapaklar()) {
    if (!(await varMi(kapak))) { console.log(`   ${kapak}: dosya yok, atlandı`); continue; }
    console.log(`   ${kapak}: ${await kapakKopyalari(kapak)}`);
  }

  console.log("\n3) PNG → WebP");
  const pngler = [...PNG_LISTESI, ...(await dosyalar(PNG_KLASORU)).filter((y) => /\.png$/i.test(y))];
  const degisim = new Map();
  for (const yol of pngler) {
    if (!(await varMi(yol))) continue;
    const { yeni, metin } = await pngdenWebp(yol);
    degisim.set(yol, yeni);
    console.log(`   ${yol} → ${yeni}: ${metin}`);
  }
  for (const dosya of YOL_GUNCELLENECEKLER) {
    let metin = await fs.readFile(tam(dosya), 'utf8');
    let sayi = 0;
    for (const [eski, yeni] of degisim) {
      const parcalar = metin.split(eski);
      sayi += parcalar.length - 1;
      metin = parcalar.join(yeni);
    }
    if (sayi) {
      if (!DENE) await fs.writeFile(tam(dosya), metin);
      console.log(`   ${dosya}: ${sayi} yol güncellendi`);
    }
  }

  console.log(`\nToplam (işlenen dosyalar ve yeni kopyalar): ${mb(toplam.once)} → ${mb(toplam.sonra)}`);
}

main().catch((hata) => {
  console.error(hata);
  process.exit(1);
});
