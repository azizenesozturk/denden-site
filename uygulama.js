// Telefona kurulabilir site: sw.js'i kaydeder, "Ana ekrana ekle" düğmesini ve "İnternet yok" yazısını koyar.
// index.html, faaliyetler.html ve faaliyet-detay.html kullanır (defer).
(function () {
  const el = (etiket, sinif, metin) => {
    const e = document.createElement(etiket);
    e.className = sinif;
    e.textContent = metin;
    return e;
  };

  // ---------- İnternet yok yazısı ----------
  const serit = el('p', 'hidden fixed z-[1200] left-1/2 -translate-x-1/2 bottom-3 w-max max-w-[calc(100%-24px)] bg-card text-krem text-sm text-center rounded-lg border border-accent px-4 py-2 shadow-lg pointer-events-none', '');
  serit.setAttribute('role', 'status');
  const yaz = (metin) => {
    serit.textContent = metin;
    serit.classList.toggle('hidden', !metin);
  };
  const internetYok = () => yaz('İnternet yok, kayıtlı bilgiler gösteriliyor.');
  document.body.append(serit);
  if (navigator.onLine === false) internetYok();
  window.addEventListener('offline', internetYok);
  window.addEventListener('online', () => yaz(''));

  // ---------- Kayıt ----------
  if ('serviceWorker' in navigator && window.isSecureContext) {
    const sw = navigator.serviceWorker;
    const ilk = !sw.controller;
    sw.addEventListener('message', (e) => {
      if (!e.data || !e.data.kayitli) return;
      if (navigator.onLine === false) internetYok();
      else yaz('İnternet yok ya da çok yavaş, kayıtlı bilgiler gösteriliyor.');
    });
    sw.startMessages();
    // Sayfanın açılmasını yavaşlatmasın
    const kaydet = async () => {
      try {
        const kayitli = await sw.register('/sw.js', { updateViaCache: 'none' });
        // Ana ekrandan açılan site günlerce açık kalabilir: geri dönülünce yeni sürüme bakılsın
        document.addEventListener('visibilitychange', () => {
          if (document.visibilityState === 'visible') kayitli.update().catch(() => {});
        });
        const kayit = await sw.ready;
        const fotolar = ilk
          ? performance.getEntriesByType('resource').map((r) => r.name).filter((a) => a.startsWith(location.origin + '/images/'))
          : [];
        kayit.active.postMessage({ tazele: !ilk, fotolar });
      } catch (err) {
        console.warn('İnternetsiz açılma kurulamadı:', err);
      }
    };
    if (document.readyState === 'complete') kaydet(); else window.addEventListener('load', kaydet);
  }

  // ---------- Ana ekrana ekle ----------
  const altBilgi = document.querySelector('footer');
  const kurulu = window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  if (!altBilgi || kurulu) return;
  const kutu = el('div', 'hidden text-center px-6 pb-6', '');
  const dugme = el('button', 'min-h-[44px] text-sm font-semibold rounded-lg px-4 border border-accent/50 text-accent hover:bg-accent/10 transition', 'Ana ekrana ekle');
  dugme.type = 'button';
  const tarif = el('p', 'hidden mt-3 text-text text-sm', 'Safari’de Paylaş düğmesine bas, sonra "Ana Ekrana Ekle"yi seç.');
  kutu.append(dugme, tarif);
  altBilgi.insertBefore(kutu, altBilgi.lastElementChild);

  let istem = null; // Android/Chrome'un kurulum penceresi
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    istem = e;
    kutu.classList.remove('hidden');
  });
  window.addEventListener('appinstalled', () => kutu.classList.add('hidden'));
  // iPhone ve iPad kurulum penceresi açtırmaz; tarif gösterilir (yeni iPad kendini Mac diye tanıtır)
  const elma = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  if (elma) {
    kutu.classList.remove('hidden');
    dugme.setAttribute('aria-expanded', 'false');
  }
  dugme.addEventListener('click', async () => {
    if (istem) {
      const pencere = istem;
      istem = null; // bir kez kullanılabilir; vazgeçilirse tarayıcı yeniden haber verir
      kutu.classList.add('hidden');
      try { await pencere.prompt(); } catch (err) { console.warn('Kurulum penceresi açılamadı:', err); }
    } else {
      const acik = tarif.classList.toggle('hidden') === false;
      dugme.setAttribute('aria-expanded', String(acik));
    }
  });
})();
