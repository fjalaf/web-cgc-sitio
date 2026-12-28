/* ==========================================================================
   CGC Construcciones · MVP
   Vanilla JS, sin dependencias.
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

  const PLACEHOLDERS = {
    anio: '[Año]',
    ubicacion: '[Ubicación]',
    superficie_m2: '[m²]',
    plazo: '[Plazo]',
    categoria: '[A confirmar]',
  };
  const PLACEHOLDER_GENERICO = '[A confirmar]';
  const MSG_ERROR_ENVIO = 'No pudimos enviar tu consulta. Probá de nuevo o escribinos por WhatsApp.';

  // Modo revisión (?revision): muestra los datos pendientes. Sin eso, la versión para el cliente los oculta.
  const REVISION = document.documentElement.hasAttribute('data-revision');

  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const desktop = window.matchMedia('(min-width: 900px)');

  // ===== Utilidades =====
  const $ = (sel, ctx = document) => ctx.querySelector(sel);
  const $$ = (sel, ctx = document) => Array.from(ctx.querySelectorAll(sel));

  const formatoM2 = (n) => `${Math.round(n).toLocaleString('es-AR')} m²`;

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

  function valorOPlaceholder(valor, placeholder) {
    if (valor === null || valor === undefined || valor === '') return REVISION ? placeholder : '';
    return String(valor);
  }

  function phDe(campo) {
    return PLACEHOLDERS[campo] || PLACEHOLDER_GENERICO;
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

  function placeholderFoto(etiqueta) {
    const div = crear('div', 'ph');
    div.setAttribute('role', 'img');
    div.setAttribute('aria-label', etiqueta);
    div.appendChild(crear('span', 'ph__label', etiqueta));
    return div;
  }

  function fotoDe(obra, etiqueta) {
    return obra.fotos && obra.fotos.length
      ? imgFoto(obra.fotos[0], etiqueta)
      : placeholderFoto(etiqueta);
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
    const contador = $('#car-n');
    const INTERVALO = 6000;
    let actual = 0;
    let timer = null;

    function mostrar(i) {
      actual = (i + slides.length) % slides.length;
      slides.forEach((s, k) => {
        s.classList.toggle('is-active', k === actual);
        s.setAttribute('aria-hidden', String(k !== actual));
      });
      if (contador) contador.textContent = String(actual + 1);
    }

    function detener() {
      clearInterval(timer);
      timer = null;
    }

    function iniciar() {
      detener();
      if (reduceMotion.matches) return;
      timer = setInterval(() => mostrar(actual + 1), INTERVALO);
    }

    $$('[data-car]', hero).forEach((b) => {
      b.addEventListener('click', () => mostrar(actual + Number(b.dataset.car)));
    });

    hero.addEventListener('mouseenter', detener);
    hero.addEventListener('mouseleave', iniciar);
    hero.addEventListener('focusin', detener);
    hero.addEventListener('focusout', (e) => {
      if (!hero.contains(e.relatedTarget)) iniciar();
    });

    mostrar(0);
    iniciar();
  }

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
      }, { threshold: 0.5 });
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
        const p = Math.min(Math.max(ahora - inicio, 0) / 3000, 1);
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
      }, 300 + i * 230));
    };

    // Fachada: cada trazo en el orden del HTML, de los cimientos al alero
    const trazos = [...fachada.children];
    const obra = trazos.map((el, i) => {
      const a = el.animate([
        { strokeDasharray: 1, strokeDashoffset: 1, fillOpacity: 0 },
        { strokeDasharray: 1, strokeDashoffset: 0, fillOpacity: 0, offset: 0.6 },
        { strokeDasharray: 1, strokeDashoffset: 0, fillOpacity: 1 },
      ], { duration: 500, delay: (i / trazos.length) * 3200, easing: 'ease-out', fill: 'backwards' });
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
    rotulo.replaceChildren(boton);
    encabezado.classList.add('es-repetible');

    const centrar = () => new Promise((listo) => {
      const alto = $('.site-header').offsetHeight;
      const caja = bloque.getBoundingClientRect();
      // Si no entra entera (celular), se alinea arriba
      const margen = Math.max(16, (window.innerHeight - alto - caja.height) / 2);
      const antes = window.scrollY;
      window.scrollTo({ top: antes + caja.top - alto - margen, behavior: 'smooth' });
      const fin = () => {
        document.removeEventListener('scrollend', fin);
        clearTimeout(tope);
        listo();
      };
      // Safari viejo no avisa el fin del scroll, y si ya estaba centrada no hay scroll
      const tope = setTimeout(fin, 1000);
      document.addEventListener('scrollend', fin);
    });

    let ocupado = false;
    encabezado.addEventListener('click', async () => {
      if (ocupado) return;
      ocupado = true;
      grilla.classList.add('reiniciando');
      await Promise.all([centrar(), new Promise((listo) => setTimeout(listo, 350))]);
      preparar();
      repetirConteo();
      grilla.classList.remove('reiniciando');
      armar();
      ocupado = false;
    });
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
        animar(en.target);
        io.unobserve(en.target);
      });
    }, { threshold: 0.6 });

    const observar = () => items.forEach((el) => io.observe(el));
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
    foto.appendChild(fotoDe(obra, `Foto · ${obra.nombre}`));

    const cuerpo = crear('div', 'obra__cuerpo');
    const catTxt = valorOPlaceholder(obra.categoria, PLACEHOLDERS.categoria);
    const cat = crear('p', 'obra__cat', catTxt);
    if (obra.tipo) cat.appendChild(crear('span', 'obra__tipo', catTxt ? ` · ${obra.tipo}` : obra.tipo));
    cuerpo.appendChild(cat);
    cuerpo.appendChild(crear('h3', 'obra__nombre', obra.nombre));

    const anio = valorOPlaceholder(obra.anio, PLACEHOLDERS.anio);
    const ubicacion = valorOPlaceholder(obra.ubicacion, PLACEHOLDERS.ubicacion);
    const sup = obra.superficie_m2 === null || obra.superficie_m2 === undefined
      ? (REVISION ? PLACEHOLDERS.superficie_m2 : '')
      : formatoM2(obra.superficie_m2);
    const datos = [anio, ubicacion, sup].filter(Boolean).join(' · ');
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

  function render() {
    const grid = $('#grid-obras');
    const estado = $('#obras-estado');
    const lista = filtroActual === 'todas'
      ? obras
      : obras.filter((o) => o.categoria === filtroActual);

    listaActual = lista;
    grid.classList.toggle('grid-obras--mosaico', filtroActual === 'todas');
    grid.replaceChildren(...lista.map(tarjeta));
    estado.textContent = lista.length
      ? `Mostrando ${lista.length} ${lista.length === 1 ? 'obra' : 'obras'}.`
      : 'Todavía no hay obras en esta categoría.';
  }

  async function cargarObras() {
    try {
      const r = await fetch('data/obras.json', { cache: 'no-cache' });
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      obras = (await r.json()).filter((o) => o.visible !== false && (REVISION || (o.fotos && o.fotos.length)));
      ocultarFiltrosVacios();
      render();
    } catch (err) {
      console.error('[CGC] No se pudieron cargar las obras:', err);
      $('#grid-obras').replaceChildren();
      $('#obras-estado').textContent = 'No pudimos cargar las obras. Probá recargar la página.';
    }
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

  function mostrarFoto(k) {
    const fotos = (obraActual && obraActual.fotos) || [];
    if (!fotos.length) return;
    const n = fotos.length;
    indiceFoto = (k + n) % n;
    const caja = $('#ficha-foto');
    const etiqueta = `Foto ${indiceFoto + 1} de ${n} · ${obraActual.nombre}`;
    caja.replaceChildren(imgFoto(fotos[indiceFoto], etiqueta));
    caja.appendChild(crear('span', 'ficha__contador', `${indiceFoto + 1} / ${n}`));
    $$('.ficha__mini', $('#ficha-miniaturas')).forEach((b, i) =>
      b.setAttribute('aria-current', String(i === indiceFoto)));
  }

  function mostrarObra(i) {
    indiceObra = i;
    const obra = listaActual[i];
    obraActual = obra;
    const n = listaActual.length;
    const fotos = obra.fotos || [];

    const tipo = valorOPlaceholder(obra.tipo, PLACEHOLDER_GENERICO);
    const categoria = valorOPlaceholder(obra.categoria, PLACEHOLDERS.categoria);
    $('#ficha-cat').textContent = [categoria, tipo].filter(Boolean).join(' · ');
    $('#ficha-titulo').textContent = obra.nombre;

    const sup = obra.superficie_m2 === null || obra.superficie_m2 === undefined
      ? (REVISION ? PLACEHOLDERS.superficie_m2 : '')
      : formatoM2(obra.superficie_m2);
    $('#ficha-superficie').textContent = sup;
    $('#ficha-plazo').textContent = valorOPlaceholder(obra.plazo, PLACEHOLDERS.plazo);

    const campos = [
      ['Año', valorOPlaceholder(obra.anio, PLACEHOLDERS.anio)],
      ['Ubicación', valorOPlaceholder(obra.ubicacion, PLACEHOLDERS.ubicacion)],
      ['Destino', valorOPlaceholder(obra.destino, PLACEHOLDER_GENERICO)],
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

    if (fotos.length) {
      mostrarFoto(0);
    } else {
      $('#ficha-foto').replaceChildren(placeholderFoto(`Foto · ${obra.nombre}`));
    }

    $$('.js-pos', $('#ficha')).forEach((e) => { e.textContent = `${i + 1} de ${n}`; });
  }

  function moverObra(paso) {
    const n = listaActual.length;
    mostrarObra((indiceObra + paso + n) % n);
    $('#ficha').scrollTop = 0;
  }

  function abrirFicha(obra, disparador) {
    const dialogo = $('#ficha');
    disparadorFicha = disparador;
    mostrarObra(Math.max(0, listaActual.indexOf(obra)));
    dialogo.scrollTop = 0;
    document.documentElement.classList.add('ficha-abierta');
    if (typeof dialogo.showModal === 'function') dialogo.showModal();
    // El foco va a la X al abrir; el navegador mantiene el foco dentro del modal
    $('.ficha__cerrar', dialogo).focus({ preventScroll: true });
    track('ver_ficha_obra', { obra: obraActual.id, tipo: obraActual.tipo || '' });
  }

  function initFicha() {
    const dialogo = $('#ficha');
    if (!dialogo) return;

    $$('[data-cerrar]', dialogo).forEach((b) => {
      b.addEventListener('click', () => dialogo.close());
    });

    // Clic en el fondo oscuro (fuera del contenido) cierra
    dialogo.addEventListener('click', (e) => {
      if (e.target === dialogo) dialogo.close();
    });

    // Al cerrar: se libera el scroll del body y el foco vuelve a la tarjeta que abrió el popup
    dialogo.addEventListener('close', () => {
      document.documentElement.classList.remove('ficha-abierta');
      if (disparadorFicha) disparadorFicha.focus();
      disparadorFicha = null;
    });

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
      okTitulo.textContent = FORM_ENDPOINT ? 'Recibimos tu consulta.' : 'Modo demo: todavía no enviamos el correo.';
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
        }
        track('envio_formulario', { modo: FORM_ENDPOINT ? 'real' : 'demo' });
        mostrarOk(mensaje);
      } catch {
        status.textContent = MSG_ERROR_ENVIO;
      } finally {
        btn.disabled = false;
        btn.textContent = 'Enviar consulta';
      }
    });
  }

  // ===== Init =====
  function initRevision() {
    if (!REVISION) return;
    document.body.appendChild(crear('p', 'badge-revision', 'Modo revisión: se ven los pendientes'));
  }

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
    const ajustar = () => detalles.forEach((d, i) => { d.open = !celular.matches || i === 0; });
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
    edificio.classList.add('edificio--js');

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

  function init() {
    initRevision();
    initWhatsappLinks();
    initTelefono();
    initMenu();
    initCarrusel();
    initVisuales(initCifras());
    initFiltros();
    initFicha();
    initFormulario();
    initServicios();
    initTarjetas();
    initEdificio();
    initPie();
    cargarObras();
  }

  init();
})();
