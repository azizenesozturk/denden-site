// Menüdeki logoya sayfaya özgü yüz ifadesi verir: göz kırparak normal gözlerden sayfanın ifadesine geçer.
(function () {
  const kafa = document.querySelector('.logo-kafa');
  if (!kafa) return;
  const goz = kafa.querySelector('.logo-goz');
  if (!goz) return;

  const ifade = kafa.dataset.ifade || 'normal';
  const azHareket = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const animasyonVar = typeof goz.animate === 'function';
  let kirpiyor = false;

  goz.style.transformOrigin = '70.8% 58.6%';

  async function gozKirp(yeniSrc) {
    if (azHareket || !animasyonVar) {
      if (yeniSrc) goz.src = yeniSrc;
      return;
    }
    if (kirpiyor) {
      // Fareyle başlamış bir kırpma sürüyorsa ifade değişimini onun bitişine ertele.
      if (yeniSrc) setTimeout(() => { gozKirp(yeniSrc); }, 250);
      return;
    }
    kirpiyor = true;
    try {
      const kapan = goz.animate(
        [{ transform: 'scaleY(1)' }, { transform: 'scaleY(0.08)' }],
        { duration: 90, easing: 'ease-in', fill: 'forwards' }
      );
      await kapan.finished;
      if (yeniSrc) goz.src = yeniSrc;
      const acil = goz.animate(
        [{ transform: 'scaleY(0.08)' }, { transform: 'scaleY(1)' }],
        { duration: 120, easing: 'ease-out' }
      );
      kapan.cancel();
      await acil.finished;
    } catch (e) {
      if (yeniSrc) goz.src = yeniSrc;
    } finally {
      kirpiyor = false;
    }
  }

  // Masaüstünde fare logonun üstüne gelince bir kez göz kırpar (ifade aynı kalır).
  if (window.matchMedia('(hover: hover) and (pointer: fine)').matches) {
    kafa.addEventListener('mouseenter', () => { gozKirp(); });
  }

  if (ifade === 'normal') return;

  const src = '/images/logo-ifade/goz-' + ifade + '.png';
  const onYukle = new Image();
  onYukle.src = src;
  const hazir = typeof onYukle.decode === 'function'
    ? onYukle.decode()
    : new Promise((coz, reddet) => { onYukle.onload = coz; onYukle.onerror = reddet; });

  hazir.then(() => {
    if (azHareket) { goz.src = src; return; }
    setTimeout(() => { gozKirp(src); }, 400);
  }).catch(() => { /* Yüklenemezse normal gözler kalır. */ });
})();
