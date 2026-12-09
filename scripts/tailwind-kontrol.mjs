// Tailwind sınıf kontrolü: HTML ve JS'te geçen Tailwind'e benzeyen sınıfları toplar, derlenmiş
// css/site.css'te karşılığı olmayanları listeler. Önce: npm run build:css
//   node scripts/tailwind-kontrol.mjs
// Sayfaların kendi <style> bloklarındaki, harita.js'in eklediği ve editor/editor.css'teki sınıflar
// Tailwind değildir; bunlar "özel sınıf" sayılır ve eksik listesine girmez.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const KOK = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const oku = (yol) => fs.readFileSync(path.join(KOK, yol), 'utf8');
const listele = (klasor, uzanti) => fs.readdirSync(path.join(KOK, klasor))
  .filter((ad) => ad.endsWith(uzanti)).map((ad) => (klasor === '.' ? ad : `${klasor}/${ad}`));

const HTML = listele('.', '.html');
const JS = [...listele('.', '.js'), ...listele('admin', '.js'), ...listele('editor', '.js')]
  .filter((yol) => yol !== 'tailwind.config.js');

// Derlenmiş CSS'teki sınıf adları (kaçışlar çözülür: md\:grid → md:grid)
function cssSiniflari(css) {
  const siniflar = new Set();
  const kalip = /\.((?:\\.|[A-Za-z0-9_-])+)/g;
  for (const m of css.matchAll(kalip)) siniflar.add(m[1].replace(/\\(.)/g, '$1'));
  return siniflar;
}

const tailwind = cssSiniflari(oku('css/site.css'));
// Özel (Tailwind dışı) sınıflar: <style> blokları, harita.js stili, editor.css
const ozelCss = [
  ...HTML.flatMap((f) => [...oku(f).matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map((m) => m[1])),
  ...JS.map(oku).flatMap((s) => [...s.matchAll(/`([^`]*\{[^`]*\}[^`]*)`/g)].map((m) => m[1])),
  oku('editor/editor.css')
].join('\n');
const ozel = cssSiniflari(ozelCss);

// Tailwind'e benzeyen jeton: varyant önekleri, köşeli parantezli değerler, bilinen kökler
const KOKLER = /^-?(?:[a-z]+:)*!?-?(?:bg|text|border|divide|ring|outline|fill|stroke|from|via|to|shadow|opacity|w|h|min-w|min-h|max-w|max-h|size|p|px|py|pt|pb|pl|pr|ps|pe|m|mx|my|mt|mb|ml|mr|ms|me|gap|gap-x|gap-y|space-x|space-y|inset|inset-x|inset-y|top|left|right|bottom|start|end|z|flex|grow|shrink|basis|order|grid|grid-cols|grid-rows|col|col-span|row|row-span|auto-cols|auto-rows|justify|justify-items|justify-self|items|content|self|place-content|place-items|place-self|rounded|rounded-t|rounded-b|rounded-l|rounded-r|rounded-tl|rounded-tr|rounded-bl|rounded-br|font|leading|tracking|line-clamp|whitespace|break|truncate|underline|decoration|underline-offset|uppercase|lowercase|capitalize|italic|align|list|object|overflow|overflow-x|overflow-y|overscroll|scroll|snap|touch|select|cursor|pointer-events|resize|transition|duration|ease|delay|animate|transform|translate-x|translate-y|scale|scale-x|scale-y|rotate|skew-x|skew-y|origin|blur|backdrop-blur|backdrop|brightness|contrast|grayscale|drop-shadow|filter|mix-blend|aspect|columns|table|sr-only|not-sr-only|visible|invisible|collapse|static|fixed|absolute|relative|sticky|block|inline|inline-block|inline-flex|inline-grid|hidden|contents|isolate|container|tabular-nums|antialiased|accent|caret|will-change|appearance|box|float|clear|indent|hyphens|sr)(?:-|$)/;

const TEK_SOZCUK = new Set(['flex', 'grid', 'block', 'inline', 'hidden', 'contents', 'table', 'static', 'fixed', 'absolute',
  'relative', 'sticky', 'visible', 'invisible', 'collapse', 'truncate', 'underline', 'uppercase', 'lowercase', 'capitalize',
  'italic', 'grow', 'shrink', 'border', 'rounded', 'shadow', 'transition', 'transform', 'filter', 'blur', 'isolate',
  'container', 'antialiased', 'resize', 'grayscale', 'invert', 'sepia', 'outline', 'ring', 'ordinal', 'overline', 'hyphens']);
// Sınıf adına benzeyen ama sınıf olmayan (JS seçenek değeri vb.) jetonlar
const SINIF_DEGIL = new Set([
  'from-image',   // admin/foto.js: createImageBitmap seçeneği
  'hidden-audio', // hakkimda.html: stilsiz işaret sınıfı (Tailwind değil, CDN'de de stili yoktu)
  'z-index'       // harita.js açıklaması
]);

function jetonlar(metin) {
  return metin.split(/\s+/).map((j) => j.trim()).filter(Boolean);
}

// HTML: class="..." ; JS: her dize (tırnak ve şablon) parça parça
function adaylar(yol) {
  const s = oku(yol);
  const kume = new Map();
  const ekle = (jeton) => {
    if (!/^[!-]?[a-z0-9:[\]#%./_()-]+$/i.test(jeton)) return;
    if (/\$\{|\(|^\d|\.(?:html|js|json|png|jpe?g|webp)$/i.test(jeton)) return;
    if (!KOKLER.test(jeton)) return;
    if (/:$/.test(jeton) || SINIF_DEGIL.has(jeton)) return; // CSS özelliği (ör. "z-index:"), sınıf değil
    // Tek sözcüklük jetonlardan yalnızca gerçekten tek başına Tailwind sınıfı olanlar
    if (!/[-:[]/.test(jeton.replace(/^!/, '')) && !TEK_SOZCUK.has(jeton.replace(/^!/, ''))) return;
    kume.set(jeton, (kume.get(jeton) || 0) + 1);
  };
  if (yol.endsWith('.html')) {
    for (const m of s.matchAll(/\bclass\s*=\s*"([^"]*)"/g)) jetonlar(m[1].replace(/\$\{[^}]*\}/g, ' ')).forEach(ekle);
    for (const m of s.matchAll(/\bclass\s*=\s*'([^']*)'/g)) jetonlar(m[1].replace(/\$\{[^}]*\}/g, ' ')).forEach(ekle);
  }
  // Betik içindeki dizeler (HTML'deki <script>'ler dahil)
  const kod = yol.endsWith('.html') ? [...s.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g)].map((m) => m[1]).join('\n') : s;
  for (const m of kod.matchAll(/(['"`])((?:\\.|(?!\1)[^\\])*)\1/g)) {
    jetonlar(m[2].replace(/\$\{[^}]*\}/g, ' ').replace(/class(Name)?\s*=\s*\\?["']/g, ' ').replace(/["'<>]/g, ' ')).forEach(ekle);
  }
  return kume;
}

const eksik = new Map(); // sınıf → dosyalar
let toplam = 0;
for (const yol of [...HTML, ...JS]) {
  for (const sinif of adaylar(yol).keys()) {
    toplam++;
    const yalin = sinif.replace(/^!/, '');
    if (tailwind.has(yalin) || ozel.has(yalin)) continue;
    if (!eksik.has(yalin)) eksik.set(yalin, new Set());
    eksik.get(yalin).add(yol);
  }
}

console.log(`${toplam} aday sınıf tarandı; css/site.css'te ${tailwind.size} sınıf var.`);
if (!eksik.size) {
  console.log('Karşılığı olmayan Tailwind sınıfı yok.');
} else {
  console.log(`Karşılığı olmayan ${eksik.size} jeton (bir kısmı sınıf olmayan sıradan sözcük olabilir):`);
  for (const [sinif, dosyalar] of [...eksik].sort()) console.log(`  ${sinif}  ←  ${[...dosyalar].join(', ')}`);
}
process.exitCode = eksik.size ? 1 : 0;
