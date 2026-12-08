// admin.html "Çizimler" sekmesi: onay bekleyen çizimleri yayınla ya da sil,
// galeridekileri kaldır. Şifre yalnızca bu sekme açıkken tarayıcıda tutulur.
import { cizimCanvas } from './galeri-ortak.js';

(() => {
  'use strict';

  const API = '/api/yonetim';
  const ANAHTAR = 'dendenYonetimSifresi';
  const DAMA = "background-color:#fff;background-image:url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='2' height='2' shape-rendering='crispEdges'%3E%3Crect width='2' height='2' fill='%23ffffff'/%3E%3Crect width='1' height='1' fill='%23e3e7ee'/%3E%3Crect x='1' y='1' width='1' height='1' fill='%23e3e7ee'/%3E%3C/svg%3E\");background-size:6.25% 6.25%";
  const $ = (id) => document.getElementById(id);
  const girisFormu = $('cizimGiris');
  if (!girisFormu) return;

  let sifre = '';
  try {
    sifre = sessionStorage.getItem(ANAHTAR) || '';
  } catch (error) {
    sifre = '';
  }
  let veri = { bekleyenler: [], yayinda: [] };
  let acildi = false;

  function sifreSakla(deger) {
    sifre = deger;
    try {
      if (deger) sessionStorage.setItem(ANAHTAR, deger);
      else sessionStorage.removeItem(ANAHTAR);
    } catch (error) {
      // Depolama kapalıysa şifre yalnızca bu sayfada kalır.
    }
  }

  async function istek(yontem, govde) {
    const yanit = await fetch(API, {
      method: yontem,
      headers: {
        Authorization: 'Bearer ' + sifre,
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
    el.classList.toggle('text-danger', hataMi);
    el.classList.toggle('text-highlight', !hataMi);
  }

  function girisGoster(hataMetni) {
    $('cizimPanel').classList.add('hidden');
    girisFormu.classList.remove('hidden');
    $('cizimGirisHata').textContent = hataMetni || '';
  }

  function panelGoster() {
    girisFormu.classList.add('hidden');
    $('cizimPanel').classList.remove('hidden');
    $('cizimGirisHata').textContent = '';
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
    kart.appendChild(dugme('Galeriden kaldır', 'text-danger text-xs font-semibold border border-danger/60 rounded-lg py-2',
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
    const yenile = $('cizimYenile');
    yenile.disabled = true;
    try {
      const sonuc = await istek('GET');
      veri = {
        bekleyenler: Array.isArray(sonuc.bekleyenler) ? sonuc.bekleyenler : [],
        yayinda: Array.isArray(sonuc.yayinda) ? sonuc.yayinda : []
      };
      panelGoster();
      listeleriCiz();
      return true;
    } catch (error) {
      if (error.durum === 401 || error.durum === 429) {
        sifreSakla('');
        girisGoster(error.message);
      } else if (!$('cizimPanel').classList.contains('hidden')) {
        mesaj(error.message, true);
      } else {
        girisGoster(error.message);
      }
      return false;
    } finally {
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
        sifreSakla('');
        girisGoster('Oturum düştü, şifreni tekrar gir.');
        return;
      }
      mesaj(error.message, true);
    }
  }

  girisFormu.addEventListener('submit', async (event) => {
    event.preventDefault();
    const girilen = $('cizimSifre').value;
    if (!girilen) {
      $('cizimGirisHata').textContent = 'Şifreni yaz.';
      return;
    }
    const btn = $('cizimGirisBtn');
    btn.disabled = true;
    btn.textContent = 'Kontrol ediliyor…';
    sifreSakla(girilen);
    const basarili = await yukle();
    btn.disabled = false;
    btn.textContent = 'Giriş';
    if (basarili) {
      $('cizimSifre').value = '';
      mesaj('');
    }
  });

  $('cizimYenile').addEventListener('click', () => {
    mesaj('');
    yukle();
  });

  $('cizimCikis').addEventListener('click', () => {
    sifreSakla('');
    veri = { bekleyenler: [], yayinda: [] };
    girisGoster('');
  });

  // Sekme ilk açıldığında kayıtlı şifre varsa listeyi getir.
  const sekme = document.querySelector('.tabBtn[data-tab="cizim"]');
  sekme.addEventListener('click', () => {
    if (acildi) return;
    acildi = true;
    if (sifre) yukle();
  });

  // E-postadaki bağlantı (admin.html#cizimler) bu sekmeyi doğrudan açar.
  if (window.location.hash === '#cizimler') sekme.click();
})();
