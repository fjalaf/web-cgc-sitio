/* Medición anónima: cuenta en memoria y envía solo sumas a medir.php, cada 30 s de uso y al salir de la página.
   Sin cookies ni identificadores. Qué se cuenta y por qué: docs/DECISIONES.md. */
(() => {
  'use strict';
  if (!/^(www\.)?cgcconstrucciones\.com\.ar$/.test(location.hostname)) return;
  if (navigator.webdriver || /bot|crawl|spider|headless|lighthouse/i.test(navigator.userAgent)) return;
  // Para no contar al equipo: abrir el sitio una vez con ?nomedir en cada equipo propio
  try {
    if (new URLSearchParams(location.search).has('nomedir')) localStorage.setItem('cgc-nomedir', '1');
    if (localStorage.getItem('cgc-nomedir')) return;
  } catch (err) { /* sin almacenamiento */ }

  let deHost = '';
  try { deHost = new URL(document.referrer).hostname; } catch (err) { /* sin referencia */ }
  const nav = performance.getEntriesByType('navigation')[0];
  // Recargar, volver atrás o venir de la política es la misma visita
  const esNueva = !/^(reload|back_forward)$/.test(nav ? nav.type : '') && deHost !== location.hostname;

  let cuenta = {};
  const sumar = (clave) => { cuenta[clave] = (cuenta[clave] || 0) + 1; };

  function origen() {
    if (!deHost) return 'directo';
    if (/(^|\.)(google|bing|duckduckgo|yahoo|ecosia)\./.test(deHost)) return 'buscador';
    if (/(^|\.)(facebook|instagram|linkedin|youtube|tiktok|whatsapp|twitter|x|t|lnkd)\.(com|co|in)$/.test(deHost)) return 'redes';
    return 'otro';
  }
  function dispositivo() {
    if (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1) return 'tablet'; // el iPad se presenta como Mac
    if (!window.matchMedia('(pointer: coarse)').matches) return 'computadora';
    return Math.min(screen.width, screen.height) < 600 ? 'telefono' : 'tablet';
  }

  // Cuenta como visita a los 3 s o al primer clic
  let contada = false;
  function visita() {
    if (contada || !esNueva) return;
    contada = true;
    sumar('visitas');
    sumar(`disp.${dispositivo()}`);
    sumar(`origen.${origen()}`);
  }

  // ===== Tiempo: pestaña visible y actividad en el último minuto =====
  let segundos = 0;
  let actividad = Date.now();
  ['pointerdown', 'pointermove', 'keydown', 'scroll'].forEach((tipo) =>
    window.addEventListener(tipo, () => { actividad = Date.now(); }, { passive: true, capture: true }));
  const secciones = Array.from(document.querySelectorAll('main > section[id]'));
  setInterval(() => {
    if (document.hidden || Date.now() - actividad > 60000) return;
    segundos += 1;
    if (segundos === 3) visita();
    if (esNueva && [10, 30, 60, 180].includes(segundos)) sumar(`dur.${segundos}`);
    const medio = window.innerHeight / 2;
    const actual = secciones.find((s) => {
      const r = s.getBoundingClientRect();
      return r.top <= medio && r.bottom > medio;
    });
    if (actual) sumar(`seg.${actual.id}`);
    if (segundos % 30 === 0) enviar(); // así el panel ve también las visitas en curso
  }, 1000);

  // ===== Clics =====
  document.addEventListener('click', (e) => {
    if (!e.isTrusted) return;
    visita();
    const ventana = e.target.closest('dialog');
    const seccion = e.target.closest('main > section[id]');
    if (ventana) sumar(ventana.id === 'flota-ficha' ? 'clic.flota' : 'clic.obras');
    else if (seccion) sumar(`clic.${seccion.id}`);
  }, true);

  let contacto = false;
  document.addEventListener('cgc:track', ({ detail }) => {
    sumar(`boton.${detail}`);
    if (esNueva && !contacto && /^(click_whatsapp|envio_formulario)$/.test(detail)) {
      contacto = true;
      sumar('contacto');
    }
  });

  // En el celular, cambiar de app puede ser el último aviso: se envía lo nuevo cada vez que se oculta
  function enviar() {
    if ((esNueva && !contada) || !Object.keys(cuenta).length) return;
    if (navigator.sendBeacon('medir.php', JSON.stringify(cuenta))) cuenta = {};
  }
  document.addEventListener('visibilitychange', () => { if (document.hidden) enviar(); });
  window.addEventListener('pagehide', enviar);
})();
