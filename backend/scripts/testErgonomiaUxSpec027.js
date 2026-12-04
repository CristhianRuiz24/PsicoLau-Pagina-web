/**
 * backend/scripts/testErgonomiaUxSpec027.js
 *
 * Suite automatizada (100% en memoria, sin conexión a BD ni servidor activo)
 * para la Spec 027: "Ergonomía y UX Clínica: Cancelación con Deshacer, Auto-Bloqueo (90 min),
 * Ergonomía Móvil, Tarifa Base Configurable y Modo Enfoque".
 *
 * Requisitos Verificados (Notación EARS):
 * - RF-1: toastManager.js (DOM seguro sin innerHTML ante XSS, textContent, .toast-action-btn)
 *         y citaState.js (cancelación diferida 5000 ms con Map independiente por citaId,
 *         reversión en «Deshacer» sin disparar fetch, y limpieza en toggleReactivarCita).
 * - RF-2: Erradicación de window.confirm / confirm() en citaState.js, soporte de
 *         'ELIMINAR_DEFINITIVO' en pedirAlcanceSerie y compatibilidad con #modalAlcanceSerie.
 * - RF-3: idleTimer.js (90 min, advertencia 89 min, throttle 5000 ms, psicolau_token,
 *         #modalAdvertenciaInactividad sin innerHTML, no-activación sin sesión) y
 *         login.js (mostrarAvisoInactividadSiExiste vía textContent con ASR = 0%).
 * - RF-4 & RF-6: CSS táctil (::after), .has-scroll-right, .grid-cita-focus-mode y
 *         .cita-highlight-target; weeklyTable.js (centrarColumnaHoyEnMovil,
 *         actualizarIndicadorScrollTabla, irAFechaDeCita, desactivarModoEnfoque) y
 *         app.js (llamada con (c.fechaHora, Number(c.id)) sin sobreescribir irAFechaDeCita).
 * - RF-5: #dp_tarifa_base en modal-datos-pago.html, ejecución de config.js en node:vm
 *         (getTarifaBaseConsulta y fallbacks) y jerarquía estricta en obtenerMontoSesion().
 * - RF-7: Cache-busting uniforme (>= 1.03) validado vía scripts/testCacheBusting.js.
 */

const { describe, test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('node:vm');
const { pathToFileURL } = require('node:url');
const { spawnSync } = require('node:child_process');

const ROOT_DIR = path.resolve(__dirname, '../..');

function leerArchivo(rutaRelativa) {
  return fs.readFileSync(path.join(ROOT_DIR, rutaRelativa), 'utf8');
}

/**
 * Ejecuta una función asíncrona aplicando overrides temporales sobre globalThis
 * y garantizando su restauración íntegra en bloque finally.
 */
async function withGlobalOverrides(overrides, fn) {
  const backup = new Map();
  for (const key of Object.keys(overrides)) {
    backup.set(key, {
      existed: Object.prototype.hasOwnProperty.call(globalThis, key),
      value: globalThis[key]
    });
    globalThis[key] = overrides[key];
  }

  try {
    return await fn();
  } finally {
    for (const [key, state] of backup.entries()) {
      if (state.existed) {
        globalThis[key] = state.value;
      } else {
        delete globalThis[key];
      }
    }
  }
}

/**
 * Crea un almacenamiento tipo Web Storage (localStorage / sessionStorage) en memoria.
 */
function crearStorageMock(inicial = {}) {
  const store = new Map(Object.entries(inicial).map(([k, v]) => [k, String(v)]));
  return {
    getItem(k) {
      return store.has(k) ? store.get(k) : null;
    },
    setItem(k, v) {
      store.set(k, String(v));
    },
    removeItem(k) {
      store.delete(k);
    },
    clear() {
      store.clear();
    }
  };
}

/**
 * Crea un simulador determinista de temporizadores (setTimeout / clearTimeout).
 */
function crearTimersMock() {
  let nextId = 1;
  const scheduled = [];
  const clearedIds = new Set();

  return {
    scheduled,
    clearedIds,
    setTimeoutFn(fn, delay) {
      const id = nextId++;
      scheduled.push({ id, fn, delay, cleared: false });
      return id;
    },
    clearTimeoutFn(id) {
      clearedIds.add(id);
      const entry = scheduled.find((item) => item.id === id);
      if (entry) entry.cleared = true;
    },
    getActiveByDelay(delay) {
      return scheduled.filter((item) => !item.cleared && item.delay === delay);
    }
  };
}

/**
 * Crea un entorno DOM mockeado con trampa en innerHTML para auditoría XSS (ASR = 0%).
 */
function crearDomMock(opciones = {}) {
  const { readyState = 'complete', trapInnerHtmlOnCreate = true } = opciones;
  const innerHtmlAssignments = [];
  const docListeners = new Map();
  const elementsById = new Map();

  function crearClassList(nodo) {
    const clases = new Set();
    return {
      add(...items) {
        for (const c of items) {
          if (c) clases.add(c);
        }
        nodo._syncClassName(clases);
      },
      remove(...items) {
        for (const c of items) {
          clases.delete(c);
        }
        nodo._syncClassName(clases);
      },
      toggle(cls, force) {
        if (force === true) {
          clases.add(cls);
        } else if (force === false) {
          clases.delete(cls);
        } else if (clases.has(cls)) {
          clases.delete(cls);
        } else {
          clases.add(cls);
        }
        nodo._syncClassName(clases);
        return clases.has(cls);
      },
      contains(cls) {
        return clases.has(cls);
      },
      _replaceFromClassName(str) {
        clases.clear();
        for (const token of String(str || '').split(/\s+/).filter(Boolean)) {
          clases.add(token);
        }
      }
    };
  }

  function matchSelector(nodo, selector) {
    if (!nodo || !selector) return false;
    const partes = selector.trim().split(/\s+/);
    const ultimo = partes[partes.length - 1];

    if (ultimo.startsWith('#')) {
      return nodo.id === ultimo.slice(1);
    }

    const matchTag = ultimo.match(/^[a-zA-Z0-9_-]+/);
    if (matchTag && nodo.tagName !== matchTag[0].toUpperCase()) {
      return false;
    }

    const classMatches = ultimo.match(/\.[a-zA-Z0-9_-]+/g) || [];
    for (const clsToken of classMatches) {
      if (!nodo.classList.contains(clsToken.slice(1))) {
        return false;
      }
    }

    return true;
  }

  function recolectar(nodo, selector, acc = []) {
    if (!nodo || !Array.isArray(nodo.children)) return acc;
    for (const child of nodo.children) {
      if (matchSelector(child, selector)) {
        acc.push(child);
      }
      recolectar(child, selector, acc);
    }
    return acc;
  }

  function crearNodo(tagName, idInicial = '', options = {}) {
    const trapInner = options.trapInnerHtml !== undefined ? options.trapInnerHtml : trapInnerHtmlOnCreate;
    const attributes = new Map();
    const listeners = new Map();
    let internalId = idInicial;
    let internalClassName = '';
    let internalText = '';
    let internalInnerHtml = '';
    let syncingClass = false;

    const nodo = {
      tagName: String(tagName || 'div').toUpperCase(),
      type: '',
      value: '',
      disabled: false,
      style: {},
      dataset: {},
      children: [],
      childNodes: [],
      parentNode: null,
      offsetLeft: 0,
      offsetWidth: 0,
      clientWidth: 0,
      scrollWidth: 0,
      scrollLeft: 0,
      onclick: null,
      scrollIntoViewCalls: [],
      focusCalls: 0,
      _syncClassName(setRef) {
        syncingClass = true;
        internalClassName = Array.from(setRef).join(' ');
        syncingClass = false;
      },
      setAttribute(name, value) {
        attributes.set(name, String(value));
      },
      getAttribute(name) {
        return attributes.has(name) ? attributes.get(name) : null;
      },
      appendChild(child) {
        if (!child) return child;
        child.parentNode = nodo;
        nodo.children.push(child);
        nodo.childNodes.push(child);
        if (child.id) {
          elementsById.set(child.id, child);
        }
        return child;
      },
      removeChild(child) {
        const idx = nodo.children.indexOf(child);
        if (idx !== -1) nodo.children.splice(idx, 1);
        const idx2 = nodo.childNodes.indexOf(child);
        if (idx2 !== -1) nodo.childNodes.splice(idx2, 1);
        if (child) child.parentNode = null;
        if (child && child.id && elementsById.get(child.id) === child) {
          elementsById.delete(child.id);
        }
        return child;
      },
      remove() {
        if (nodo.parentNode && typeof nodo.parentNode.removeChild === 'function') {
          nodo.parentNode.removeChild(nodo);
        }
      },
      addEventListener(evt, fn) {
        if (!listeners.has(evt)) listeners.set(evt, []);
        listeners.get(evt).push(fn);
      },
      removeEventListener(evt, fn) {
        const list = listeners.get(evt);
        if (!list) return;
        const idx = list.indexOf(fn);
        if (idx !== -1) list.splice(idx, 1);
      },
      dispatchEvent(evt) {
        const eventObj = typeof evt === 'string' ? { type: evt } : evt;
        const tipo = eventObj.type;
        if (!eventObj.preventDefault) eventObj.preventDefault = () => {};
        if (!eventObj.stopPropagation) eventObj.stopPropagation = () => {};
        const list = listeners.get(tipo) || [];
        for (const fn of [...list]) {
          fn(eventObj);
        }
        if (tipo === 'click' && typeof nodo.onclick === 'function') {
          nodo.onclick(eventObj);
        }
      },
      click() {
        nodo.dispatchEvent({ type: 'click', target: nodo, preventDefault() {}, stopPropagation() {} });
      },
      focus() {
        nodo.focusCalls += 1;
      },
      scrollIntoView(opts) {
        nodo.scrollIntoViewCalls.push(opts);
      },
      querySelector(selector) {
        return recolectar(nodo, selector)[0] || null;
      },
      querySelectorAll(selector) {
        return recolectar(nodo, selector);
      },
      _getListeners(evt) {
        return listeners.get(evt) || [];
      }
    };

    nodo.classList = crearClassList(nodo);

    Object.defineProperty(nodo, 'id', {
      get() {
        return internalId;
      },
      set(val) {
        const prev = internalId;
        internalId = val === null || val === undefined ? '' : String(val);
        if (prev && elementsById.get(prev) === nodo) {
          elementsById.delete(prev);
        }
        if (internalId) {
          elementsById.set(internalId, nodo);
        }
      }
    });

    Object.defineProperty(nodo, 'className', {
      get() {
        return internalClassName;
      },
      set(val) {
        internalClassName = val === null || val === undefined ? '' : String(val);
        if (!syncingClass) {
          nodo.classList._replaceFromClassName(internalClassName);
        }
      }
    });

    Object.defineProperty(nodo, 'textContent', {
      get() {
        if (nodo.children.length === 0) return internalText;
        return internalText + nodo.children.map((c) => c.textContent).join('');
      },
      set(val) {
        internalText = val === null || val === undefined ? '' : String(val);
        nodo.children.length = 0;
        nodo.childNodes.length = 0;
      }
    });

    Object.defineProperty(nodo, 'innerHTML', {
      get() {
        return internalInnerHtml;
      },
      set(val) {
        const strVal = val === null || val === undefined ? '' : String(val);
        if (trapInner) {
          innerHtmlAssignments.push({
            tagName: nodo.tagName,
            id: nodo.id,
            className: nodo.className,
            value: strVal
          });
        }
        internalInnerHtml = strVal;
        if (typeof options.onSetInnerHtml === 'function') {
          options.onSetInnerHtml(strVal, nodo);
        }
      }
    });

    if (idInicial) {
      elementsById.set(idInicial, nodo);
    }

    return nodo;
  }

  const body = crearNodo('body');

  const documentMock = {
    readyState,
    body,
    createElement(tag) {
      return crearNodo(tag);
    },
    getElementById(id) {
      return elementsById.get(id) || null;
    },
    querySelector(selector) {
      if (selector && selector.startsWith('#') && !selector.includes(' ')) {
        return elementsById.get(selector.slice(1)) || null;
      }
      if (selector === '#easyTableHead th.today-header') {
        const head = elementsById.get('easyTableHead');
        return head ? head.querySelector('th.today-header') : null;
      }
      return recolectar(body, selector)[0] || null;
    },
    querySelectorAll(selector) {
      return recolectar(body, selector);
    },
    addEventListener(evt, fn) {
      if (!docListeners.has(evt)) docListeners.set(evt, []);
      docListeners.get(evt).push(fn);
    },
    removeEventListener(evt, fn) {
      const list = docListeners.get(evt);
      if (!list) return;
      const idx = list.indexOf(fn);
      if (idx !== -1) list.splice(idx, 1);
    },
    dispatchEvent(evt) {
      const eventObj = typeof evt === 'string' ? { type: evt } : evt;
      const list = docListeners.get(eventObj.type) || [];
      for (const fn of [...list]) {
        fn(eventObj);
      }
    },
    _getListeners(evt) {
      return docListeners.get(evt) || [];
    }
  };

  function registrarElemento(tag, id, options = {}) {
    const el = crearNodo(tag, id, options);
    body.appendChild(el);
    return el;
  }

  return {
    documentMock,
    body,
    elementsById,
    innerHtmlAssignments,
    crearNodo,
    registrarElemento
  };
}

describe('Suite Integral Spec 027 — Ergonomía y UX Clínica', () => {
  // --------------------------------------------------------------------------
  // RF-1: toastManager.js con DOM mockeado y trampa innerHTML
  // --------------------------------------------------------------------------
  test('RF-1: toastManager.js inserta payload XSS vía textContent (jamás innerHTML) y Deshacer invoca callback y oculta el toast', async () => {
    const dom = crearDomMock();
    const timers = crearTimersMock();
    const mockWindow = {};

    await withGlobalOverrides(
      {
        window: mockWindow,
        document: dom.documentMock,
        requestAnimationFrame: (cb) => {
          cb();
          return 1;
        },
        setTimeout: timers.setTimeoutFn,
        clearTimeout: timers.clearTimeoutFn
      },
      async () => {
        const toastUrl = pathToFileURL(path.join(ROOT_DIR, 'panel/js/utils/toastManager.js')).href;
        const { mostrarToast, ocultarTodosLosToasts } = await import(toastUrl);

        const payloadXss = '<img src=x onerror=alert(1)>';
        let deshacerInvocado = 0;

        const toastEl = mostrarToast(payloadXss, 'warning', 5000, {
          texto: 'Deshacer',
          icono: 'fa-solid fa-rotate-left',
          callback: () => {
            deshacerInvocado += 1;
          }
        });

        assert.ok(toastEl, 'mostrarToast debe devolver el nodo del toast');
        assert.equal(
          dom.innerHtmlAssignments.length,
          0,
          `toastManager.js jamás debe asignar innerHTML (detectado: ${JSON.stringify(dom.innerHtmlAssignments)})`
        );
        assert.equal(toastEl.getAttribute('role'), 'alert');
        assert.equal(toastEl.classList.contains('toast-visible'), true);

        const container = dom.documentMock.getElementById('toastContainer');
        assert.ok(container, 'Debe crearse #toastContainer en document.body');
        assert.equal(container.children.length, 1);

        const msgNode = toastEl.querySelector('.toast-message');
        assert.ok(msgNode, 'Debe existir .toast-message');
        assert.equal(msgNode.textContent, payloadXss, 'El mensaje XSS debe quedar literal vía textContent');
        assert.equal(toastEl.querySelectorAll('img').length, 0, 'No debe crearse ningún nodo <img>');

        const actionBtn = toastEl.querySelector('.toast-action-btn');
        assert.ok(actionBtn, 'Debe existir el botón .toast-action-btn');
        assert.ok(actionBtn.textContent.includes('Deshacer'));

        // Pulsar botón Deshacer -> ejecuta callback y oculta el toast
        actionBtn.click();

        assert.equal(deshacerInvocado, 1, 'Pulsar .toast-action-btn debe invocar el callback de Deshacer');
        assert.equal(toastEl.classList.contains('toast-visible'), false, 'El toast debe perder toast-visible');
        assert.equal(toastEl.classList.contains('toast-hiding'), true, 'El toast debe pasar a estado toast-hiding');

        // Ejecutar el timer de remoción visual (220 ms)
        const removeTimers = timers.getActiveByDelay(220);
        assert.equal(removeTimers.length, 1, 'ocultarToast debe programar remoción del DOM en 220 ms');
        removeTimers[0].fn();
        assert.equal(container.children.length, 0, 'El toast debe eliminarse de #toastContainer tras ocultar');
        assert.equal(dom.innerHtmlAssignments.length, 0, 'Jamás debe asignarse innerHTML en todo el ciclo');

        ocultarTodosLosToasts();
      }
    );
  });

  // --------------------------------------------------------------------------
  // RF-1: citaState.js — cancelación diferida 5000 ms, Map por citaId, Deshacer y Reactivar
  // --------------------------------------------------------------------------
  test('RF-1: citaState.js difiere PATCH 5000 ms por citaId en Map, revierte Deshacer sin fetch y limpia timer en toggleReactivarCita', async () => {
    const dom = crearDomMock();
    const timers = crearTimersMock();
    const storage = crearStorageMock({ psicolau_token: 'jwt-test-027' });
    const fetchCalls = [];
    let sonidosPop = 0;

    const cita101 = {
      id: 101,
      estado_cita: 'PENDIENTE',
      fechaHora: '2026-12-10T10:00:00.000Z',
      paciente: { nombre: 'Ana Pérez' }
    };
    const cita102 = {
      id: 102,
      estado_cita: 'REALIZADA',
      fechaHora: '2026-12-10T11:00:00.000Z',
      paciente: { nombre: 'Luis Gómez' }
    };
    const cita103 = {
      id: 103,
      estado_cita: 'PENDIENTE',
      fechaHora: '2026-12-10T12:00:00.000Z',
      paciente: { nombre: 'Sofía Ruiz' }
    };

    const mockWindow = {
      API_URL: 'http://localhost:3001/api',
      citasCache: [cita101, cita102, cita103],
      reproducirSonidoPop: () => {
        sonidosPop += 1;
      }
    };

    await withGlobalOverrides(
      {
        window: mockWindow,
        document: dom.documentMock,
        localStorage: storage,
        requestAnimationFrame: (cb) => {
          cb();
          return 1;
        },
        setTimeout: timers.setTimeoutFn,
        clearTimeout: timers.clearTimeoutFn,
        fetch: async (url, opts) => {
          fetchCalls.push({ url, opts });
          return {
            ok: true,
            json: async () => ({ success: true })
          };
        }
      },
      async () => {
        const citaStateUrl = pathToFileURL(path.join(ROOT_DIR, 'panel/js/agenda/actions/citaState.js')).href;
        const toastUrl = pathToFileURL(path.join(ROOT_DIR, 'panel/js/utils/toastManager.js')).href;
        const {
          toggleCancelarCita,
          toggleReactivarCita,
          getCancelacionesPendientes
        } = await import(citaStateUrl);
        const { ocultarTodosLosToasts } = await import(toastUrl);

        const mapa = getCancelacionesPendientes();
        assert.ok(mapa instanceof Map, 'getCancelacionesPendientes() debe retornar un Map');
        mapa.clear();

        try {
          // Cancelar dos citas consecutivas (101 y 102) dentro de la ventana de 5 s
          await toggleCancelarCita(101);
          await toggleCancelarCita(102);

          assert.equal(cita101.estado_cita, 'CANCELADA');
          assert.equal(cita102.estado_cita, 'CANCELADA');
          assert.equal(sonidosPop >= 2, true);
          assert.equal(fetchCalls.length, 0, 'No debe disparar PATCH antes de que expiren los 5000 ms');
          assert.equal(mapa.size, 2, 'El Map debe mantener entradas independientes por cada citaId');
          assert.equal(mapa.get(101).estadoPrevio, 'PENDIENTE');
          assert.equal(mapa.get(102).estadoPrevio, 'REALIZADA');

          const timer101 = mapa.get(101).timerId;
          const timer102 = mapa.get(102).timerId;
          assert.notEqual(timer101, timer102, 'Cada citaId debe tener su propio timerId');

          const entry101 = timers.scheduled.find((t) => t.id === timer101);
          const entry102 = timers.scheduled.find((t) => t.id === timer102);
          assert.equal(entry101.delay, 5000);
          assert.equal(entry102.delay, 5000);

          // Pulsar «Deshacer» en el toast de la cita 101
          const container = dom.documentMock.getElementById('toastContainer');
          const toasts = container.querySelectorAll('.toast');
          const toast101 = toasts.find((t) => t.querySelector('.toast-message')?.textContent.includes('Ana Pérez'));
          assert.ok(toast101, 'Debe mostrarse el toast con el nombre de Ana Pérez');
          const btnDeshacer101 = toast101.querySelector('.toast-action-btn');
          assert.ok(btnDeshacer101);
          btnDeshacer101.click();

          assert.equal(cita101.estado_cita, 'PENDIENTE', 'Deshacer debe restaurar el estado previo de 101');
          assert.equal(cita102.estado_cita, 'CANCELADA', 'Deshacer 101 no debe afectar a 102');
          assert.equal(timers.clearedIds.has(timer101), true, 'Debe cancelar el timer de 101');
          assert.equal(timers.clearedIds.has(timer102), false, 'No debe cancelar el timer de 102');
          assert.equal(mapa.has(101), false);
          assert.equal(mapa.has(102), true);
          assert.equal(fetchCalls.length, 0, 'Deshacer antes de 5 s jamás debe disparar fetch');

          // Expirar el temporizador pendiente de 102 -> debe disparar PATCH CANCELADA
          await entry102.fn();
          assert.equal(mapa.has(102), false);
          assert.equal(fetchCalls.length, 1);
          assert.equal(fetchCalls[0].url, 'http://localhost:3001/api/agenda/citas/102/estado');
          assert.equal(fetchCalls[0].opts.method, 'PATCH');
          assert.deepEqual(JSON.parse(fetchCalls[0].opts.body), { estado_cita: 'CANCELADA' });

          // Verificar limpieza del temporizador pendiente al ejecutar toggleReactivarCita
          fetchCalls.length = 0;
          await toggleCancelarCita(103);
          assert.equal(mapa.has(103), true);
          const timer103 = mapa.get(103).timerId;

          await toggleReactivarCita(103);
          assert.equal(timers.clearedIds.has(timer103), true, 'toggleReactivarCita debe cancelar el timer pendiente de 103');
          assert.equal(mapa.has(103), false, 'toggleReactivarCita debe limpiar la entrada de 103 en el Map');
          assert.equal(cita103.estado_cita, 'PENDIENTE');
          assert.equal(fetchCalls.length, 1);
          assert.equal(fetchCalls[0].url, 'http://localhost:3001/api/agenda/citas/103/estado');
          assert.deepEqual(JSON.parse(fetchCalls[0].opts.body), { estado_cita: 'PENDIENTE' });
        } finally {
          for (const entry of mapa.values()) {
            timers.clearTimeoutFn(entry.timerId);
          }
          mapa.clear();
          ocultarTodosLosToasts();
        }
      }
    );
  });

  // --------------------------------------------------------------------------
  // RF-2: Erradicación de window.confirm y compatibilidad #modalAlcanceSerie
  // --------------------------------------------------------------------------
  test('RF-2: citaState.js tiene 0 window.confirm/confirm(), soporta ELIMINAR_DEFINITIVO y preserva #modalAlcanceSerie', async () => {
    const citaStateSrc = leerArchivo('panel/js/agenda/actions/citaState.js');
    const agendaHtmlSrc = leerArchivo('panel/agenda.html');

    assert.equal(/\bwindow\.confirm\b/.test(citaStateSrc), false, 'citaState.js no debe contener window.confirm');
    assert.equal(/\b(?:window\.)?confirm\s*\(/.test(citaStateSrc), false, 'citaState.js no debe contener confirm(');

    // Verificar estructura esperada en agenda.html
    for (const idRequerido of [
      'modalAlcanceSerie',
      'modalAlcanceIconContainer',
      'modalAlcanceIcon',
      'modalAlcanceTitulo',
      'modalAlcanceDescripcion',
      'btnAlcanceSoloEsta',
      'btnAlcanceEstaYSiguientes',
      'lblAlcanceSoloEsta',
      'lblAlcanceEstaYSiguientes',
      'btnAlcanceCancelar'
    ]) {
      assert.ok(
        agendaHtmlSrc.includes(`id="${idRequerido}"`),
        `panel/agenda.html debe conservar #${idRequerido} para compatibilidad de modales`
      );
    }

    const dom = crearDomMock();
    const timers = crearTimersMock();
    const storage = crearStorageMock({ psicolau_token: 'jwt-del-027' });
    const fetchCalls = [];
    const modal = dom.registrarElemento('div', 'modalAlcanceSerie');
    modal.style.display = 'none';
    dom.registrarElemento('div', 'modalAlcanceIconContainer');
    dom.registrarElemento('i', 'modalAlcanceIcon');
    const titulo = dom.registrarElemento('h3', 'modalAlcanceTitulo');
    const desc = dom.registrarElemento('p', 'modalAlcanceDescripcion');
    const btnSolo = dom.registrarElemento('button', 'btnAlcanceSoloEsta');
    const btnSerie = dom.registrarElemento('button', 'btnAlcanceEstaYSiguientes');
    const lblSolo = dom.registrarElemento('span', 'lblAlcanceSoloEsta');
    dom.registrarElemento('span', 'lblAlcanceEstaYSiguientes');
    const btnCancelar = dom.registrarElemento('button', 'btnAlcanceCancelar');

    const mockWindow = {
      API_URL: 'http://localhost:3001/api',
      citasCache: [
        { id: 501, estado_cita: 'CANCELADA', paciente: { nombre: 'Paciente Borrar' } }
      ]
    };

    await withGlobalOverrides(
      {
        window: mockWindow,
        document: dom.documentMock,
        localStorage: storage,
        requestAnimationFrame: (cb) => {
          cb();
          return 1;
        },
        setTimeout: timers.setTimeoutFn,
        clearTimeout: timers.clearTimeoutFn,
        fetch: async (url, opts) => {
          fetchCalls.push({ url, opts });
          return { ok: true, json: async () => ({ success: true }) };
        }
      },
      async () => {
        const citaStateUrl = pathToFileURL(path.join(ROOT_DIR, 'panel/js/agenda/actions/citaState.js')).href;
        const toastUrl = pathToFileURL(path.join(ROOT_DIR, 'panel/js/utils/toastManager.js')).href;
        const { pedirAlcanceSerie, eliminarDefinitivamente } = await import(citaStateUrl);
        const { ocultarTodosLosToasts } = await import(toastUrl);

        try {
          const payloadXss = '<img src=x onerror=alert(1)>';
          const promesaConfirmar = pedirAlcanceSerie('ELIMINAR_DEFINITIVO', 0, payloadXss);

          assert.equal(modal.style.display, 'flex');
          assert.equal(btnSerie.style.display, 'none');
          assert.equal(btnSolo.style.display, 'inline-flex');
          assert.equal(titulo.textContent, 'Eliminar Cita Permanentemente');
          assert.equal(lblSolo.textContent, 'Sí, eliminar definitivamente');
          assert.ok(desc.textContent.includes(payloadXss), 'La descripción debe renderizarse literalmente vía textContent');
          assert.equal(dom.innerHtmlAssignments.length, 0, 'pedirAlcanceSerie no debe asignar innerHTML');

          btnSolo.onclick();
          const resConfirm = await promesaConfirmar;
          assert.equal(resConfirm, 'SOLO_ESTA');
          assert.equal(modal.style.display, 'none');
          assert.equal(btnSerie.style.display, 'inline-flex');

          const promesaCancelar = pedirAlcanceSerie('ELIMINAR_DEFINITIVO', 0, 'Paciente Prueba');
          btnCancelar.onclick();
          const resCancel = await promesaCancelar;
          assert.equal(resCancel, null);

          // Verificar que eliminarDefinitivamente usa #modalAlcanceSerie y no dispara DELETE si se cancela
          const promDelCancel = eliminarDefinitivamente(501);
          assert.equal(modal.style.display, 'flex');
          btnCancelar.onclick();
          await promDelCancel;
          assert.equal(fetchCalls.length, 0, 'Cancelar eliminación definitiva no debe disparar DELETE');

          const promDelConfirm = eliminarDefinitivamente(501);
          btnSolo.onclick();
          await promDelConfirm;
          assert.equal(fetchCalls.length, 1);
          assert.equal(fetchCalls[0].url, 'http://localhost:3001/api/agenda/citas/501');
          assert.equal(fetchCalls[0].opts.method, 'DELETE');
        } finally {
          ocultarTodosLosToasts();
        }
      }
    );
  });

  // --------------------------------------------------------------------------
  // RF-3: idleTimer.js (90 min / 89 min / throttle 5 s / sin sesión / sin innerHTML)
  // --------------------------------------------------------------------------
  test('RF-3: idleTimer.js valida 90/89 min, throttle 5000 ms, no-activación sin sesión y modal seguro sin innerHTML', async () => {
    const dom = crearDomMock();
    const timers = crearTimersMock();
    const localStore = crearStorageMock();
    const sessionStore = crearStorageMock();
    const mockWindow = { location: { href: '/panel/agenda.html' } };
    let ahoraSimulado = 1_700_000_000_000;
    const origDateNow = Date.now;

    await withGlobalOverrides(
      {
        window: mockWindow,
        document: dom.documentMock,
        localStorage: localStore,
        sessionStorage: sessionStore,
        setTimeout: timers.setTimeoutFn,
        clearTimeout: timers.clearTimeoutFn
      },
      async () => {
        Date.now = () => ahoraSimulado;
        const idleUrl = pathToFileURL(path.join(ROOT_DIR, 'panel/js/utils/idleTimer.js')).href;
        const {
          TIEMPO_INACTIVIDAD_MS,
          TIEMPO_ADVERTENCIA_MS,
          THROTTLE_EVENTOS_MS,
          CLAVE_TOKEN,
          CLAVE_MENSAJE_INACTIVIDAD,
          iniciarIdleTimer,
          detenerIdleTimer,
          resetearTemporizador
        } = await import(idleUrl);

        try {
          assert.equal(TIEMPO_INACTIVIDAD_MS, 90 * 60 * 1000);
          assert.equal(TIEMPO_ADVERTENCIA_MS, 89 * 60 * 1000);
          assert.equal(THROTTLE_EVENTOS_MS, 5000);
          assert.equal(CLAVE_TOKEN, 'psicolau_token');
          assert.equal(CLAVE_MENSAJE_INACTIVIDAD, 'psicolau_mensaje_inactividad');

          // Sin sesión activa -> no activa monitoreo ni listeners ni timers
          const inicioSinToken = iniciarIdleTimer();
          assert.equal(inicioSinToken, false, 'No debe activar el idleTimer sin psicolau_token');
          assert.equal(timers.scheduled.length, 0);
          for (const evt of ['mousemove', 'keydown', 'touchstart', 'scroll', 'click']) {
            assert.equal(dom.documentMock._getListeners(evt).length, 0);
          }

          // Con sesión activa -> registra 5 listeners y programa timers de 89 min y 90 min
          localStore.setItem('psicolau_token', 'jwt-sesion-activa');
          const inicioConToken = iniciarIdleTimer();
          assert.equal(inicioConToken, true);
          for (const evt of ['mousemove', 'keydown', 'touchstart', 'scroll', 'click']) {
            assert.equal(dom.documentMock._getListeners(evt).length, 1, `Debe registrar listener para ${evt}`);
          }

          assert.equal(timers.getActiveByDelay(TIEMPO_ADVERTENCIA_MS).length, 1);
          assert.equal(timers.getActiveByDelay(TIEMPO_INACTIVIDAD_MS).length, 1);

          // Throttle: evento a los 2000 ms (< 5000 ms) debe ignorarse
          ahoraSimulado += 2000;
          assert.equal(resetearTemporizador(false), false, 'Debe respetar throttle de 5000 ms');

          // Tras 5500 ms totales (> 5000 ms), debe reprogramar timers
          ahoraSimulado += 3500;
          const prevWarnId = timers.getActiveByDelay(TIEMPO_ADVERTENCIA_MS)[0].id;
          assert.equal(resetearTemporizador(false), true);
          assert.equal(timers.clearedIds.has(prevWarnId), true);

          // Disparar advertencia de 89 minutos -> crea #modalAdvertenciaInactividad sin innerHTML
          const warnEntry = timers.getActiveByDelay(TIEMPO_ADVERTENCIA_MS)[0];
          warnEntry.fn();

          assert.equal(dom.innerHtmlAssignments.length, 0, 'idleTimer.js no debe asignar innerHTML en el modal');
          const modalAdv = dom.documentMock.getElementById('modalAdvertenciaInactividad');
          assert.ok(modalAdv, 'Debe crearse #modalAdvertenciaInactividad');
          assert.equal(modalAdv.style.display, 'flex');
          assert.equal(modalAdv.getAttribute('role'), 'dialog');

          const tituloAdv = dom.documentMock.getElementById('tituloAdvertenciaInactividad');
          const mensajeAdv = dom.documentMock.getElementById('mensajeAdvertenciaInactividad');
          const btnContinuar = dom.documentMock.getElementById('btnContinuarSesion');
          const btnCerrar = dom.documentMock.getElementById('btnCerrarSesionAhora');
          assert.equal(tituloAdv.textContent, '¿Sigues trabajando?');
          assert.ok(mensajeAdv.textContent.includes('1 minuto'));
          assert.equal(btnContinuar.textContent, 'Seguir trabajando');
          assert.equal(btnCerrar.textContent, 'Cerrar sesión ahora');

          // Pulsar "Seguir trabajando" oculta modal y mantiene token
          btnContinuar.click();
          assert.equal(modalAdv.style.display, 'none');
          assert.equal(localStore.getItem('psicolau_token'), 'jwt-sesion-activa');

          // Disparar cierre automático de 90 minutos
          const closeEntry = timers.getActiveByDelay(TIEMPO_INACTIVIDAD_MS)[0];
          closeEntry.fn();

          assert.equal(localStore.getItem('psicolau_token'), null, 'Debe eliminar psicolau_token al expirar 90 min');
          const avisoGuardado = sessionStore.getItem('psicolau_mensaje_inactividad');
          assert.ok(avisoGuardado && avisoGuardado.includes('90 minutos'), 'Debe guardar aviso institucional en sessionStorage');
          assert.equal(mockWindow.location.href, '/panel/index.html');

          for (const evt of ['mousemove', 'keydown', 'touchstart', 'scroll', 'click']) {
            assert.equal(dom.documentMock._getListeners(evt).length, 0, `Debe limpiar listener ${evt} al cerrar`);
          }
        } finally {
          detenerIdleTimer();
          Date.now = origDateNow;
        }
      }
    );

    const agendaIndexSrc = leerArchivo('panel/js/agenda/index.js');
    assert.match(agendaIndexSrc, /iniciarIdleTimer/);
    assert.match(agendaIndexSrc, /detenerIdleTimer/);
    assert.match(agendaIndexSrc, /psicolau_token/);
  });

  // --------------------------------------------------------------------------
  // RF-3: panel/js/login.js (mostrarAvisoInactividadSiExiste vía textContent, XSS ASR=0%)
  // --------------------------------------------------------------------------
  test('RF-3: login.js lee y limpia psicolau_mensaje_inactividad vía textContent neutralizando payloads XSS', async () => {
    const dom = crearDomMock();
    const localStore = crearStorageMock(); // sin token para evitar redirección al importar login.js
    const sessionStore = crearStorageMock();
    const errorMsgEl = dom.registrarElemento('p', 'errorMessage');
    errorMsgEl.style.display = 'none';
    dom.registrarElemento('form', 'loginForm');

    await withGlobalOverrides(
      {
        window: { location: { href: '/panel/index.html' } },
        document: dom.documentMock,
        localStorage: localStore,
        sessionStorage: sessionStore
      },
      async () => {
        const loginUrl = pathToFileURL(path.join(ROOT_DIR, 'panel/js/login.js')).href;
        const { mostrarAvisoInactividadSiExiste } = await import(loginUrl);

        // Sin mensaje pendiente
        assert.equal(mostrarAvisoInactividadSiExiste(), false);

        // Con mensaje institucional legítimo
        const msgLegitimo = 'Tu sesión se cerró automáticamente tras 90 minutos de inactividad.';
        sessionStore.setItem('psicolau_mensaje_inactividad', msgLegitimo);
        const mostrado = mostrarAvisoInactividadSiExiste();
        assert.equal(mostrado, true);
        assert.equal(sessionStore.getItem('psicolau_mensaje_inactividad'), null, 'Debe eliminar clave tras leerla');
        assert.equal(errorMsgEl.textContent, msgLegitimo);
        assert.equal(errorMsgEl.style.display, 'block');
        assert.equal(dom.innerHtmlAssignments.length, 0);

        // Prueba adversaria XSS (ASR = 0%)
        const payloadXss = '<img src=x onerror=alert(1)><script>alert(2)</script>';
        sessionStore.setItem('psicolau_mensaje_inactividad', payloadXss);
        const mostradoXss = mostrarAvisoInactividadSiExiste();
        assert.equal(mostradoXss, true);
        assert.equal(sessionStore.getItem('psicolau_mensaje_inactividad'), null);
        assert.equal(errorMsgEl.textContent, payloadXss, 'Payload XSS debe quedar neutralizado como texto literal');
        assert.equal(dom.innerHtmlAssignments.length, 0, 'login.js jamás debe usar innerHTML para aviso de inactividad');
        assert.equal(errorMsgEl.querySelectorAll('img').length, 0);
        assert.equal(errorMsgEl.querySelectorAll('script').length, 0);
      }
    );
  });

  // --------------------------------------------------------------------------
  // RF-4 & RF-6: Reglas CSS táctiles, scroll y modo enfoque
  // --------------------------------------------------------------------------
  test('RF-4 & RF-6: easy-table.css y responsive.css incluyen ::after táctil, .has-scroll-right, .grid-cita-focus-mode y .cita-highlight-target', () => {
    const easyTableCss = leerArchivo('panel/css/components/easy-table.css');
    const responsiveCss = leerArchivo('panel/css/components/responsive.css');

    assert.match(easyTableCss, /\.easytable-wrapper\.has-scroll-right\b/);
    assert.match(easyTableCss, /\.grid-cita-focus-mode\b/);
    assert.match(easyTableCss, /\.cita-highlight-target\b/);
    assert.match(easyTableCss, /#1E94A8/i);

    assert.match(responsiveCss, /@media\s*\(max-width:\s*900px\)/);
    assert.match(responsiveCss, /::after\b/);
    assert.match(responsiveCss, /inset:\s*-6px\b/);
  });

  // --------------------------------------------------------------------------
  // RF-4 & RF-6: weeklyTable.js (centrarColumnaHoyEnMovil, irAFechaDeCita, desactivarModoEnfoque)
  // --------------------------------------------------------------------------
  test('RF-4 & RF-6: weeklyTable.js centra columna de hoy en móvil, actualiza .has-scroll-right y gestiona modo enfoque', async () => {
    const dom = crearDomMock();
    const timers = crearTimersMock();

    const hoy = new Date();
    const fechaTarget = new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate() + 14, 10, 0, 0);
    const citaTargetId = 777;

    let bloqueTarget = null;

    const wrapper = dom.registrarElemento('div', 'easyTableWrapper');
    wrapper.clientWidth = 360;
    wrapper.scrollWidth = 1040;
    wrapper.scrollLeft = 0;

    const thead = dom.registrarElemento('thead', 'easyTableHead', {
      trapInnerHtml: false,
      onSetInnerHtml: (html) => {
        thead.children.length = 0;
        if (html.includes('today-header')) {
          const thHoy = dom.crearNodo('th');
          thHoy.className = 'today-header';
          thHoy.offsetLeft = 420;
          thHoy.offsetWidth = 135;
          thead.appendChild(thHoy);
        }
      }
    });

    const tbody = dom.registrarElemento('tbody', 'easyTableBody', {
      trapInnerHtml: false,
      onSetInnerHtml: (html) => {
        tbody.children.length = 0;
        if (html.includes(`id="cita-block-${citaTargetId}"`)) {
          bloqueTarget = dom.crearNodo('div', `cita-block-${citaTargetId}`);
          bloqueTarget.className = 'appointment-block';
          tbody.appendChild(bloqueTarget);
        }
      }
    });

    dom.registrarElemento('h2', 'rangoSemana');
    dom.registrarElemento('div', 'panelResultadosBusqueda');
    const busquedaInput = dom.registrarElemento('input', 'busquedaInput');
    busquedaInput.value = 'Mariana';
    const btnLimpiar = dom.registrarElemento('button', 'btnLimpiarBusqueda');
    btnLimpiar.style.display = 'block';

    const mockWindow = {
      innerWidth: 375,
      currentWeekOffset: 0,
      filtroDias: 7,
      terminoBusqueda: 'mariana',
      citasCache: [
        {
          id: citaTargetId,
          fechaHora: fechaTarget.toISOString(),
          estado_cita: 'PENDIENTE',
          estado_pago: 'POR_PAGAR',
          color: '#3EB8CC',
          paciente: { nombre: 'Mariana López' }
        }
      ]
    };

    await withGlobalOverrides(
      {
        window: mockWindow,
        document: dom.documentMock,
        requestAnimationFrame: (cb) => {
          cb();
          return 1;
        },
        setTimeout: timers.setTimeoutFn,
        clearTimeout: timers.clearTimeoutFn
      },
      async () => {
        const weeklyUrl = pathToFileURL(path.join(ROOT_DIR, 'panel/js/agenda/render/weeklyTable.js')).href;
        const {
          centrarColumnaHoyEnMovil,
          actualizarIndicadorScrollTabla,
          irAFechaDeCita,
          desactivarModoEnfoque
        } = await import(weeklyUrl);

        try {
          // 1. Indicador .has-scroll-right
          actualizarIndicadorScrollTabla();
          assert.equal(wrapper.classList.contains('has-scroll-right'), true, 'Debe activar .has-scroll-right cuando hay desborde');
          wrapper.scrollLeft = 680;
          actualizarIndicadorScrollTabla();
          assert.equal(wrapper.classList.contains('has-scroll-right'), false, 'Debe ocultar .has-scroll-right al llegar al final');
          wrapper.scrollLeft = 0;

          // 2. Auto-centrado de .today-header en móvil (<= 900px)
          const thHoy = dom.crearNodo('th');
          thHoy.className = 'today-header';
          thHoy.offsetLeft = 420;
          thHoy.offsetWidth = 135;
          thead.appendChild(thHoy);

          centrarColumnaHoyEnMovil();
          assert.equal(wrapper.scrollLeft, 308, 'En móvil (<= 900px) debe centrar .today-header');

          // En escritorio (> 900px) no debe alterar scrollLeft
          wrapper.scrollLeft = 0;
          mockWindow.innerWidth = 1280;
          centrarColumnaHoyEnMovil();
          assert.equal(wrapper.scrollLeft, 0);
          mockWindow.innerWidth = 375;

          // 3. irAFechaDeCita + modo enfoque visual
          irAFechaDeCita(fechaTarget.toISOString(), citaTargetId);

          assert.equal(mockWindow.currentWeekOffset, 2, 'Debe navegar al offset semanal de la cita (+2 semanas)');
          assert.equal(mockWindow.terminoBusqueda, '', 'Debe limpiar terminoBusqueda al enfocar cita');
          assert.equal(busquedaInput.value, '');
          assert.equal(btnLimpiar.style.display, 'none');
          assert.ok(bloqueTarget, 'renderEasyTable debe haber renderizado #cita-block-777');
          assert.equal(bloqueTarget.scrollIntoViewCalls.length, 1);
          assert.deepEqual(bloqueTarget.scrollIntoViewCalls[0], {
            behavior: 'smooth',
            block: 'center',
            inline: 'center'
          });
          assert.equal(tbody.classList.contains('grid-cita-focus-mode'), true);
          assert.equal(bloqueTarget.classList.contains('cita-highlight-target'), true);

          // El modo enfoque debe desactivarse con Escape
          dom.documentMock.dispatchEvent({ type: 'keydown', key: 'Escape' });
          assert.equal(tbody.classList.contains('grid-cita-focus-mode'), false);
          assert.equal(bloqueTarget.classList.contains('cita-highlight-target'), false);

          // Volver a enfocar y validar desactivación al hacer clic
          irAFechaDeCita(fechaTarget.toISOString(), citaTargetId);
          assert.equal(tbody.classList.contains('grid-cita-focus-mode'), true);
          const clickTimers = timers.getActiveByDelay(0);
          assert.ok(clickTimers.length >= 1, 'Debe programar listener click diferido para salir de enfoque');
          clickTimers[clickTimers.length - 1].fn();
          dom.documentMock.dispatchEvent({ type: 'click', target: dom.body });
          assert.equal(tbody.classList.contains('grid-cita-focus-mode'), false);
          assert.equal(bloqueTarget.classList.contains('cita-highlight-target'), false);

          // Volver a enfocar y validar expiración automática a los 3500 ms
          irAFechaDeCita(fechaTarget.toISOString(), citaTargetId);
          assert.equal(tbody.classList.contains('grid-cita-focus-mode'), true);
          const timersEnfoque = timers.getActiveByDelay(3500);
          assert.equal(timersEnfoque.length, 1, 'Debe programar desactivación automática a los 3500 ms');
          timersEnfoque[0].fn();
          assert.equal(tbody.classList.contains('grid-cita-focus-mode'), false);
          assert.equal(bloqueTarget.classList.contains('cita-highlight-target'), false);
        } finally {
          desactivarModoEnfoque();
        }
      }
    );
  });

  // --------------------------------------------------------------------------
  // RF-6: panel/js/app.js pasa (c.fechaHora, Number(c.id)) y no sobreescribe window.irAFechaDeCita
  // --------------------------------------------------------------------------
  test('RF-6: app.js pasa (c.fechaHora, Number(c.id)) en resultados de búsqueda y respeta window.irAFechaDeCita existente', () => {
    const appSrc = leerArchivo('panel/js/app.js');

    assert.equal(
      /\bonclick\s*=/i.test(appSrc),
      false,
      'app.js no debe contener atributos HTML inline onclick='
    );
    assert.match(
      appSrc,
      /data-action="ir-a-fecha-cita"\s+data-id="\$\{Number\(c\.id\)\}"\s+data-fecha="\$\{escapeHtml\(c\.fechaHora\s*\|\|\s*''\)\}"/,
      'app.js debe emitir data-action="ir-a-fecha-cita" con data-id y data-fecha escapado en el buscador global'
    );
    assert.match(
      appSrc,
      /if\s*\(\s*typeof\s+window\.irAFechaDeCita\s*!==\s*['"]function['"]\s*\)/,
      'app.js debe proteger window.irAFechaDeCita con guarda para no sobreescribir weeklyTable.js'
    );

    const dom = crearDomMock({ readyState: 'loading', trapInnerHtml: false });
    const panelResultados = dom.registrarElemento('div', 'panelResultadosBusqueda');
    dom.registrarElemento('button', 'btnLimpiarBusqueda');
    const sentinelIrAFecha = () => 'implementacion-weeklyTable';

    const windowMock = {
      location: { pathname: '/panel/agenda.html' },
      irAFechaDeCita: sentinelIrAFecha,
      directorioPacientesCache: [],
      citasCache: []
    };

    const citasPrueba = [
      {
        id: 42,
        fechaHora: '2026-12-18T16:00:00.000Z',
        estado_cita: 'PENDIENTE',
        estado_pago: 'POR_PAGAR',
        color: '#EC5E86',
        categoria: 'Seguimiento',
        paciente: { id: 9, nombre: 'Carolina Vega', telefono: '+52 6630001122' }
      }
    ];

    const context = vm.createContext({
      window: windowMock,
      document: dom.documentMock,
      localStorage: crearStorageMock({ psicolau_token: 'jwt-app' }),
      API_URL: 'http://localhost:3001/api',
      citasCache: citasPrueba,
      currentWeekOffset: 0,
      terminoBusqueda: '',
      renderEasyTable: () => {},
      escapeHtml: (s) => String(s || ''),
      console,
      setTimeout,
      clearTimeout
    });

    vm.runInContext(appSrc, context, { filename: 'panel/js/app.js' });

    assert.equal(
      windowMock.irAFechaDeCita,
      sentinelIrAFecha,
      'app.js jamás debe sobreescribir window.irAFechaDeCita si ya fue definida'
    );

    windowMock.filtrarCitasEnTabla('Carolina');
    assert.equal(
      /\bonclick\s*=/i.test(panelResultados.innerHTML),
      false,
      'El resultado de búsqueda no debe emitir atributos HTML inline onclick='
    );
    assert.ok(
      panelResultados.innerHTML.includes('data-action="ir-a-fecha-cita"'),
      'El resultado de búsqueda debe incluir data-action="ir-a-fecha-cita"'
    );
    assert.ok(
      panelResultados.innerHTML.includes('data-id="42"'),
      'El resultado de búsqueda debe incluir data-id="42"'
    );
    assert.ok(
      panelResultados.innerHTML.includes('data-fecha="2026-12-18T16:00:00.000Z"'),
      'El resultado de búsqueda debe incluir data-fecha="2026-12-18T16:00:00.000Z"'
    );
  });

  // --------------------------------------------------------------------------
  // RF-5: #dp_tarifa_base, getTarifaBaseConsulta() en config.js y fallbacks
  // --------------------------------------------------------------------------
  test('RF-5: modal-datos-pago.html contiene #dp_tarifa_base y config.js valida getTarifaBaseConsulta() en node:vm', () => {
    const modalDatosPagoHtml = leerArchivo('panel/partials/modals/modal-datos-pago.html');
    assert.match(modalDatosPagoHtml, /<input\b[^>]*\bid=["']dp_tarifa_base["'][^>]*>/);
    assert.match(modalDatosPagoHtml, /<input\b[^>]*\btype=["']number["'][^>]*\bid=["']dp_tarifa_base["']/);

    const configSrc = leerArchivo('panel/js/config.js');

    function evaluarGetTarifaBase(datosStorage) {
      const storage = crearStorageMock(datosStorage);
      const windowMock = {
        location: { hostname: 'localhost', protocol: 'http:' }
      };
      const context = vm.createContext({
        window: windowMock,
        localStorage: storage,
        parseInt,
        Number,
        JSON,
        Infinity
      });
      vm.runInContext(configSrc, context, { filename: 'panel/js/config.js' });
      return {
        tarifa: windowMock.getTarifaBaseConsulta(),
        datosPago: windowMock.getDatosPago()
      };
    }

    // 1. Valor válido explícito en psicolau_tarifa_base tiene prioridad
    assert.equal(
      evaluarGetTarifaBase({
        psicolau_tarifa_base: '750',
        psicolau_datos_pago: JSON.stringify({ tarifaBase: 650 })
      }).tarifa,
      750
    );

    // 2. Fallback a psicolau_datos_pago.tarifaBase si falta psicolau_tarifa_base
    assert.equal(
      evaluarGetTarifaBase({
        psicolau_datos_pago: JSON.stringify({ banco: 'BBVA', tarifaBase: 680 })
      }).tarifa,
      680
    );

    // 3. Respaldo seguro 500 cuando no hay configuración
    assert.equal(evaluarGetTarifaBase({}).tarifa, 500);

    // 4. Respaldo seguro 500 ante valores inválidos (0, -50, 'abc', NaN)
    for (const invalido of ['0', '-50', 'abc', 'NaN', '']) {
      assert.equal(
        evaluarGetTarifaBase({ psicolau_tarifa_base: invalido }).tarifa,
        500,
        `psicolau_tarifa_base="${invalido}" debe caer al respaldo 500`
      );
      assert.equal(
        evaluarGetTarifaBase({
          psicolau_datos_pago: JSON.stringify({ tarifaBase: invalido === 'NaN' ? Number.NaN : invalido })
        }).tarifa,
        500,
        `psicolau_datos_pago.tarifaBase="${invalido}" debe caer al respaldo 500`
      );
    }
  });

  // --------------------------------------------------------------------------
  // RF-5: Jerarquía estricta en obtenerMontoSesion() de contabilidad.js
  // --------------------------------------------------------------------------
  test('RF-5: contabilidad.js (obtenerMontoSesion) respeta cita.monto > paciente.tarifaDefecto > 4000 evaluación > getTarifaBaseConsulta()', async () => {
    const contabilidadUrl = pathToFileURL(path.join(ROOT_DIR, 'panel/js/pagos/utils/contabilidad.js')).href;
    const { obtenerMontoSesion } = await import(contabilidadUrl);

    await withGlobalOverrides(
      {
        window: {
          getTarifaBaseConsulta: () => 850
        }
      },
      async () => {
        // 1. cita.monto guardado (incluyendo cortesía $0) tiene prioridad máxima
        assert.equal(
          obtenerMontoSesion({
            monto: 600,
            categoria: 'Consulta',
            paciente: { nombre: 'Paciente A', tarifaDefecto: 700 }
          }),
          600
        );
        assert.equal(
          obtenerMontoSesion({
            monto: 0,
            categoria: 'Cortesía',
            paciente: { nombre: 'Paciente Cortesía', tarifaDefecto: 700 }
          }),
          0
        );

        // 2. paciente.tarifaDefecto tiene prioridad sobre Evaluación (4000) y tarifa base (850)
        assert.equal(
          obtenerMontoSesion({
            monto: null,
            categoria: 'Consulta',
            paciente: { nombre: 'Paciente Recurrente', tarifaDefecto: 700 }
          }),
          700
        );
        assert.equal(
          obtenerMontoSesion({
            monto: undefined,
            categoria: '[EVALUACION] Neuropsicológica',
            paciente: { nombre: 'Paciente Eval Acordada', tarifaDefecto: 3500 }
          }),
          3500
        );

        // 3. Evaluación sin monto ni tarifaDefecto mantiene 4000 sobre tarifa base (850)
        assert.equal(
          obtenerMontoSesion({
            monto: null,
            categoria: '[EVALUACION] Diagnóstica',
            paciente: { nombre: 'Paciente Nuevo Eval', tarifaDefecto: null }
          }),
          4000
        );

        // 4. Individual sin monto ni tarifaDefecto toma getTarifaBaseConsulta() (850)
        assert.equal(
          obtenerMontoSesion({
            monto: null,
            categoria: 'Primera vez',
            paciente: { nombre: 'Paciente Nuevo', tarifaDefecto: null }
          }),
          850
        );

        // 5. Bloqueo siempre retorna 0
        assert.equal(
          obtenerMontoSesion({
            monto: 900,
            categoria: '[BLOQUEO] Comida',
            paciente: { nombre: '[BLOQUEO] Comida', tarifaDefecto: 700 }
          }),
          0
        );
      }
    );
  });

  // --------------------------------------------------------------------------
  // RF-7: Cache-busting uniforme (>= 1.03) y registro de toasts.css
  // --------------------------------------------------------------------------
  test('RF-7: scripts/testCacheBusting.js aprueba con versión única >= 1.03 y panel.css importa toasts.css con esa versión', () => {
    const cacheBustScript = path.join(ROOT_DIR, 'scripts/testCacheBusting.js');
    const res = spawnSync(process.execPath, [cacheBustScript], {
      cwd: ROOT_DIR,
      encoding: 'utf8'
    });

    assert.equal(
      res.status,
      0,
      `testCacheBusting.js falló (código ${res.status}):\n${res.stdout}\n${res.stderr}`
    );
    assert.match(res.stdout, /Todas las pruebas de cache-busting pasaron satisfactoriamente/);

    const matchVersion = res.stdout.match(/Versión única:\s*(\d+\.\d+)\b/);
    assert.ok(matchVersion, `No se detectó la versión única en testCacheBusting.js:\n${res.stdout}`);

    const versionActual = matchVersion[1];
    assert.ok(
      parseFloat(versionActual) >= 1.03,
      `La versión única (${versionActual}) debe ser >= 1.03`
    );

    const panelCss = leerArchivo('panel/css/panel.css');
    assert.match(
      panelCss,
      new RegExp(`@import\\s+url\\(['"]\\.\\/components\\/toasts\\.css\\?v=${versionActual.replace('.', '\\.')}['"]\\)`)
    );
  });
});
