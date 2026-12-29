/* ==========================================================================
   CGC Construcciones · comportamiento del sitio (JS sin dependencias)
   ========================================================================== */
(() => {
  'use strict';

  // ===== Configuración =====
  const WHATSAPP = '5492645667410'; // +54 9 264 566 7410 (del sitio anterior; confirmar con CGC). Formato internacional, sin +
  // Envío real solo en el hosting (PHP). Modo demo (null) en local: Live Server no ejecuta PHP.
  const FORM_ENDPOINT = /^(localhost|127\.0\.0\.1)$/.test(location.hostname) ? null : 'contacto.php';
  const WA_PENDIENTE = WHATSAPP.includes('X');
  // Teléfono fijo: no se publica por decisión del cliente. Para activarlo, cargar el número
  // en formato internacional sin + (ej. '549264XXXXXXX'); se muestran los elementos [data-telefono].
  const TELEFONO = null;
  // Horario de atención y redes del pie. Vacíos = no se muestran. Ej.: HORARIO = 'Lunes a viernes, 8 a 17 h'; REDES = [{ nombre: 'Instagram', url: 'https://…' }]
  const HORARIO = '';
  const REDES = [];

  const MSG_ERROR_ENVIO = 'No pudimos enviar tu consulta. Probá de nuevo o escribinos por WhatsApp.';

  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const desktop = window.matchMedia('(min-width: 900px)');

  // ===== Utilidades =====
  const $ = (sel, ctx = document) => ctx.querySelector(sel);
  const $$ = (sel, ctx = document) => Array.from(ctx.querySelectorAll(sel));

  const formatoM2 = (n) => (n == null ? '' : `${Math.round(n).toLocaleString('es-AR')} m²`); // null = dato que falta

  function crear(tag, clase, texto) {
    const n = document.createElement(tag);
    if (clase) n.className = clase;
    if (texto !== undefined) n.textContent = texto;
    return n;
  }

  function waHref(mensaje) {
    if (WA_PENDIENTE) return '#contacto';
    return `https://wa.me/${WHATSAPP}?text=${encodeURIComponent(mensaje)}`;
  }

  // Eventos de medición. Descomentar cuando se instale GTM o GA4.
  function track(evento, params = {}) {
    // window.dataLayer = window.dataLayer || [];
    // window.dataLayer.push({ event: evento, ...params });
    // if (typeof window.gtag === 'function') window.gtag('event', evento, params);
    return { evento, params };
  }

  function imgFoto(src, alt) {
    const img = crear('img');
    img.src = src;
    img.alt = alt;
    img.width = 1200;   // ajustar al tamaño real de la foto
    img.height = 900;
    img.loading = 'lazy';
    img.decoding = 'async';
    return img;
  }

  // ===== WhatsApp =====
  function initWhatsappLinks() {
    $$('a[data-wa-msg]').forEach((a) => {
      a.href = waHref(a.dataset.waMsg);
    });
    document.addEventListener('click', (e) => {
      const el = e.target.closest('[data-track]');
      if (el) track(el.dataset.track, { ubicacion: el.dataset.ubicacion || '' });
    });
    if (WA_PENDIENTE) {
      console.warn('[CGC] Número de WhatsApp pendiente. Los botones apuntan a #contacto. Editar WHATSAPP en assets/js/main.js.');
    }
  }

  // ===== Teléfono (oculto salvo que TELEFONO tenga valor) =====
  function initTelefono() {
    if (!TELEFONO) return;
    $$('[data-telefono]').forEach((el) => { el.hidden = false; });
    $$('[data-tel-link]').forEach((a) => {
      a.href = `tel:+${TELEFONO}`;
      if (a.hasAttribute('data-tel-texto')) a.textContent = `+${TELEFONO}`;
    });
  }

  // ===== Menú mobile =====
  function initMenu() {
    const toggle = $('.menu-toggle');
    const nav = $('#menu');
    if (!toggle || !nav) return;

    const estaAbierto = () => toggle.getAttribute('aria-expanded') === 'true';

    function abrir(open) {
      if (desktop.matches) {
        nav.hidden = false;
        toggle.setAttribute('aria-expanded', 'false');
        return;
      }
      toggle.setAttribute('aria-expanded', String(open));
      nav.hidden = !open;
      if (open) $('a', nav).focus();
    }

    toggle.addEventListener('click', () => abrir(!estaAbierto()));

    nav.addEventListener('click', (e) => {
      if (e.target.closest('a')) abrir(false);
    });

    // Mini secciones en escritorio: las abre el CSS; acá solo se cierran al elegir o con Escape
    $$(':scope > ul > li', nav).filter((li) => $('ul', li)).forEach((li) => {
      const cerrar = () => li.classList.add('cerrado');
      const rearmar = () => li.classList.remove('cerrado');
      li.addEventListener('click', cerrar);
      li.addEventListener('pointerleave', rearmar);
      li.addEventListener('focusin', (e) => { if (e.target.closest('li') !== li) rearmar(); });
      li.addEventListener('focusout', (e) => { if (!li.contains(e.relatedTarget) && !li.matches(':hover')) rearmar(); });
      document.addEventListener('keydown', (e) => {
        if (e.key !== 'Escape' || !desktop.matches || !li.matches(':hover, :focus-within')) return;
        cerrar();
        if ($('ul', li).contains(document.activeElement)) $('a', li).focus();
      });
    });

    // Foco atrapado dentro del menú abierto y cierre con Escape
    document.addEventListener('keydown', (e) => {
      if (!estaAbierto() || desktop.matches) return;
      if (e.key === 'Escape') {
        abrir(false);
        toggle.focus();
        return;
      }
      if (e.key !== 'Tab') return;
      const foco = [toggle, ...$$('a', nav)];
      const primero = foco[0];
      const ultimo = foco[foco.length - 1];
      if (e.shiftKey && document.activeElement === primero) {
        e.preventDefault();
        ultimo.focus();
      } else if (!e.shiftKey && document.activeElement === ultimo) {
        e.preventDefault();
        primero.focus();
      }
    });

    desktop.addEventListener('change', () => {
      if (desktop.matches) {
        nav.hidden = false;
        toggle.setAttribute('aria-expanded', 'false');
      } else {
        abrir(false);
      }
    });

    nav.hidden = !desktop.matches;
  }

  // ===== Carrusel de portada =====
  function initCarrusel() {
    const hero = $('.hero');
    const car = $('.carousel', hero);
    if (!car) return;

    const slides = $$('.slide', car);
    const INTERVALO = 5000;
    const TRAS_ENTRADA = 3500; // se suma a la entrada: la primera foto dura un poco más
    let actual = 0;
    let timer = null;

    function mostrar(i) {
      actual = (i + slides.length) % slides.length;
      slides.forEach((s, k) => {
        s.classList.toggle('is-active', k === actual);
        s.setAttribute('aria-hidden', String(k !== actual));
      });
    }

    function detener() {
      clearTimeout(timer);
      timer = null;
    }

    function iniciar(primera = INTERVALO) {
      detener();
      // Durante la entrada la foto se queda quieta
      if (reduceMotion.matches || document.documentElement.classList.contains('intro')) return;
      if (hero.matches(':focus-within')) return;
      timer = setTimeout(() => { mostrar(actual + 1); iniciar(); }, primera);
    }

    // Sin pausa con el mouse: la portada ocupa toda la pantalla y quedaría siempre detenida
    hero.addEventListener('focusin', detener);
    hero.addEventListener('focusout', (e) => {
      if (!hero.contains(e.relatedTarget)) iniciar();
    });

    mostrar(0);
    iniciar();
    document.addEventListener('intro-fin', () => iniciar(TRAS_ENTRADA));
  }

  // Las cifras arrancan con la imagen entera a la vista y separada del borde de abajo
  const BIEN_UBICADA = { threshold: 0.95, rootMargin: '0px 0px -15% 0px' };

  // ===== Visuales de las cifras: recorrido, mapa y fachada =====
  // Sin JS o con movimiento reducido queda el estado final, que ya está en el HTML
  function initVisuales(repetirConteo) {
    const recorrido = $('.recorrido');
    const mapa = $('.mapa-sj');
    const fachada = $('.fachada');
    if (!recorrido || !mapa || !fachada) return;
    if (reduceMotion.matches || !('IntersectionObserver' in window) || !fachada.animate) return;

    let vuelta = 0; // corta lo que quede en marcha de la corrida anterior
    const alVer = (el, fn) => {
      const v = vuelta;
      const io = new IntersectionObserver((entradas) => {
        if (v !== vuelta) { io.disconnect(); return; }
        if (!entradas.some((en) => en.isIntersecting)) return;
        io.disconnect();
        fn();
      }, BIEN_UBICADA);
      io.observe(el);
    };

    // Tarjetas de 2003 a 2027: cada una llega al frente y empuja a las anteriores hacia atrás
    const tarjetas = $$('.recorrido__c', recorrido);
    const ubicar = (t) => tarjetas.forEach((c, i) => c.style.setProperty('--d', (t - i).toFixed(3)));
    const recorrer = () => {
      const v = vuelta;
      const inicio = performance.now();
      const paso = (ahora) => {
        if (v !== vuelta) return;
        const p = Math.min(Math.max(ahora - inicio, 0) / 4000, 1);
        const suave = p < 0.5 ? 2 * p * p : 1 - Math.pow(2 - 2 * p, 2) / 2;
        ubicar((tarjetas.length - 1) * suave);
        if (p < 1) requestAnimationFrame(paso);
      };
      requestAnimationFrame(paso);
    };

    // Departamentos de a uno, con el contador a la par
    const n = $('#deptos-n');
    const deptos = $$('path', mapa);
    const encender = () => {
      const v = vuelta;
      deptos.forEach((p, i) => setTimeout(() => {
        if (v !== vuelta) return;
        p.classList.add('on');
        n.textContent = String(i + 1);
      }, 200 + i * 140));
    };

    // Fachada: cada trazo en el orden del HTML, de los cimientos al alero
    const trazos = [...fachada.children];
    const obra = trazos.map((el, i) => {
      const a = el.animate([
        { strokeDasharray: 1, strokeDashoffset: 1, fillOpacity: 0 },
        { strokeDasharray: 1, strokeDashoffset: 0, fillOpacity: 0, offset: 0.6 },
        { strokeDasharray: 1, strokeDashoffset: 0, fillOpacity: 1 },
      ], { duration: 600, delay: (i / trazos.length) * 4100, easing: 'ease-out', fill: 'backwards' });
      a.pause();
      return a;
    });

    // Todo al punto de partida; cada visual arranca cuando se ve
    const preparar = () => {
      vuelta += 1;
      ubicar(0);
      mapa.classList.add('apagado');
      deptos.forEach((p) => p.classList.remove('on'));
      n.textContent = '0';
      obra.forEach((a) => { a.pause(); a.currentTime = 0; });
    };
    const armar = () => {
      alVer(recorrido, recorrer);
      alVer(mapa, encender);
      alVer(fachada, () => obra.forEach((a) => a.play()));
    };
    preparar();
    armar();

    // Clic en el título: centra la sección y repite. El botón se crea acá porque sin animación no hace nada
    const grilla = $('.cifras__grid');
    const bloque = grilla.parentElement;
    const encabezado = $('.sec__head', bloque);
    const rotulo = $('.eyebrow', encabezado);
    const boton = crear('button', 'cifras__repetir', rotulo.textContent);
    boton.type = 'button';
    boton.title = 'Repetir la animación';
    boton.setAttribute('aria-label', `${boton.textContent}: repetir animación`);
    boton.insertAdjacentHTML('beforeend', '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10"/><path d="M10 8.5v7l5.5-3.5z"/></svg>');
    const leyenda = crear('span', 'cifras__leyenda', 'Reproducir animación');
    leyenda.setAttribute('aria-hidden', 'true');
    boton.append(leyenda);
    rotulo.replaceChildren(boton);
    encabezado.classList.add('es-repetible');

    // Desplazamiento propio: el "smooth" del navegador es corto y no deja elegir la curva
    const centrar = () => new Promise((listo) => {
      const seccion = bloque.closest('section');
      const desde = window.scrollY;
      const distancia = seccion.getBoundingClientRect().top - parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) - parseFloat(getComputedStyle(seccion).scrollMarginTop);
      const duracion = Math.abs(distancia) < 2 ? 0 : Math.min(1000 + Math.abs(distancia), 1600);
      const inicio = performance.now();
      let soltado = false;
      const soltar = () => { soltado = true; }; // si la persona mueve la página, manda ella
      ['wheel', 'touchmove'].forEach((e) => window.addEventListener(e, soltar, { passive: true }));
      const paso = (ahora) => {
        const p = duracion ? Math.min(Math.max(ahora - inicio, 0) / duracion, 1) : 1;
        if (!soltado) window.scrollTo({ top: desde + distancia * (0.5 - Math.cos(Math.PI * p) / 2), behavior: 'instant' });
        if (p < 1 && !soltado) { requestAnimationFrame(paso); return; }
        ['wheel', 'touchmove'].forEach((e) => window.removeEventListener(e, soltar));
        listo();
      };
      requestAnimationFrame(paso);
    });

    let ocupado = false;
    encabezado.addEventListener('click', async () => {
      if (ocupado) return;
      ocupado = true;
      grilla.classList.add('reiniciando');
      await Promise.all([centrar(), new Promise((listo) => setTimeout(listo, 500))]);
      preparar();
      repetirConteo();
      grilla.classList.remove('reiniciando');
      armar();
      ocupado = false;
    });
  }

  // "CGC en números" se centra bajo el header. Va en scroll-margin para que el menú, los enlaces directos
  // y "Reproducir animación" lleven al mismo lugar
  function alinearCifras() {
    const bloque = $('.cifras__grid').parentElement;
    const seccion = bloque.closest('section');
    const medir = () => {
      const alto = $('.site-header').offsetHeight;
      // Si no entra entera (celular), se alinea arriba
      const margen = Math.max(16, (window.innerHeight - alto - bloque.offsetHeight) / 2);
      const relleno = bloque.getBoundingClientRect().top - seccion.getBoundingClientRect().top;
      seccion.style.scrollMarginTop = `${alto + margen - relleno - parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop)}px`;
    };
    new ResizeObserver(medir).observe(bloque);
    window.addEventListener('resize', medir);
  }

  // ===== Cifras con conteo =====
  function initCifras() {
    const items = $$('[data-count]');
    if (!items.length) return;

    let vuelta = 0;
    const animar = (el) => {
      const v = vuelta;
      const destino = Number(el.dataset.count);
      const prefijo = el.dataset.prefix || '';
      const sufijo = el.dataset.suffix || '';
      const formato = (n) => prefijo + ('miles' in el.dataset ? n.toLocaleString('es-AR') : n) + sufijo;
      if (reduceMotion.matches) {
        el.textContent = formato(destino);
        return;
      }
      const DURACION = Number(el.dataset.dur) || 1400;
      const inicio = performance.now();
      const paso = (ahora) => {
        if (v !== vuelta) return;
        const p = Math.min(Math.max(ahora - inicio, 0) / DURACION, 1);
        const suave = 1 - Math.pow(1 - p, 3);
        el.textContent = formato(Math.round(destino * suave));
        if (p < 1) requestAnimationFrame(paso);
      };
      requestAnimationFrame(paso);
    };

    if (!('IntersectionObserver' in window)) return;

    const io = new IntersectionObserver((entradas) => {
      entradas.forEach((en) => {
        if (!en.isIntersecting) return;
        animar($('[data-count]', en.target.parentElement));
        io.unobserve(en.target);
      });
    }, BIEN_UBICADA);

    // Se mira la imagen de la columna, para que el número arranque junto con ella
    const observar = () => items.forEach((el) => io.observe(el.parentElement.firstElementChild));
    observar();
    return () => {
      vuelta += 1;
      items.forEach((el) => {
        el.textContent = (el.dataset.prefix || '') + '0' + (el.dataset.suffix || '');
      });
      observar();
    };
  }

  // ===== Obras =====
  let obras = [];
  let filtroActual = 'todas';
  let disparadorFicha = null;
  let listaActual = [];

  function tarjeta(obra) {
    const art = crear('article', 'obra');

    const foto = crear('div', 'obra__foto');
    foto.appendChild(imgFoto(obra.fotos[0], `Foto · ${obra.nombre}`));

    const cuerpo = crear('div', 'obra__cuerpo');
    const cat = crear('p', 'obra__cat', obra.categoria || '');
    if (obra.tipo) cat.appendChild(crear('span', 'obra__tipo', obra.categoria ? ` · ${obra.tipo}` : obra.tipo));
    cuerpo.appendChild(cat);
    cuerpo.appendChild(crear('h3', 'obra__nombre', obra.nombre));

    const datos = [obra.anio, obra.ubicacion, formatoM2(obra.superficie_m2)].filter(Boolean).join(' · ');
    if (datos) cuerpo.appendChild(crear('p', 'obra__ficha', datos));

    const btn = crear('button', 'obra__ver', 'Ver ficha →');
    btn.type = 'button';
    btn.setAttribute('aria-haspopup', 'dialog');
    btn.setAttribute('aria-label', `Ver ficha de ${obra.nombre}`);
    btn.addEventListener('click', () => abrirFicha(obra, btn));
    cuerpo.appendChild(btn);

    art.append(foto, cuerpo);
    return art;
  }

  // Las tarjetas llegan desde el fondo, giradas, a medida que entran en pantalla
  let verObras = null;
  function aparecerObras(grid) {
    if (verObras) verObras.disconnect();
    if (reduceMotion.matches || !('IntersectionObserver' in window) || !grid.animate) return;
    const entradas = new Map([...grid.children].map((t) => {
      const a = t.animate(
        [{ opacity: 0, filter: 'blur(5px)', transform: 'perspective(900px) translate3d(24px, 40px, -260px) rotateX(0deg) rotateY(-42deg)' }, {}],
        { duration: 900, easing: 'cubic-bezier(.2, .7, .2, 1)', fill: 'backwards' });
      a.pause();
      return [t, a];
    }));
    verObras = new IntersectionObserver((vistas, io) => {
      vistas.filter((v) => v.isIntersecting).forEach((v, i) => {
        io.unobserve(v.target);
        const a = entradas.get(v.target);
        a.effect.updateTiming({ delay: i * 80 });
        a.play();
      });
    }, { threshold: 0.1 });
    entradas.forEach((a, t) => verObras.observe(t));
  }

  // Con mouse, cada tarjeta de Obras se inclina hacia el cursor según la cercanía
  function initCursor3D(seccion, elementos, GIRO) {
    if (!seccion || reduceMotion.matches) return;
    const ALCANCE = 180; // px desde el borde de la tarjeta
    const limitar = (n) => Math.max(-1, Math.min(1, n));
    const estados = new WeakMap();
    let cursor = null;
    let pedido = 0;

    const cuadro = () => {
      pedido = 0;
      let sigue = false;
      const tarjetas = $$(elementos, seccion);
      const cajas = tarjetas.map((t) => t.getBoundingClientRect());
      tarjetas.forEach((t, i) => {
        const c = cajas[i];
        const e = estados.get(t) || { x: 0, y: 0, cerca: 0 };
        const meta = { x: 0, y: 0, cerca: 0 };
        if (cursor) {
          const fuera = Math.hypot(Math.max(c.left - cursor.x, 0, cursor.x - c.right), Math.max(c.top - cursor.y, 0, cursor.y - c.bottom));
          meta.cerca = Math.max(0, 1 - fuera / ALCANCE);
          meta.x = limitar((cursor.x - c.left) / c.width * 2 - 1) * meta.cerca;
          meta.y = limitar((cursor.y - c.top) / c.height * 2 - 1) * meta.cerca;
        }
        const falta = Math.max(...Object.keys(meta).map((k) => Math.abs(meta[k] - e[k])));
        if (!falta) return;
        Object.keys(meta).forEach((k) => { e[k] = falta < 0.004 ? meta[k] : e[k] + (meta[k] - e[k]) * 0.14; });
        estados.set(t, e);
        if (falta >= 0.004) sigue = true;
        t.style.setProperty('--rx', `${(-e.y * GIRO).toFixed(2)}deg`);
        t.style.setProperty('--ry', `${(e.x * GIRO).toFixed(2)}deg`);
        t.style.setProperty('--cerca', e.cerca.toFixed(3));
        t.style.setProperty('--luz', `${(50 + e.x * 50).toFixed(1)}% ${(50 + e.y * 50).toFixed(1)}%`);
      });
      if (sigue) pedir();
    };
    const pedir = () => { if (!pedido) pedido = requestAnimationFrame(cuadro); };

    seccion.addEventListener('pointermove', (e) => {
      if (e.pointerType !== 'mouse') return;
      cursor = { x: e.clientX, y: e.clientY };
      pedir();
    });
    seccion.addEventListener('pointerleave', () => { cursor = null; pedir(); });
  }

  function render() {
    const grid = $('#grid-obras');
    const estado = $('#obras-estado');
    const lista = filtroActual === 'todas'
      ? obras
      : obras.filter((o) => o.categoria === filtroActual);

    listaActual = lista;
    grid.classList.toggle('grid-obras--mosaico', filtroActual === 'todas');
    grid.replaceChildren(...lista.map(tarjeta));
    aparecerObras(grid);
    estado.textContent = lista.length
      ? `Mostrando ${lista.length} ${lista.length === 1 ? 'obra' : 'obras'}.`
      : 'Todavía no hay obras en esta categoría.';
  }

  async function cargarObras() {
    // intro.js usa este alto si se recarga (la página siempre abre con todas las obras)
    window.addEventListener('pagehide', () => {
      if (filtroActual !== 'todas' || !listaActual.length) return;
      try { sessionStorage.setItem('cgc-alto-obras', JSON.stringify([window.innerWidth, $('#grid-obras').offsetHeight])); } catch (err) { /* sin almacenamiento */ }
    });
    try {
      const r = await fetch('data/obras.json', { cache: 'no-cache' });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      obras = (await r.json()).filter((o) => o.visible !== false && o.fotos && o.fotos.length);
      ocultarFiltrosVacios();
      render();
    } catch (err) {
      console.error('[CGC] No se pudieron cargar las obras:', err);
      $('#grid-obras').replaceChildren();
      $('#obras-estado').textContent = 'No pudimos cargar las obras. Probá recargar la página.';
    }
    document.documentElement.style.removeProperty('--alto-obras');
  }

  // Oculta los filtros de categorías sin obras visibles
  function ocultarFiltrosVacios() {
    $$('[data-filtro]').forEach((b) => {
      const cat = b.dataset.filtro;
      b.hidden = cat !== 'todas' && !obras.some((o) => o.categoria === cat);
    });
  }

  function initFiltros() {
    const botones = $$('[data-filtro]');
    botones.forEach((b) => {
      b.addEventListener('click', () => {
        filtroActual = b.dataset.filtro;
        // En celular no hay cursor: el rebote confirma el toque
        if (!reduceMotion.matches && b.animate) {
          b.animate([{ transform: 'scale(.93)' }, { transform: 'scale(1.04)' }, { transform: 'scale(1)' }], { duration: 320, easing: 'ease-out' });
        }
        botones.forEach((o) => o.setAttribute('aria-pressed', String(o === b)));
        render();
      });
    });
  }

  // ===== Ficha de obra (dialog) =====
  // Navega en el orden de la grilla (obras visibles según el filtro activo).
  let obraActual = null;
  let indiceObra = 0;
  let indiceFoto = 0;

  // dir: 1 entra desde la derecha, -1 desde la izquierda, 0 sin animación
  function mostrarFoto(k, dir = Math.sign(k - indiceFoto)) {
    const fotos = (obraActual && obraActual.fotos) || [];
    if (!fotos.length) return;
    const n = fotos.length;
    indiceFoto = (k + n) % n;
    const caja = $('#ficha-foto');
    const etiqueta = `Foto ${indiceFoto + 1} de ${n} · ${obraActual.nombre}`;
    const nueva = imgFoto(fotos[indiceFoto], etiqueta);
    const anterior = $$('img', caja).pop();
    if (dir && anterior && !reduceMotion.matches && nueva.animate) barrerFoto(caja, anterior, nueva, dir);
    else caja.replaceChildren(nueva);
    caja.appendChild(crear('span', 'ficha__contador', `${indiceFoto + 1} / ${n}`));
    const minis = $$('.ficha__mini', $('#ficha-miniaturas'));
    const previa = minis.find((b) => b.getAttribute('aria-current') === 'true');
    minis.forEach((b, i) => b.setAttribute('aria-current', String(i === indiceFoto)));
    const activa = minis[indiceFoto];
    // En celular no entran todas: la tira se corre para que la activa quede al centro
    const tira = $('#ficha-miniaturas');
    const [rt, ra] = [tira, activa].map((el) => el.getBoundingClientRect());
    tira.scrollBy({ left: ra.left + ra.width / 2 - rt.left - rt.width / 2, behavior: reduceMotion.matches ? 'auto' : 'smooth' });
    // El marco se desliza desde la miniatura anterior
    if (previa && previa !== activa && !reduceMotion.matches && activa.animate) {
      activa.animate(
        [{ transform: `translateX(${previa.getBoundingClientRect().left - activa.getBoundingClientRect().left}px)` }, { transform: 'none' }],
        { duration: 320, easing: 'cubic-bezier(.3, .7, .2, 1)', pseudoElement: '::after' });
    }
  }

  // La foto nueva se descubre sobre la anterior, que queda debajo hasta que termina
  function barrerFoto(caja, anterior, nueva, dir) {
    anterior.alt = '';
    caja.replaceChildren(anterior, nueva);
    const barrido = nueva.animate([
      { clipPath: dir > 0 ? 'inset(0 0 0 100%)' : 'inset(0 100% 0 0)', transform: `translateX(${dir * 5}%) scale(1.06)` },
      { clipPath: 'inset(0)', transform: 'none' },
    ], { duration: 520, easing: 'cubic-bezier(.3, .7, .15, 1)', fill: 'backwards' });
    barrido.pause();
    barrido.onfinish = () => anterior.remove();
    // Espera a que la imagen esté lista, para no descubrir un hueco
    nueva.decode().catch(() => {}).then(() => barrido.play());
  }

  // Los datos entran en cascada: al abrir suben; al cambiar de obra llegan del lado hacia donde se avanza
  let entradaFicha = [];
  function entrarFicha(dir, espera) {
    entradaFicha.forEach((a) => a.cancel());
    entradaFicha = [];
    const ficha = $('#ficha');
    if (reduceMotion.matches || !ficha.animate) return;
    const desde = { opacity: 0, transform: dir ? `translateX(${dir * 24}px)` : 'translateY(14px)' };
    // Las filas se trazan de izquierda a derecha, con su línea
    const trazo = { clipPath: 'inset(0 100% 0 0)' };
    entradaFicha = [
      ...[$('#ficha-cat'), $('#ficha-titulo'), $('#ficha-miniaturas'), ...$$('.ficha__dato', ficha)].map((el) => [el, [desde, {}]]),
      ...[...$('#ficha-dl').children].map((el) => [el, [trazo, { clipPath: 'inset(0)' }]]),
    ].map(([el, cuadros], i) => el.animate(cuadros, { duration: 340, delay: espera + i * 30, easing: 'cubic-bezier(.2, .7, .2, 1)', fill: 'backwards' }));
  }

  function mostrarObra(i, dir = 0) {
    indiceObra = i;
    const obra = listaActual[i];
    obraActual = obra;
    const n = listaActual.length;
    const fotos = obra.fotos;

    $('#ficha-cat').textContent = [obra.categoria, obra.tipo].filter(Boolean).join(' · ');
    $('#ficha-titulo').textContent = obra.nombre;

    $('#ficha-superficie').textContent = formatoM2(obra.superficie_m2);
    $('#ficha-plazo').textContent = obra.plazo || '';

    const campos = [
      ['Año', obra.anio],
      ['Ubicación', obra.ubicacion],
      ['Destino', obra.destino],
    ];
    $('#ficha-dl').replaceChildren(
      ...campos.filter(([, v]) => v).flatMap(([k, v]) => [crear('dt', '', k), crear('dd', '', v)])
    );

    const wa = $('#ficha-wa');
    wa.href = waHref(`Hola, vi la obra ${obra.nombre} en la web y quiero consultar por una obra similar.`);

    const mini = $('#ficha-miniaturas');
    mini.replaceChildren();
    fotos.forEach((src, k) => {
      const li = crear('li');
      const b = crear('button', 'ficha__mini');
      b.type = 'button';
      b.setAttribute('aria-label', `Ver foto ${k + 1} de ${fotos.length}`);
      b.appendChild(imgFoto(src, `${obra.nombre}, foto ${k + 1}`));
      b.addEventListener('click', () => mostrarFoto(k));
      li.appendChild(b);
      mini.appendChild(li);
    });

    const hayVarias = fotos.length > 1;
    $('#ficha-foto-ant').hidden = !hayVarias;
    $('#ficha-foto-sig').hidden = !hayVarias;
    mini.hidden = !hayVarias;

    mostrarFoto(0, dir);

    $$('.js-pos', $('#ficha')).forEach((e) => { e.textContent = `${i + 1} de ${n}`; });
  }

  function moverObra(paso) {
    const n = listaActual.length;
    mostrarObra((indiceObra + paso + n) % n, n > 1 ? paso : 0);
    entrarFicha(paso, 0);
    $('#ficha').scrollTop = 0;
  }

  // Ventana que se abre con zoom desde una tarjeta y vuelve a ella al cerrar (ficha de obra y flota).
  // tarjeta() y boton() se consultan en el momento: adentro se puede haber pasado a otra
  function crearVentana(dialogo, tarjeta, boton) {
    let actual = [];
    let cerrandose = false;

    function zoom(cerrando) {
      if (reduceMotion.matches || !dialogo.animate) return null;
      const c = tarjeta().getBoundingClientRect();
      const d = dialogo.getBoundingClientRect();
      const dx = c.left + c.width / 2 - (d.left + d.width / 2);
      const dy = c.top + c.height / 2 - (d.top + d.height / 2);
      const escala = c.width / d.width;
      const recorte = Math.max(0, (d.height - c.height / escala) / 2);
      const giro = Math.max(-1, Math.min(1, dx / (window.innerWidth / 2))) * -28;
      const cuadros = [
        { opacity: 0, clipPath: `inset(${recorte}px 0px round 20px)`, transform: `perspective(1600px) translate3d(${dx}px, ${dy}px, 0) rotateY(${giro}deg) scale(${escala})` },
        { opacity: 1, offset: 0.25 },
        // el recorte termina por fuera para no cortar el resplandor
        { opacity: 1, clipPath: 'inset(-80px -80px round 20px)', transform: 'perspective(1600px) translate3d(0, 0, 0) rotateY(0deg) scale(1)' },
      ];
      const opciones = { duration: cerrando ? 420 : 720, easing: cerrando ? 'cubic-bezier(.5, 0, .3, 1)' : 'cubic-bezier(.6, .05, .15, 1)', direction: cerrando ? 'reverse' : 'normal', fill: 'both' };
      actual = [
        dialogo.animate(cuadros, opciones),
        dialogo.animate([{ opacity: 0 }, { opacity: 1 }], { ...opciones, pseudoElement: '::backdrop' }),
      ];
      // Al terminar de abrir se sueltan: la ventana queda sin transformaciones
      if (!cerrando) {
        const propias = actual;
        propias[0].onfinish = () => propias.forEach((a) => a.cancel());
      }
      return actual[0];
    }

    function cerrar() {
      if (cerrandose || !dialogo.open) return;
      // Si todavía se estaba abriendo, se desanda desde donde iba
      const abriendo = actual.length > 0 && actual[0].playState === 'running';
      if (abriendo) actual.forEach((a) => a.reverse());
      const vuelta = abriendo ? actual[0] : zoom(true);
      if (!vuelta) { dialogo.close(); return; }
      cerrandose = true;
      vuelta.onfinish = () => dialogo.close();
    }

    $$('[data-cerrar]', dialogo).forEach((b) => b.addEventListener('click', cerrar));
    // Clic en el fondo oscuro (fuera del contenido) y Esc
    dialogo.addEventListener('click', (e) => { if (e.target === dialogo) cerrar(); });
    dialogo.addEventListener('cancel', (e) => { e.preventDefault(); cerrar(); });
    // Al cerrar: se libera el scroll del body y el foco vuelve a la última tarjeta que se vio
    dialogo.addEventListener('close', () => {
      cerrandose = false;
      actual.forEach((a) => a.cancel());
      actual = [];
      document.documentElement.classList.remove('ficha-abierta');
      const destino = boton();
      if (destino) {
        const r = destino.getBoundingClientRect();
        destino.focus({ preventScroll: r.bottom > 0 && r.top < window.innerHeight });
      }
    });

    return function abrir() {
      dialogo.scrollTop = 0;
      document.documentElement.classList.add('ficha-abierta');
      if (typeof dialogo.showModal === 'function') {
        dialogo.showModal();
        zoom(false);
      }
      // El foco va a la X al abrir; el navegador mantiene el foco dentro del modal
      $('.ficha__cerrar', dialogo).focus({ preventScroll: true });
    };
  }

  let abrirVentanaFicha;
  function abrirFicha(obra, disparador) {
    disparadorFicha = disparador;
    mostrarObra(Math.max(0, listaActual.indexOf(obra)));
    abrirVentanaFicha();
    entrarFicha(0, 340);
    track('ver_ficha_obra', { obra: obraActual.id, tipo: obraActual.tipo || '' });
  }

  function initFicha() {
    const dialogo = $('#ficha');
    if (!dialogo) return;

    abrirVentanaFicha = crearVentana(
      dialogo,
      () => $('#grid-obras').children[indiceObra],
      () => $('#grid-obras').children[indiceObra]?.querySelector('.obra__ver') || disparadorFicha,
    );

    $('#ficha-foto-ant').addEventListener('click', () => mostrarFoto(indiceFoto - 1));
    $('#ficha-foto-sig').addEventListener('click', () => mostrarFoto(indiceFoto + 1));
    // Navegación entre obras: pie (escritorio) y barra inferior (celular)
    $$('[data-mover]', dialogo).forEach((b) =>
      b.addEventListener('click', () => moverObra(Number(b.dataset.mover))));

    // Teclado: ← y → cambian de foto mientras el popup está abierto (Esc lo cierra por defecto)
    document.addEventListener('keydown', (e) => {
      if (!dialogo.open) return;
      if (e.key === 'ArrowLeft') mostrarFoto(indiceFoto - 1);
      if (e.key === 'ArrowRight') mostrarFoto(indiceFoto + 1);
    });

    // Deslizar la foto con el dedo (mobile)
    const foto = $('#ficha-foto');
    let x0 = null;
    foto.addEventListener('touchstart', (e) => { x0 = e.touches[0].clientX; }, { passive: true });
    foto.addEventListener('touchend', (e) => {
      if (x0 === null) return;
      const dx = e.changedTouches[0].clientX - x0;
      x0 = null;
      if (Math.abs(dx) > 40) mostrarFoto(indiceFoto + (dx < 0 ? 1 : -1));
    });
  }

  // ===== Flota =====
  // Cada tarjeta trae su lista oculta en el HTML; la ventana la copia al abrir y al pasar de categoría
  function initFlota() {
    const dialogo = $('#flota-ficha');
    if (!dialogo || typeof dialogo.showModal !== 'function') return;
    const tarjetas = $$('.flota__item');
    const nombre = (i) => $('.flota__ver', tarjetas[i]).textContent;
    const vecina = (paso) => (indice + paso + tarjetas.length) % tarjetas.length;
    const flechas = $$('[data-mover]', dialogo);
    const lista = $('.flota-ficha__lista', dialogo);
    let indice = 0;
    const mostrar = (i) => {
      indice = i;
      $('#flota-ficha-titulo').textContent = nombre(i);
      lista.replaceChildren(...$('.flota__unidades', tarjetas[i]).cloneNode(true).children);
      $('.js-pos', dialogo).textContent = `${i + 1} de ${tarjetas.length}`;
      flechas.forEach((b) => { $('span', b).textContent = nombre(vecina(Number(b.dataset.mover))); });
    };
    const mover = (paso) => {
      mostrar(vecina(paso));
      dialogo.scrollTop = 0;
      if (reduceMotion.matches) return;
      // La franja blanca y la banda quedan quietas: se mueven los vehículos y sus nombres
      [$('#flota-ficha-titulo'), ...$$('img, span', lista)].forEach((el) => el.animate(
        [{ opacity: 0, transform: `translateX(${paso * 24}px)` }, {}],
        { duration: 340, easing: 'cubic-bezier(.2, .7, .2, 1)' },
      ));
    };
    const abrir = crearVentana(dialogo, () => tarjetas[indice], () => $('.flota__ver', tarjetas[indice]));
    tarjetas.forEach((t, i) => $('.flota__ver', t).addEventListener('click', () => { mostrar(i); abrir(); }));
    flechas.forEach((b) => b.addEventListener('click', () => mover(Number(b.dataset.mover))));
    dialogo.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowLeft') mover(-1);
      if (e.key === 'ArrowRight') mover(1);
    });
  }

  // ===== Formulario =====
  const validadores = {
    nombre: (v) => {
      if (!v) return 'Escribí tu nombre y apellido.';
      if (v.length < 3) return 'Ingresá al menos 3 caracteres.';
      return '';
    },
    telefono: (v) => {
      if (!v) return 'Escribí un teléfono o WhatsApp para responderte.';
      if (!/^[0-9+()\-\s]{6,30}$/.test(v)) return 'Revisá el número: solo números, espacios, + y guiones.';
      return '';
    },
    correo: (v) => {
      if (!v) return '';
      return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v) ? '' : 'El correo no tiene un formato válido.';
    },
    tipo: (v) => (v ? '' : 'Elegí el tipo de obra.'),
  };

  function armarMensaje(d) {
    const partes = [`Hola, soy ${d.nombre}.`];
    partes.push(`Tipo de obra: ${d.tipo}${d.ubicacion ? ` en ${d.ubicacion}` : ''}.`);
    partes.push(`Teléfono: ${d.telefono}.`);
    if (d.correo) partes.push(`Correo: ${d.correo}.`);
    if (d.mensaje) partes.push(d.mensaje);
    return partes.join(' ');
  }

  function initFormulario() {
    const form = $('#form-consulta');
    if (!form) return;

    const status = $('#form-status');
    const btn = $('button[type="submit"]', form);
    const okBox = $('#form-ok');
    const okTitulo = $('#ok-titulo');
    const okTexto = $('#ok-texto');
    const okWa = $('#ok-wa');

    const campos = $$('input[name], select[name], textarea[name]', form);

    function validarCampo(input) {
      const fn = validadores[input.name];
      const msg = fn ? fn(input.value.trim()) : '';
      const err = document.getElementById(`e-${input.name}`);
      input.setAttribute('aria-invalid', String(Boolean(msg)));
      if (err) err.textContent = msg;
      return !msg;
    }

    campos.forEach((c) => {
      if (validadores[c.name]) c.addEventListener('blur', () => validarCampo(c));
    });

    function mostrarOk(mensaje) {
      form.hidden = true;
      okTitulo.textContent = FORM_ENDPOINT ? '¡Tu consulta se envió con éxito!' : 'Modo demo: todavía no enviamos el correo.';
      okTexto.textContent = FORM_ENDPOINT
        ? 'Te respondemos a la brevedad.'
        : 'Podés seguir por WhatsApp con tus datos ya cargados.';
      okWa.dataset.waMsg = mensaje;
      okWa.href = waHref(mensaje);
      okBox.hidden = false;
      okBox.focus();
    }

    $('#ok-reiniciar').addEventListener('click', () => {
      form.reset();
      $$('.campo__error', form).forEach((e) => { e.textContent = ''; });
      campos.forEach((c) => c.setAttribute('aria-invalid', 'false'));
      status.textContent = '';
      okBox.hidden = true;
      form.hidden = false;
      $('#f-nombre').focus();
    });

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      status.textContent = '';

      const todosValidos = campos.map(validarCampo).every(Boolean);
      if (!todosValidos) {
        status.textContent = 'Revisá los campos marcados.';
        campos.find((c) => c.getAttribute('aria-invalid') === 'true').focus();
        return;
      }

      const datos = Object.fromEntries(new FormData(form));
      const mensaje = armarMensaje(datos);

      btn.disabled = true;
      btn.textContent = 'Enviando…';
      btn.classList.add('is-enviando');

      try {
        if (FORM_ENDPOINT) {
          const r = await fetch(FORM_ENDPOINT, {
            method: 'POST',
            body: new FormData(form),
            headers: { Accept: 'application/json' },
          });
          const json = await r.json().catch(() => ({}));
          if (!r.ok || !json.ok) {
            status.textContent = json.error || MSG_ERROR_ENVIO;
            return;
          }
        } else {
          await new Promise((r) => setTimeout(r, 1200)); // demo: que se vea la animación de envío
        }
        track('envio_formulario', { modo: FORM_ENDPOINT ? 'real' : 'demo' });
        mostrarOk(mensaje);
      } catch {
        status.textContent = MSG_ERROR_ENVIO;
      } finally {
        btn.disabled = false;
        btn.classList.remove('is-enviando');
        btn.textContent = 'Enviar consulta';
      }
    });
  }

  // ===== Init =====
  // Trabajamos para: tarjetas de rubros. Editar solo esta lista (en el orden de presentación).
  // La última tarjeta ocupa todo el ancho en celular.
  const RUBROS = ['Empresas y comercios', 'Arquitectos y estudios', 'Familias', 'Organismos públicos', 'Inversores y desarrolladores'];

  function initTarjetas() {
    const lista = $('#tarjetas-rubros');
    if (!lista) return;
    lista.replaceChildren(...RUBROS.map((nombre, i) =>
      crear('li', i === RUBROS.length - 1 ? 'tarjeta tarjeta--ancha' : 'tarjeta', nombre)));
  }

  // Servicios: en celular, solo el primero queda abierto; en escritorio, todos abiertos
  function initServicios() {
    const detalles = $$('.servicio details');
    if (!detalles.length || !window.matchMedia) return;
    const celular = window.matchMedia('(max-width: 599px)');
    const ajustar = () => detalles.forEach((d, i) => {
      d.open = !celular.matches || i === 0;
      d.firstElementChild.tabIndex = celular.matches ? 0 : -1; // en escritorio no se pliegan: fuera del teclado
    });
    ajustar();
    celular.addEventListener('change', ajustar);
  }

  // ===== Pie: año, número de WhatsApp, horario y redes (estos dos últimos solo si tienen valor) =====
  function initPie() {
    const anio = $('[data-anio]');
    if (anio) anio.textContent = new Date().getFullYear();

    const num = $('[data-wa-numero]');
    if (num && !WA_PENDIENTE) {
      const n = WHATSAPP.replace(/^549/, '');
      num.textContent = `+54 9 ${n.slice(0, 3)} ${n.slice(3, 6)} ${n.slice(6)}`;
    }

    const hor = $('[data-horario]');
    if (hor && HORARIO) {
      hor.textContent = HORARIO;
      hor.hidden = false;
    }

    const redes = $('[data-redes]');
    if (redes && REDES.length) {
      redes.replaceChildren(...REDES.map((r) => {
        const li = crear('li');
        const a = crear('a', '', r.nombre);
        a.href = r.url;
        a.target = '_blank';
        a.rel = 'noopener';
        li.appendChild(a);
        return li;
      }));
      redes.hidden = false;
    }
  }

  // ===== La empresa: edificio (valores colapsables, ascensor y entrada) =====
  function initEdificio() {
    const edificio = document.querySelector('.edificio');
    if (!edificio) return;
    const lista = edificio.querySelector('.pisos');
    const pisos = Array.from(lista.querySelectorAll('.piso'));

    const abrir = (piso, abierto) => {
      piso.classList.toggle('is-abierto', abierto);
      piso.querySelector('.piso__btn').setAttribute('aria-expanded', String(abierto));
    };
    pisos.forEach((piso, i) => {
      piso.querySelector('.piso__btn').addEventListener('click', () => {
        const abierto = piso.classList.contains('is-abierto');
        pisos.forEach((otro) => abrir(otro, otro === piso && !abierto));
        lista.style.setProperty('--piso', i);
      });
    });

    // Entrada: una sola vez, y solo si el edificio todavía no está a la vista
    if (reduceMotion.matches || !('IntersectionObserver' in window)) return;
    if (edificio.getBoundingClientRect().top < window.innerHeight) return;
    edificio.classList.add('edificio--oculto');
    const io = new IntersectionObserver((entradas) => {
      if (!entradas.some((e) => e.isIntersecting)) return;
      io.disconnect();
      edificio.classList.remove('edificio--oculto');
      edificio.classList.add('edificio--construir');
    }, { rootMargin: '0px 0px -20% 0px' });
    io.observe(edificio.parentElement.parentElement);
  }

  // Entrada de una parte con la luz (CSS .por-ver y .visto). Al terminar no queda ninguna clase
  function entrar(el, espera) {
    el.classList.remove('por-ver');
    el.style.setProperty('--espera', `${espera}ms`);
    el.classList.add('visto');
    Promise.allSettled(el.getAnimations({ subtree: true }).map((a) => a.finished)).then(() => el.classList.remove('visto'));
  }

  // Una sola vez, con el elemento 150 ms dentro de la franja. Si la página va muy rápido (más de 1000 px/s,
  // como al ir a otra sección desde el menú) sigue esperando: pasar de largo no lo gasta
  function alLlegar(el, franja, hacer) {
    let reloj;
    const esperar = () => {
      const y = window.scrollY;
      // Se mide al dibujar: si el navegador se traba, la posición parece quieta sin estarlo
      reloj = setTimeout(() => requestAnimationFrame(() => {
        if (Math.abs(window.scrollY - y) > 150) { esperar(); return; }
        io.disconnect();
        hacer();
      }), 150);
    };
    const io = new IntersectionObserver((vistas) => {
      clearTimeout(reloj);
      if (vistas.at(-1).isIntersecting) esperar();
    }, { root: document, rootMargin: franja });
    io.observe(el);
  }

  // Servicios: entra completa y seguida cuando la sección ocupa el centro de la pantalla.
  // Si se pasa de largo no arranca: queda para cuando se la visite
  function initEntradaServicios() {
    const seccion = $('#servicios');
    if (!seccion || reduceMotion.matches || !('IntersectionObserver' in window) || !seccion.getAnimations) return;
    const tarjetas = $$('.servicio', seccion);
    const partes = [$('.sec__head', seccion), $('.ejes', seccion), ...tarjetas];
    partes.forEach((el) => el.classList.add('por-ver'));
    alLlegar(seccion, '-45% 0px -45% 0px', () => {
      partes.forEach((el) => entrar(el, 0));
      // Escritorio: por filas y desde el centro, siguiendo a la luz. Más angosto: de arriba hacia abajo
      const demora = window.innerWidth >= 1000
        ? (i) => 700 + Math.floor(i / 3) * 260 + Math.abs((i % 3) - 1) * 130
        : (i) => 250 + i * 70;
      tarjetas.forEach((el, i) => el.style.setProperty('--espera', `${demora(i)}ms`));
    });
  }

  // Servicios: una luz de fondo va pegada al mouse por detrás de las tarjetas, que no reaccionan
  function initLuzServicios() {
    const seccion = $('#servicios');
    if (!seccion || !window.matchMedia('(hover: hover) and (pointer: fine)').matches) return;
    const luz = $('.linterna', seccion);
    let x = 0;
    let y = 0;
    let dentro = false;
    const ubicar = () => {
      const caja = seccion.getBoundingClientRect();
      luz.style.transform = `translate(${x - caja.left}px, ${y - caja.top}px)`;
    };
    seccion.addEventListener('pointermove', (e) => {
      ({ clientX: x, clientY: y } = e);
      dentro = true;
      ubicar();
      luz.style.opacity = 1;
    }, { passive: true });
    seccion.addEventListener('pointerleave', () => { dentro = false; luz.style.opacity = 0; });
    // Al desplazar la página con el mouse quieto, la luz sigue bajo el cursor
    window.addEventListener('scroll', () => { if (dentro) ubicar(); }, { passive: true });
  }

  // Cada parte entra una sola vez al llegar a ella; las que llegan juntas, de a una.
  // Con encadenar, cada parte trae además a la siguiente: aparece más texto por avance
  function entrarPorPartes(partes, { paso, margen, encadenar = false }) {
    if (!partes.length || reduceMotion.matches || !('IntersectionObserver' in window) || !partes[0].getAnimations) return;
    partes.forEach((el) => el.classList.add('por-ver'));
    const io = new IntersectionObserver((vistas) => {
      let turno = 0;
      const mostrar = (el, animar) => {
        if (!el || !el.classList.contains('por-ver')) return;
        io.unobserve(el);
        if (animar) entrar(el, turno++ * paso);
        else el.classList.remove('por-ver');
      };
      vistas.forEach(({ target: el, isIntersecting, boundingClientRect: caja }) => {
        const pasada = caja.top < 0; // quedó arriba: se muestra sin animar
        if (!isIntersecting && !pasada) return;
        mostrar(el, !pasada);
        if (encadenar) mostrar(partes[partes.indexOf(el) + 1], true);
      });
    }, { root: document, rootMargin: `0px 0px -${margen}% 0px` }); // bien adentro de la pantalla: en el borde no se llega a ver
    partes.forEach((el) => io.observe(el));
  }

  function initDistingue() {
    const lista = $('.distingue');
    if (lista) entrarPorPartes([lista.previousElementSibling, ...lista.children], { paso: 140, margen: 28, encadenar: true });
  }

  // "Trabajamos para" y "Cómo trabajamos": los bloques entran de a uno cuando la persona está frente a ellos
  function initBloques() {
    if (reduceMotion.matches || !('IntersectionObserver' in window) || !document.body.getAnimations) return;
    const PASO = 180;
    let libre = 0; // si las dos secciones están a la vista, la segunda espera a la primera
    const turno = (el) => {
      const ahora = performance.now();
      libre = Math.max(libre, ahora + 250); // primero el título
      entrar(el, Math.round(libre - ahora));
      libre += PASO;
    };
    ['.tarjetas', '.pasos'].map((s) => $(s)).filter(Boolean).forEach((lista) => {
      const bloques = [...lista.children];
      entrarPorPartes([lista.previousElementSibling], { paso: 0, margen: 28 });
      bloques.forEach((el) => el.classList.add('por-ver'));
      // Escritorio: todos juntos, con la sección a media pantalla. Más angosto la lista no entra entera: cada uno al llegar
      if (window.innerWidth >= 1000) alLlegar(lista.closest('section'), '-35% 0px -48% 0px', () => bloques.forEach(turno));
      else bloques.forEach((el) => alLlegar(el, '-12% 0px -28% 0px', () => turno(el)));
    });
  }

  // Equipo: título, foto y edificio. En escritorio entran juntos; más angosto, cada uno al llegar
  function initEquipo() {
    const seccion = $('#equipo');
    if (!seccion || reduceMotion.matches || !('IntersectionObserver' in window) || !seccion.getAnimations) return;
    const titulo = $('.equipo__titulo', seccion);
    const marco = $('.equipo__foto', seccion);
    const foto = $('img', marco);
    const corte = $('.corte', seccion);
    [titulo, marco, corte].forEach((el) => el.classList.add('por-ver'));
    // La foto carga tarde (lazy): se espera hasta 1,5 s para no descubrir un hueco
    const entrarFoto = (espera) => Promise.race([foto.decode().catch(() => {}), new Promise((r) => setTimeout(r, 1500))])
      .then(() => entrar(marco, espera));
    if (window.innerWidth >= 1200) {
      alLlegar(seccion, '-45% 0px -45% 0px', () => { entrar(titulo, 0); entrarFoto(250); entrar(corte, 700); });
      return;
    }
    alLlegar(titulo, '-12% 0px -28% 0px', () => entrar(titulo, 0));
    alLlegar(marco, '-12% 0px -35% 0px', () => entrarFoto(0));
    alLlegar(corte, '-12% 0px -40% 0px', () => entrar(corte, 0));
  }

  // Flota: los vehículos llegan de a uno y estacionan. En escritorio, los cuatro seguidos; más angosto, por fila
  function initEntradaFlota() {
    const lista = $('.flota__lista');
    if (!lista || reduceMotion.matches || !('IntersectionObserver' in window) || !lista.getAnimations) return;
    const pisos = $$('.flota__piso', lista);
    pisos.forEach((el) => el.classList.add('por-ver'));
    // Las imágenes cargan tarde (lazy): se esperan hasta 1,5 s para que no llegue un hueco
    const llegar = (fila) => Promise.race([
      Promise.allSettled(fila.map((el) => $('img', el).decode())), new Promise((r) => setTimeout(r, 1500)),
    ]).then(() => fila.forEach((el, i) => entrar(el, i * 220)));
    if (window.innerWidth >= 900) { alLlegar(lista, '-25% 0px -35% 0px', () => llegar(pisos)); return; }
    [pisos.slice(0, 2), pisos.slice(2)].forEach((fila) => alLlegar(fila[0], '-12% 0px -28% 0px', () => llegar(fila)));
  }

  // Contacto: datos, mapa y formulario. En escritorio entran juntos; más angosto, cada uno al llegar
  function initContacto() {
    const seccion = $('#contacto');
    if (!seccion || reduceMotion.matches || !('IntersectionObserver' in window) || !seccion.getAnimations) return;
    const partes = ['.contacto__info', '.mapa', '.form-card'].map((s) => $(s, seccion));
    const [info, mapa, tarjeta] = partes;
    partes.forEach((el) => el.classList.add('por-ver'));
    // Con el teclado se puede llegar antes que la entrada: el foco nunca queda sobre algo invisible
    seccion.addEventListener('focusin', () => partes.forEach((el) => el.classList.remove('por-ver')), { once: true });
    const mostrar = (el, espera) => { if (el.classList.contains('por-ver')) entrar(el, espera); };
    if (window.innerWidth >= 1000) {
      alLlegar(seccion, '-45% 0px -45% 0px', () => { mostrar(info, 0); mostrar(tarjeta, 150); mostrar(mapa, 300); });
      return;
    }
    partes.forEach((el) => alLlegar(el, '-12% 0px -28% 0px', () => mostrar(el, 0)));
  }

  // Volver arriba: oculta en la portada y, en pantallas angostas, mientras el formulario está a la vista
  function initSubir() {
    const boton = $('.subir');
    if (!boton || !('IntersectionObserver' in window)) return;
    const tapan = new Set();
    const io = new IntersectionObserver((vistas) => {
      vistas.forEach((v) => (v.isIntersecting ? tapan.add(v.target) : tapan.delete(v.target)));
      boton.classList.toggle('ver', !tapan.size);
    });
    io.observe($('#inicio'));
    if (window.innerWidth < 900) io.observe($('#form-consulta'));
  }

  function init() {
    initSubir();
    initWhatsappLinks();
    initTelefono();
    initMenu();
    alinearCifras();
    initCarrusel();
    initVisuales(initCifras());
    initFiltros();
    initCursor3D($('#obras'), '#grid-obras > .obra', 9);
    initFicha();
    initFlota();
    initFormulario();
    initServicios();
    initTarjetas();
    initEdificio();
    initDistingue();
    initBloques();
    initEquipo();
    initEntradaFlota();
    initContacto();
    initEntradaServicios();
    initLuzServicios();
    initPie();
    cargarObras();
  }

  init();
})();
