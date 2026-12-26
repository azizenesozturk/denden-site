// admin.html "Çizimler" sekmesi: onay bekleyen çizimleri yayınla ya da sil,
// galeridekileri kaldır. Giriş ve çıkış admin/panel.js'te; şifre o oturumda saklanır.
import { cizimCanvas } from './galeri-ortak.js';

(() => {
  'use strict';

  const API = '/api/yonetim';
  const ANAHTAR = 'dendenYonetimSifresi';
  const DAMA = "background-color:#E9E1CF";
  const $ = (id) => document.getElementById(id);
  if (!$('cizimPanel')) return;

  // Bilgisayardaki deneme sunucusunda bu servis yoktur (404): hata yerine sakin bir bilgi gösterilir. Canlıyı etkilemez.
  const yereldeYok = (durum) => durum === 404 && ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);

  let sonSifre = '';
  let veri = { bekleyenler: [], yayinda: [] };
  let yuklendi = false;
  let yukleniyor = false;

  function sifre() {
    try {
      return sessionStorage.getItem(ANAHTAR) || sonSifre;
    } catch (error) {
      return sonSifre;
    }
  }

  function oturumDustu() {
    document.dispatchEvent(new CustomEvent('yonetim:oturum-dustu'));
  }

  async function istek(yontem, govde) {
    const yanit = await fetch(API, {
      method: yontem,
      headers: {
        Authorization: 'Bearer ' + sifre(),
        ...(govde ? { 'Content-Type': 'application/json' } : {})
      },
      body: govde ? JSON.stringify(govde) : undefined
    });
    let sonuc = null;
    try {
      sonuc = await yanit.json();
    } catch (error) {
      sonuc = null;
    }
    if (!yanit.ok || !sonuc || !sonuc.ok) {
      const hata = new Error((sonuc && sonuc.hata) || 'İşlem yapılamadı (' + yanit.status + ').');
      hata.durum = yanit.status;
      throw hata;
    }
    return sonuc;
  }

  function mesaj(metin, hataMi = false) {
    const el = $('cizimMesaj');
    el.textContent = metin || '';
    el.classList.toggle('text-danger-yazi', hataMi);
    el.classList.toggle('text-highlight', !hataMi);
  }

  function zamanYaz(iso) {
    const tarih = new Date(iso);
    if (Number.isNaN(tarih.getTime())) return '';
    return tarih.toLocaleString('tr-TR', { dateStyle: 'medium', timeStyle: 'short' });
  }

  function resimKutusu(cizim, sinif) {
    const kutu = document.createElement('div');
    kutu.className = sinif;
    kutu.setAttribute('style', DAMA);
    const canvas = cizimCanvas(cizim, 'block w-full h-full');
    canvas.style.imageRendering = 'pixelated';
    kutu.appendChild(canvas);
    return kutu;
  }

  function dugme(metin, sinif, tiklayinca) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = sinif;
    btn.textContent = metin;
    btn.addEventListener('click', () => tiklayinca(btn));
    return btn;
  }

  function bekleyenKart(cizim) {
    const kart = document.createElement('article');
    kart.className = 'bg-card rounded-xl p-3 flex gap-3';
    kart.appendChild(resimKutusu(cizim, 'w-28 h-28 shrink-0 rounded-lg overflow-hidden'));

    const bilgi = document.createElement('div');
    bilgi.className = 'min-w-0 flex-1 flex flex-col gap-1';
    const ad = document.createElement('p');
    ad.className = 'text-heading font-bold truncate';
    ad.textContent = cizim.ad || 'İsimsiz';
    const zaman = document.createElement('p');
    zaman.className = 'text-text/70 text-xs';
    zaman.textContent = zamanYaz(cizim.tarih);
    bilgi.appendChild(ad);
    bilgi.appendChild(zaman);
    if (cizim.not) {
      const not = document.createElement('p');
      not.className = 'text-text text-sm break-words whitespace-pre-line';
      not.textContent = cizim.not;
      bilgi.appendChild(not);
    }
    const dugmeler = document.createElement('div');
    dugmeler.className = 'flex gap-2 mt-auto pt-2';
    dugmeler.appendChild(dugme('Yayınla', 'bg-highlight text-bg font-bold px-3 py-2 rounded-lg text-sm flex-1',
      (btn) => islemYap('yayinla', cizim, btn)));
    dugmeler.appendChild(dugme('Sil', 'bg-danger text-white font-bold px-3 py-2 rounded-lg text-sm',
      (btn) => islemYap('sil', cizim, btn)));
    bilgi.appendChild(dugmeler);
    kart.appendChild(bilgi);
    return kart;
  }

  function yayindaKart(cizim) {
    const kart = document.createElement('article');
    kart.className = 'bg-card rounded-xl p-2 flex flex-col gap-2';
    kart.appendChild(resimKutusu(cizim, 'aspect-square rounded-lg overflow-hidden'));
    const ad = document.createElement('p');
    ad.className = 'text-text text-sm font-semibold truncate';
    ad.textContent = cizim.ad || 'İsimsiz';
    kart.appendChild(ad);
    kart.appendChild(dugme('Galeriden kaldır', 'text-danger-yazi text-xs font-semibold border border-danger/60 rounded-lg py-2',
      (btn) => islemYap('kaldir', cizim, btn)));
    return kart;
  }

  function bosYazi(metin) {
    const p = document.createElement('p');
    p.className = 'text-text/70 text-sm col-span-full';
    p.textContent = metin;
    return p;
  }

  function listeleriCiz() {
    const bekleyen = $('bekleyenListe');
    const yayinda = $('yayindaListe');
    bekleyen.innerHTML = '';
    yayinda.innerHTML = '';
    if (veri.bekleyenler.length) veri.bekleyenler.forEach((c) => bekleyen.appendChild(bekleyenKart(c)));
    else bekleyen.appendChild(bosYazi('Onay bekleyen çizim yok.'));
    if (veri.yayinda.length) veri.yayinda.forEach((c) => yayinda.appendChild(yayindaKart(c)));
    else yayinda.appendChild(bosYazi('Galeride henüz çizim yok.'));
    $('cizimOzet').textContent = veri.bekleyenler.length + ' çizim onay bekliyor, galeride ' +
      veri.yayinda.length + ' çizim var.';
  }

  async function yukle() {
    if (yukleniyor) return;
    yukleniyor = true;
    const yenile = $('cizimYenile');
    yenile.disabled = true;
    if (!yuklendi) $('cizimOzet').textContent = 'Yükleniyor…';
    try {
      const sonuc = await istek('GET');
      veri = {
        bekleyenler: Array.isArray(sonuc.bekleyenler) ? sonuc.bekleyenler : [],
        yayinda: Array.isArray(sonuc.yayinda) ? sonuc.yayinda : []
      };
      yuklendi = true;
      mesaj('');
      listeleriCiz();
    } catch (error) {
      if (error.durum === 401 || error.durum === 429) {
        oturumDustu();
        return;
      }
      if (yereldeYok(error.durum)) {
        mesaj('');
        $('cizimOzet').textContent = 'Çizimler yalnızca canlı sitede görünür.';
        ['bekleyenListe', 'yayindaListe'].forEach((id) => $(id).replaceChildren(bosYazi('Henüz çizim yok.')));
        return;
      }
      if (!yuklendi) $('cizimOzet').textContent = '';
      mesaj(error.message, true);
    } finally {
      yukleniyor = false;
      yenile.disabled = false;
    }
  }

  async function islemYap(islem, cizim, btn) {
    const ad = cizim.ad || 'İsimsiz';
    if (islem === 'sil' && !window.confirm('"' + ad + '" adlı kişinin çizimi silinsin mi? Bu geri alınamaz.')) return;
    if (islem === 'kaldir' && !window.confirm('"' + ad + '" adlı kişinin çizimi galeriden kaldırılsın mı?')) return;
    const eski = btn.textContent;
    btn.disabled = true;
    btn.textContent = '…';
    try {
      const sonuc = await istek('POST', { islem, id: cizim.id });
      if (islem === 'yayinla') {
        veri.bekleyenler = veri.bekleyenler.filter((c) => c.id !== cizim.id);
        veri.yayinda = [sonuc.cizim || cizim, ...veri.yayinda.filter((c) => c.id !== cizim.id)];
        mesaj('Yayınlandı. Galeride 1-2 dakika içinde görünür.');
      } else if (islem === 'sil') {
        veri.bekleyenler = veri.bekleyenler.filter((c) => c.id !== cizim.id);
        mesaj('Çizim silindi.');
      } else {
        veri.yayinda = veri.yayinda.filter((c) => c.id !== cizim.id);
        mesaj('Galeriden kaldırıldı.');
      }
      listeleriCiz();
    } catch (error) {
      btn.disabled = false;
      btn.textContent = eski;
      if (error.durum === 401) {
        oturumDustu();
        return;
      }
      mesaj(error.message, true);
    }
  }

  $('cizimYenile').addEventListener('click', () => {
    mesaj('');
    yukle();
  });

  // Panel bu sekmeyi açınca (ya da giriş yapılınca sekme zaten açıksa) liste ilk kez getirilir.
  function oturumAcildi(event) {
    if (event.detail && event.detail.sifre) sonSifre = event.detail.sifre;
  }
  document.addEventListener('yonetim:cizimler', (event) => {
    oturumAcildi(event);
    if (!yuklendi) yukle();
  });
  document.addEventListener('yonetim:giris', (event) => {
    oturumAcildi(event);
    if (!yuklendi && !$('bolum-cizim').classList.contains('hidden')) yukle();
  });
  document.addEventListener('yonetim:cikis', () => {
    sonSifre = '';
    yuklendi = false;
    veri = { bekleyenler: [], yayinda: [] };
    $('bekleyenListe').innerHTML = '';
    $('yayindaListe').innerHTML = '';
    $('cizimOzet').textContent = '';
    mesaj('');
  });
})();
