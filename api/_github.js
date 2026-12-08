// Site dosyalarını GitHub üzerinden okuyup yazar (yönetim paneli için).
// Her kayıt tek bir commit olur; Vercel bu commit'i görüp siteyi yeniden yayınlar.
//
// Vercel > Settings > Environment Variables:
//   GITHUB_TOKEN   yalnızca bu depoya erişen, "Contents: Read and write" izinli fine-grained token
//   GITHUB_REPO    (isteğe bağlı) "kullanici/depo"; yoksa Vercel'in bağlı deposu kullanılır
//   GITHUB_BRANCH  (isteğe bağlı) varsayılan "main"
import { createHash } from 'node:crypto';

const VARSAYILAN_DEPO = 'azizenesozturk/denden-site';
const DENEME = 4;

export class GithubHatasi extends Error {
  constructor(durum, mesaj) {
    super(`GitHub ${durum}: ${mesaj || 'bilinmeyen hata'}`);
    this.durum = durum;
  }
}

// Dosya, panel yüklendikten sonra başka bir yerden değişmiş.
export class CakismaHatasi extends Error {}

// Kayıtta kullanılan bir fotoğraf GitHub'da yok (yükleme yarım kalmış olabilir).
export class FotoBulunamadiHatasi extends Error {}

export function githubAyarli() {
  return Boolean(process.env.GITHUB_TOKEN);
}

function ayarlar() {
  const vercelDeposu = process.env.VERCEL_GIT_REPO_OWNER && process.env.VERCEL_GIT_REPO_SLUG
    ? `${process.env.VERCEL_GIT_REPO_OWNER}/${process.env.VERCEL_GIT_REPO_SLUG}`
    : '';
  return {
    api: (process.env.GITHUB_API_URL || 'https://api.github.com').replace(/\/+$/, ''),
    depo: process.env.GITHUB_REPO || vercelDeposu || VARSAYILAN_DEPO,
    dal: process.env.GITHUB_BRANCH || 'main',
    token: process.env.GITHUB_TOKEN || ''
  };
}

async function gh(yol, { yontem = 'GET', govde } = {}) {
  const { api, depo, token } = ayarlar();
  const yanit = await fetch(`${api}/repos/${depo}${yol}`, {
    method: yontem,
    headers: {
      Accept: 'application/vnd.github+json',
      Authorization: `Bearer ${token}`,
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'denden-yonetim-paneli',
      ...(govde ? { 'Content-Type': 'application/json' } : {})
    },
    body: govde ? JSON.stringify(govde) : undefined
  });
  if (!yanit.ok) {
    let mesaj = '';
    try {
      mesaj = (await yanit.json()).message || '';
    } catch (err) {
      mesaj = '';
    }
    throw new GithubHatasi(yanit.status, mesaj);
  }
  return yanit.json();
}

// Git'in dosya kimliği: GitHub'daki "sha" ile aynı sonucu verir.
export function gitBlobSha(icerik) {
  const veri = Buffer.isBuffer(icerik) ? icerik : Buffer.from(String(icerik), 'utf8');
  return createHash('sha1').update(`blob ${veri.length}\0`).update(veri).digest('hex');
}

function dalYolu(dal) {
  return dal.split('/').map(encodeURIComponent).join('/');
}

async function basDurum() {
  const { dal } = ayarlar();
  const ref = await gh(`/git/ref/heads/${dalYolu(dal)}`);
  const commit = await gh(`/git/commits/${ref.object.sha}`);
  return { commitSha: ref.object.sha, agacSha: commit.tree.sha };
}

// Depodaki bütün dosyalar: yol -> sha
async function dosyaListesi(agacSha) {
  const agac = await gh(`/git/trees/${agacSha}?recursive=1`);
  if (agac.truncated) throw new Error('Depo ağacı GitHub sınırını aştı.');
  const liste = new Map();
  for (const oge of agac.tree || []) {
    if (oge.type === 'blob') liste.set(oge.path, oge.sha);
  }
  return liste;
}

// Verilen dosyaları okur: { yol: { metin, sha } } (dosya yoksa metin ve sha null)
export async function dosyalariOku(yollar) {
  const { agacSha } = await basDurum();
  const liste = await dosyaListesi(agacSha);
  const sonuc = {};
  await Promise.all(yollar.map(async (yol) => {
    const sha = liste.get(yol);
    if (!sha) {
      sonuc[yol] = { metin: null, sha: null };
      return;
    }
    const blob = await gh(`/git/blobs/${sha}`);
    const metin = Buffer.from(blob.content || '', blob.encoding === 'base64' ? 'base64' : 'utf8').toString('utf8');
    sonuc[yol] = { metin, sha };
  }));
  return sonuc;
}

// Fotoğrafı commit'siz yükler; dönen sha kayıt sırasında dosya yoluna bağlanır.
export async function blobYukle(veri) {
  const sonuc = await gh('/git/blobs', {
    yontem: 'POST',
    govde: { content: veri.toString('base64'), encoding: 'base64' }
  });
  return sonuc.sha;
}

// JSON dosyasını yazar, yüklenen fotoğrafları yerlerine koyar, silinecekleri siler: tek commit.
// eskiSha, panelin okuduğu sürüm; dosya bu arada değiştiyse CakismaHatasi atılır.
export async function kaydet({ yol, metin, eskiSha, ekler = [], silinecekler = [], mesaj }) {
  const { dal } = ayarlar();
  const ekYollari = new Set(ekler.map((ek) => ek.yol));
  for (let deneme = 0; deneme < DENEME; deneme++) {
    const { commitSha, agacSha } = await basDurum();
    const liste = await dosyaListesi(agacSha);
    if ((liste.get(yol) || null) !== (eskiSha || null)) throw new CakismaHatasi();

    const girdiler = [
      { path: yol, mode: '100644', type: 'blob', content: metin },
      ...ekler.map((ek) => ({ path: ek.yol, mode: '100644', type: 'blob', sha: ek.sha })),
      ...silinecekler
        .filter((sil) => sil !== yol && !ekYollari.has(sil) && liste.has(sil))
        .map((sil) => ({ path: sil, mode: '100644', type: 'blob', sha: null }))
    ];
    let agac;
    try {
      agac = await gh('/git/trees', { yontem: 'POST', govde: { base_tree: agacSha, tree: girdiler } });
    } catch (err) {
      if (err instanceof GithubHatasi && err.durum === 422 && ekler.length) throw new FotoBulunamadiHatasi();
      throw err;
    }
    const commit = await gh('/git/commits', {
      yontem: 'POST',
      govde: { message: mesaj, tree: agac.sha, parents: [commitSha] }
    });
    try {
      await gh(`/git/refs/heads/${dalYolu(dal)}`, { yontem: 'PATCH', govde: { sha: commit.sha, force: false } });
      return { commitSha: commit.sha, sha: gitBlobSha(metin) };
    } catch (err) {
      // Araya başka bir commit girdi (ör. bilgisayardan push): baştan, güncel hal üzerinden dene.
      if (err instanceof GithubHatasi && (err.durum === 422 || err.durum === 409)) continue;
      throw err;
    }
  }
  throw new Error('GitHub dalı üst üste değişti, kayıt yapılamadı.');
}
