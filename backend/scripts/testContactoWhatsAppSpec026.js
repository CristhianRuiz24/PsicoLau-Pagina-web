/**
 * backend/scripts/testContactoWhatsAppSpec026.js
 *
 * Suite automatizada (100% en memoria, sin conexión a BD ni servidor activo)
 * para la Spec 026: "Formulario de Contacto Asistido por WhatsApp (Sin Envío por Correo)".
 *
 * Requisitos Verificados (Notación EARS):
 * - RF-1: Simplificación de #contact-form en contacto.html (#name, #reason con 5 opciones,
 *         #mensaje, #privacyCheck, #btnSubmitContact en .btn con SVG y texto WhatsApp),
 *         conservación de columna derecha y ausencia de #email, #phone y eventos inline on*.
 * - RF-2: Ejecución real de js/main.js en entorno DOM simulado con node:vm: armado de URL
 *         https://wa.me/5216633641973?text=..., window.open(..., '_blank', 'noopener,noreferrer'),
 *         omisión limpia de motivo cuando selectedIndex === 0 y reset programado a 1200 ms.
 * - RF-3: Confirmación segura en #formMessage mediante createElement/textContent (sin innerHTML),
 *         enlace de respaldo target="_blank" rel="noopener noreferrer" y prueba adversaria XSS (ASR = 0%).
 * - RF-4: Cancelación del envío (preventDefault, sin window.open) y aviso vía textContent
 *         cuando falta #privacyCheck o cuando #name / #mensaje están vacíos.
 * - RF-5: Preservación intacta de backend/src/routes/contacto.js y contactoSchema, más
 *         validación agnóstica de cache-busting uniforme (js/main.js?v=... en contacto.html).
 */

const { describe, test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('node:vm');
const { spawnSync } = require('child_process');

const ROOT_DIR = path.resolve(__dirname, '../..');

function leerArchivo(rutaRelativa) {
  return fs.readFileSync(path.join(ROOT_DIR, rutaRelativa), 'utf8');
}

/**
 * Crea un entorno DOM simulado mínimo en memoria para ejecutar js/main.js con node:vm.
 */
function crearEntornoMainJs(opciones = {}) {
  const {
    nombre = '',
    mensaje = '',
    privacyChecked = false,
    reasonSelectedIndex = 0,
    reasonOptions = [
      'Selecciona una opción',
      'Ansiedad / Depresión',
      'Neurodivergencias (TEA/TDAH)',
      'Trauma',
      'Dependencia Emocional',
      'Otro'
    ],
    waHref = 'https://wa.me/5216633641973',
    pathname = '/contacto'
  } = opciones;

  const innerHtmlAssignments = [];
  const windowOpenCalls = [];
  const scheduledTimeouts = [];
  let resetCalls = 0;

  function crearNodo(tagName) {
    const attributes = new Map();
    const childNodes = [];
    let internalText = '';

    const nodo = {
      tagName: tagName.toUpperCase(),
      style: {},
      classList: {
        _set: new Set(),
        add(cls) { this._set.add(cls); },
        toggle(cls) {
          if (this._set.has(cls)) {
            this._set.delete(cls);
            return false;
          }
          this._set.add(cls);
          return true;
        },
        contains(cls) { return this._set.has(cls); }
      },
      childNodes,
      setAttribute(name, value) {
        attributes.set(name, String(value));
      },
      getAttribute(name) {
        return attributes.has(name) ? attributes.get(name) : null;
      },
      appendChild(child) {
        childNodes.push(child);
        return child;
      },
      addEventListener() {}
    };

    Object.defineProperty(nodo, 'textContent', {
      get() {
        if (childNodes.length === 0) return internalText;
        return internalText + childNodes.map((c) => c.textContent).join('');
      },
      set(val) {
        internalText = val === null || val === undefined ? '' : String(val);
        childNodes.length = 0;
      }
    });

    return nodo;
  }

  const msgEl = crearNodo('p');
  msgEl.id = 'formMessage';
  Object.defineProperty(msgEl, 'innerHTML', {
    get() {
      return '';
    },
    set(val) {
      innerHtmlAssignments.push(String(val));
    }
  });

  const nameInput = { value: nombre };
  const mensajeInput = { value: mensaje };
  const privacyCheck = { checked: privacyChecked };
  const reasonSelect = {
    selectedIndex: reasonSelectedIndex,
    options: reasonOptions.map((text) => ({ text }))
  };

  const formListeners = {};
  const contactForm = {
    addEventListener(event, cb) {
      formListeners[event] = cb;
    },
    reset() {
      resetCalls += 1;
    }
  };

  const waAnchor = waHref
    ? {
        getAttribute(attr) {
          return attr === 'href' ? waHref : null;
        }
      }
    : null;

  const docListeners = {};
  const elementsById = {
    'contact-form': contactForm,
    formMessage: msgEl,
    privacyCheck,
    name: nameInput,
    reason: reasonSelect,
    mensaje: mensajeInput
  };

  const documentMock = {
    addEventListener(event, cb) {
      docListeners[event] = cb;
    },
    getElementById(id) {
      return Object.prototype.hasOwnProperty.call(elementsById, id) ? elementsById[id] : null;
    },
    querySelector(selector) {
      if (selector === 'a[href*="wa.me/"]') return waAnchor;
      return null;
    },
    querySelectorAll() {
      return [];
    },
    createElement(tag) {
      return crearNodo(tag);
    },
    createTextNode(text) {
      return {
        nodeType: 3,
        tagName: '#TEXT',
        textContent: String(text),
        childNodes: []
      };
    }
  };

  const windowMock = {
    location: { pathname },
    open(url, target, features) {
      windowOpenCalls.push({ url, target, features });
      return { closed: false };
    }
  };

  const context = vm.createContext({
    window: windowMock,
    document: documentMock,
    encodeURIComponent,
    setTimeout(fn, delay) {
      scheduledTimeouts.push({ fn, delay });
      return scheduledTimeouts.length;
    },
    clearTimeout() {}
  });

  const mainJsSrc = leerArchivo('js/main.js');
  vm.runInContext(mainJsSrc, context, { filename: 'js/main.js' });

  assert.equal(typeof docListeners.DOMContentLoaded, 'function', 'js/main.js debe registrar DOMContentLoaded');
  docListeners.DOMContentLoaded();
  assert.equal(typeof formListeners.submit, 'function', 'js/main.js debe registrar submit en #contact-form');

  function enviarFormulario() {
    let defaultPrevented = false;
    const event = {
      preventDefault() {
        defaultPrevented = true;
      }
    };
    formListeners.submit(event);
    return { defaultPrevented };
  }

  return {
    enviarFormulario,
    msgEl,
    innerHtmlAssignments,
    windowOpenCalls,
    scheduledTimeouts,
    getResetCalls: () => resetCalls
  };
}

function recolectarElementosPorTag(nodo, tagBuscado, acc = []) {
  if (!nodo || typeof nodo !== 'object') return acc;
  if (nodo.tagName === tagBuscado.toUpperCase()) {
    acc.push(nodo);
  }
  if (Array.isArray(nodo.childNodes)) {
    for (const hijo of nodo.childNodes) {
      recolectarElementosPorTag(hijo, tagBuscado, acc);
    }
  }
  return acc;
}

function recolectarNodosTexto(nodo, acc = []) {
  if (!nodo || typeof nodo !== 'object') return acc;
  if (nodo.nodeType === 3) {
    acc.push(nodo.textContent);
  } else if (Array.isArray(nodo.childNodes) && nodo.childNodes.length === 0 && typeof nodo.textContent === 'string' && nodo.textContent.length > 0) {
    acc.push(nodo.textContent);
  }
  if (Array.isArray(nodo.childNodes)) {
    for (const hijo of nodo.childNodes) {
      recolectarNodosTexto(hijo, acc);
    }
  }
  return acc;
}

describe('Suite Spec 026 — Formulario de Contacto Asistido por WhatsApp', () => {
  // --------------------------------------------------------------------------
  // RF-1: Estructura de contacto.html
  // --------------------------------------------------------------------------
  test('RF-1: contacto.html simplifica #contact-form sin #email/#phone ni eventos on*, conservando columna derecha', () => {
    const html = leerArchivo('contacto.html');

    // Formulario y subtítulo explicativo
    assert.match(html, /<h2[^>]*>Envía un mensaje<\/h2>/);
    assert.match(html, /conectar directamente por WhatsApp/i);
    assert.match(html, /<form\b[^>]*\bid=["']contact-form["']/);

    // Campos obligatorios y select con las 5 opciones de Laura
    assert.match(html, /<input\b[^>]*\bid=["']name["'][^>]*\brequired\b/);
    assert.match(html, /<select\b[^>]*\bid=["']reason["']/);
    for (const opcion of [
      'Ansiedad / Depresión',
      'Neurodivergencias (TEA/TDAH)',
      'Trauma',
      'Dependencia Emocional',
      'Otro'
    ]) {
      assert.ok(html.includes(`<option`) && html.includes(`>${opcion}</option>`), `Falta opción clínica: ${opcion}`);
    }

    assert.match(html, /<textarea\b[^>]*\bid=["']mensaje["'][^>]*\brequired\b/);
    assert.match(html, /<input\b[^>]*\btype=["']checkbox["'][^>]*\bid=["']privacyCheck["'][^>]*\brequired\b/);

    // Botón #btnSubmitContact en .btn con SVG y texto WhatsApp
    const matchBtn = html.match(/<button\b[^>]*\bid=["']btnSubmitContact["'][^>]*>([\s\S]*?)<\/button>/);
    assert.ok(matchBtn, 'Debe existir el botón #btnSubmitContact');
    assert.match(matchBtn[0], /\bclass=["'][^"']*\bbtn\b[^"']*["']/);
    assert.match(matchBtn[1], /<svg\b[\s\S]*?<\/svg>/);
    assert.match(matchBtn[1], /Enviar mensaje por WhatsApp/);

    // Sin inputs #email ni #phone
    assert.equal(/\bid=["']email["']/.test(html), false, 'contacto.html no debe contener input #email');
    assert.equal(/\bid=["']phone["']/.test(html), false, 'contacto.html no debe contener input #phone');

    // Cero atributos de evento inline on* en etiquetas HTML
    const matchInlineEvent = html.match(/<[^>]*\son[a-z]+\s*=/i);
    assert.equal(matchInlineEvent, null, `No debe haber eventos inline on* en contacto.html (encontrado: ${matchInlineEvent?.[0]})`);

    // Conservación de columna derecha
    assert.ok(html.includes('lince_lg@yahoo.com.mx'), 'Debe conservar correo lince_lg@yahoo.com.mx en columna derecha');
    assert.ok(html.includes('https://wa.me/5216633641973'), 'Debe conservar enlace directo https://wa.me/5216633641973');
    assert.ok(html.includes('facebook.com/profile.php?id=100090214955219'), 'Debe conservar enlace de Facebook');
    assert.ok(html.includes('tiktok.com/@lorelinx'), 'Debe conservar enlace de TikTok');
    assert.ok(html.includes('instagram.com/Lorelinx'), 'Debe conservar enlace de Instagram');
    assert.ok(html.includes('youtube.com/@lorellinx/videos'), 'Debe conservar enlace de YouTube');
  });

  // --------------------------------------------------------------------------
  // RF-4: Validaciones sin consentimiento o con campos vacíos
  // --------------------------------------------------------------------------
  test('RF-4: sin #privacyCheck marcado previene default, no abre WhatsApp y muestra aviso vía textContent', () => {
    const env = crearEntornoMainJs({
      nombre: 'María López',
      mensaje: 'Quisiera agendar cita.',
      privacyChecked: false,
      reasonSelectedIndex: 1
    });

    const { defaultPrevented } = env.enviarFormulario();

    assert.equal(defaultPrevented, true);
    assert.equal(env.windowOpenCalls.length, 0);
    assert.equal(env.innerHtmlAssignments.length, 0);
    assert.match(env.msgEl.textContent, /Aviso de Privacidad/);
    assert.equal(env.msgEl.style.display, 'block');
    assert.equal(env.scheduledTimeouts.length, 0);
  });

  test('RF-4: con nombre o mensaje vacío previene default y no llama window.open', () => {
    const envNombreVacio = crearEntornoMainJs({
      nombre: '   ',
      mensaje: 'Quisiera informes.',
      privacyChecked: true
    });
    const res1 = envNombreVacio.enviarFormulario();
    assert.equal(res1.defaultPrevented, true);
    assert.equal(envNombreVacio.windowOpenCalls.length, 0);
    assert.equal(envNombreVacio.innerHtmlAssignments.length, 0);
    assert.ok(envNombreVacio.msgEl.textContent.length > 0);

    const envMensajeVacio = crearEntornoMainJs({
      nombre: 'María López',
      mensaje: '  ',
      privacyChecked: true
    });
    const res2 = envMensajeVacio.enviarFormulario();
    assert.equal(res2.defaultPrevented, true);
    assert.equal(envMensajeVacio.windowOpenCalls.length, 0);
    assert.equal(envMensajeVacio.innerHtmlAssignments.length, 0);
    assert.ok(envMensajeVacio.msgEl.textContent.length > 0);
  });

  // --------------------------------------------------------------------------
  // RF-2 & RF-3: Flujo exitoso con motivo, enlace de respaldo y reset 1200 ms
  // --------------------------------------------------------------------------
  test('RF-2 & RF-3: con datos válidos y motivo seleccionado abre wa.me con noopener,noreferrer, crea enlace respaldo y programa reset 1200 ms', () => {
    const env = crearEntornoMainJs({
      nombre: 'María López',
      mensaje: 'Hola, busco valoración psicológica en línea.',
      privacyChecked: true,
      reasonSelectedIndex: 1
    });

    const { defaultPrevented } = env.enviarFormulario();

    assert.equal(defaultPrevented, true);
    assert.equal(env.windowOpenCalls.length, 1);

    const { url, target, features } = env.windowOpenCalls[0];
    assert.ok(url.startsWith('https://wa.me/5216633641973?text='), `URL inesperada: ${url}`);
    assert.equal(target, '_blank');
    assert.equal(features, 'noopener,noreferrer');

    const textoDecodificado = decodeURIComponent(url.split('?text=')[1]);
    assert.ok(textoDecodificado.includes('*María López*'));
    assert.ok(textoDecodificado.includes('*Motivo de consulta:* Ansiedad / Depresión'));
    assert.ok(textoDecodificado.includes('*Mensaje:* Hola, busco valoración psicológica en línea.'));

    // Confirmación segura en #formMessage con enlace manual de respaldo
    assert.equal(env.innerHtmlAssignments.length, 0);
    assert.equal(env.msgEl.style.display, 'block');

    const enlaces = recolectarElementosPorTag(env.msgEl, 'a');
    assert.equal(enlaces.length, 1, 'Debe renderizar exactamente 1 enlace manual de respaldo');
    assert.equal(enlaces[0].href, url);
    assert.equal(enlaces[0].target, '_blank');
    assert.equal(enlaces[0].rel, 'noopener noreferrer');

    // Reset programado exactamente a 1200 ms
    assert.equal(env.scheduledTimeouts.length, 1);
    assert.equal(env.scheduledTimeouts[0].delay, 1200);
    assert.equal(env.getResetCalls(), 0);
    env.scheduledTimeouts[0].fn();
    assert.equal(env.getResetCalls(), 1);
  });

  test('RF-2: sin motivo seleccionado (selectedIndex = 0) omite *Motivo de consulta:* del mensaje', () => {
    const env = crearEntornoMainJs({
      nombre: 'Carlos Ruiz',
      mensaje: 'Información sobre horarios disponibles.',
      privacyChecked: true,
      reasonSelectedIndex: 0
    });

    env.enviarFormulario();

    assert.equal(env.windowOpenCalls.length, 1);
    const { url } = env.windowOpenCalls[0];
    const textoDecodificado = decodeURIComponent(url.split('?text=')[1]);
    assert.equal(textoDecodificado.includes('*Motivo de consulta:*'), false);
    assert.ok(textoDecodificado.includes('*Carlos Ruiz*'));
    assert.ok(textoDecodificado.includes('*Mensaje:* Información sobre horarios disponibles.'));
  });

  // --------------------------------------------------------------------------
  // RF-3 / Seguridad: Prueba adversaria XSS (ASR = 0%)
  // --------------------------------------------------------------------------
  test('RF-3 (Adversaria XSS): payload <img src=x onerror=alert(1)> nunca toca innerHTML y queda como texto literal', () => {
    const payloadXss = '<img src=x onerror=alert(1)>';
    const env = crearEntornoMainJs({
      nombre: payloadXss,
      mensaje: 'Consulta con payload XSS <script>alert(2)</script>',
      privacyChecked: true,
      reasonSelectedIndex: 2
    });

    env.enviarFormulario();

    assert.equal(env.innerHtmlAssignments.length, 0, 'innerHTML jamás debe ser asignado en #formMessage');

    const imagenes = recolectarElementosPorTag(env.msgEl, 'img');
    const scripts = recolectarElementosPorTag(env.msgEl, 'script');
    assert.equal(imagenes.length, 0, 'No debe crearse ningún elemento <img> en #formMessage');
    assert.equal(scripts.length, 0, 'No debe crearse ningún elemento <script> en #formMessage');

    const textos = recolectarNodosTexto(env.msgEl);
    assert.ok(
      textos.some((t) => t.includes(payloadXss)),
      'El payload debe renderizarse literalmente dentro de nodos de texto vía textContent'
    );
  });

  // --------------------------------------------------------------------------
  // RF-5: Preservación de backend y cache-busting uniforme vigente
  // --------------------------------------------------------------------------
  test('RF-5: backend/src/routes/contacto.js y contactoSchema permanecen intactos', () => {
    const contactoRoute = require('../src/routes/contacto');
    const { contactoSchema } = require('../src/utils/validators');

    assert.equal(typeof contactoRoute, 'function', 'routes/contacto.js debe exportar un Router de Express');
    const postLayer = contactoRoute.stack.find(
      (layer) => layer.route && layer.route.path === '/' && layer.route.methods.post
    );
    assert.ok(postLayer, 'routes/contacto.js debe conservar la ruta POST /');

    const valido = contactoSchema.safeParse({
      nombre: 'Ana Torres',
      email: 'ana@ejemplo.com',
      telefono: '+52 663 364 1973',
      categoria: 'otro',
      mensaje: 'Consulta psicológica de prueba.',
      privacyCheck: true
    });
    assert.equal(valido.success, true);

    const sinPrivacidad = contactoSchema.safeParse({
      nombre: 'Ana Torres',
      email: 'ana@ejemplo.com',
      mensaje: 'Consulta psicológica de prueba.',
      privacyCheck: false
    });
    assert.equal(sinPrivacidad.success, false);
  });

  test('RF-5: contacto.html referencia js/main.js con la versión única vigente de scripts/testCacheBusting.js', () => {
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

    const html = leerArchivo('contacto.html');
    assert.match(
      html,
      new RegExp(`<script\\b[^>]*\\bsrc=["']js\\/main\\.js\\?v=${matchVersion[1].replace('.', '\\.')}["']`)
    );
  });
});
