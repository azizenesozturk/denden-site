// Çiz sayfasının altındaki galeri: onaylanan çizimleri gösterir.
import { cizimCanvas, tarihYaz } from './galeri-ortak.js';

(() => {
  'use strict';

  const SAYFA = 24;
  const liste = document.getElementById('galeriListe');
  const durum = document.getElementById('galeriDurum');
  const dahaFazla = document.getElementById('galeriDahaFazla');
  if (!liste) return;

  let cizimler = [];
  let gosterilen = 0;

  function durumYaz(metin) {
    durum.textContent = metin;
    durum.hidden = !metin;
  }

  function kart(cizim) {
    const figure = document.createElement('figure');
    figure.className = 'galeri-kart';
    const resim = document.createElement('div');
    resim.className = 'galeri-resim';
    resim.appendChild(cizimCanvas(cizim));
    const alt = document.createElement('figcaption');
    const ad = document.createElement('span');
    ad.className = 'galeri-ad';
    ad.textContent = cizim.ad || 'İsimsiz';
    const tarih = document.createElement('span');
    tarih.className = 'galeri-tarih';
    tarih.textContent = tarihYaz(cizim.tarih);
    alt.appendChild(ad);
    alt.appendChild(tarih);
    figure.appendChild(resim);
    figure.appendChild(alt);
    return figure;
  }

  function devamGoster() {
    const parca = cizimler.slice(gosterilen, gosterilen + SAYFA);
    parca.forEach((cizim) => liste.appendChild(kart(cizim)));
    gosterilen += parca.length;
    dahaFazla.hidden = gosterilen >= cizimler.length;
  }

  dahaFazla.addEventListener('click', devamGoster);

  durumYaz('Galeri yükleniyor…');
  fetch('/api/galeri', { headers: { Accept: 'application/json' } })
    .then((yanit) => (yanit.ok ? yanit.json() : Promise.reject(new Error('HTTP ' + yanit.status))))
    .then((veri) => {
      cizimler = Array.isArray(veri && veri.cizimler) ? veri.cizimler : [];
      if (!cizimler.length) {
        durumYaz('Henüz galeride çizim yok. İlk sen ol!');
        return;
      }
      durumYaz('');
      devamGoster();
    })
    .catch((error) => {
      console.error('Galeri yüklenemedi:', error);
      durumYaz('Galeri şu an yüklenemedi.');
    });
})();
