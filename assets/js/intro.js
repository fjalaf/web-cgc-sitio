// Lo que tiene que resolverse antes del primer dibujo. Va en el <head> sin defer.
// 1. Alturas que main.js cambiaría después (al recargar corrían la página): clase .js y --alto-obras.
// 2. Entrada de la portada: foto sola → velo y texto → header → botones. Las animaciones están en styles.css.
//    Si falla, la portada se ve completa.
(function () {
  const html = document.documentElement;
  html.classList.add('js');
  const CLAVE = 'cgc-intro';
  let vista = null;
  try {
    // Reserva el alto que tenía la grilla de obras: se llena después y, al recargar, corría la página
    const [ancho, alto] = JSON.parse(sessionStorage.getItem('cgc-alto-obras')) || [];
    if (ancho === window.innerWidth) html.style.setProperty('--alto-obras', `${alto}px`);
    vista = sessionStorage.getItem(CLAVE); // posición en la que quedó la página
    sessionStorage.setItem(CLAVE, 0);
    // Recargar estando arriba la repite; volver desde otra página o recargar a mitad del sitio, no
    window.addEventListener('pagehide', () => sessionStorage.setItem(CLAVE, window.scrollY));
  } catch (err) { return; } // sin almacenamiento no se puede saber si ya la vio: no se muestra

  const entrada = performance.getEntriesByType('navigation')[0];
  const recarga = Boolean(entrada) && entrada.type === 'reload';
  if (recarga && vista >= 10) volverA(Number(vista));
  if (vista !== null && !(recarga && vista < 10)) return;
  if (location.hash && location.hash !== '#inicio') return;
  if (!document.getAnimations || matchMedia('(prefers-reduced-motion: reduce)').matches) return;

  // Al recargar, Chrome a veces ubica mal la página (volvía 2340 px más arriba) y pisa cualquier corrección.
  // Por eso la posición la repone el sitio, salvo que la persona ya se haya movido. Después el navegador retoma el control
  function volverA(y) {
    history.scrollRestoration = 'manual';
    const alNavegador = () => { history.scrollRestoration = 'auto'; };
    window.addEventListener('pagehide', alNavegador);
    window.addEventListener('load', () => setTimeout(alNavegador, 500));
    let seMovio = false;
    ['wheel', 'touchstart', 'pointerdown', 'keydown'].forEach((g) => window.addEventListener(g, () => { seMovio = true; }, { passive: true, once: true }));
    const reponer = () => {
      if (!seMovio && Math.abs(window.scrollY - y) > 1) window.scrollTo({ top: y, behavior: 'instant' });
    };
    // Mientras el HTML llega la página es corta: baja hasta donde puede y sigue en el próximo cuadro
    const seguir = () => { reponer(); if (document.readyState === 'loading') requestAnimationFrame(seguir); };
    requestAnimationFrame(seguir);
    document.addEventListener('readystatechange', reponer, { once: true });
  }

  html.classList.add('intro');
  // Empieza arriba de todo: al recargar, el navegador restauraba unos píxeles de más
  history.scrollRestoration = 'manual';
  window.addEventListener('pagehide', () => { history.scrollRestoration = 'auto'; });
  const GESTOS = ['wheel', 'touchstart', 'pointerdown', 'keydown', 'scroll'] /* scroll: arrastrar la barra */;
  const pasos = () => document.getAnimations().filter((a) => (a.animationName || '').startsWith('intro-'));
  let apurada = false;
  let enMarcha = false;

  function terminar() {
    GESTOS.forEach((g) => window.removeEventListener(g, completar));
    html.classList.remove('intro', 'intro--lista');
    history.scrollRestoration = 'auto';
    document.dispatchEvent(new Event('intro-fin'));
  }

  function arrancar() {
    if (enMarcha) return;
    enMarcha = true;
    html.classList.add('intro--lista');
    const lista = pasos();
    if (apurada) lista.forEach((a) => a.updatePlaybackRate(10));
    Promise.allSettled(lista.map((a) => a.finished)).then(terminar);
  }

  // Cualquier gesto de la persona la completa enseguida
  function completar() {
    if (apurada) return;
    apurada = true;
    if (enMarcha) pasos().forEach((a) => a.updatePlaybackRate(10));
    else if (document.readyState !== 'loading') arrancar();
  }
  GESTOS.forEach((g) => window.addEventListener(g, completar, { passive: true }));

  // Arranca con la foto cargada, o a los 2 s si la conexión es lenta
  const documento = new Promise((listo) => document.addEventListener('readystatechange', listo, { once: true }));
  const foto = new Promise((listo) => {
    document.addEventListener('load', (e) => {
      if (e.target.matches && e.target.matches('.slide.is-active img')) listo();
    }, true);
  });
  const tope = new Promise((listo) => setTimeout(listo, 2000));
  documento.then(() => (apurada ? null : Promise.race([foto, tope]))).then(arrancar);
})();
