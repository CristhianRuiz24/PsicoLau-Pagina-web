/**
 * agendaHelpers.js — Funciones auxiliares para la gestión de citas y series en la agenda.
 * Desacopla la lógica de negocio, normalización y validaciones de agendaController.js.
 */

const {
  cifrarPaciente,
  descifrarPaciente,
  generarBlindIndex,
  descifrar,
  esCifrado
} = require('./crypto');

const ETIQUETAS_ESTRUCTURALES = new Set(['[BLOQUEO]', '[GRUPAL]', '[EVALUACION]']);
const REGEX_PREFIJO_CON_ESPACIOS = /^\[(BLOQUEO|GRUPAL|EVALUACION)\]\s*/i;
const REGEX_PREFIJO_UNICO = /^\[(BLOQUEO|GRUPAL|EVALUACION)\]/i;

/**
 * Valida y convierte un monto a número flotante >= 0
 * @param {any} monto
 * @returns {number|null} Monto numérico o null si no es válido
 */
const parseMontoValido = (monto) => {
  if (monto === undefined || monto === null || monto === '') {
    return null;
  }
  const parsed = parseFloat(monto);
  return (!isNaN(parsed) && parsed >= 0) ? parsed : null;
};

/**
 * Elimina uno o más prefijos estructurales ([BLOQUEO], [GRUPAL], [EVALUACION]) al inicio de un texto.
 * @param {string|null|undefined} texto
 * @returns {string}
 */
const limpiarPrefijosEstructurales = (texto) => {
  if (texto === null || texto === undefined) return '';
  let resultado = String(texto).trim();
  while (REGEX_PREFIJO_CON_ESPACIOS.test(resultado)) {
    resultado = resultado.replace(REGEX_PREFIJO_CON_ESPACIOS, '').trim();
  }
  return resultado;
};

/**
 * Extrae la etiqueta estructural canónica ('[BLOQUEO]', '[GRUPAL]', '[EVALUACION]' o null)
 * a partir de banderas explícitas de tipo o del prefijo del texto.
 * @param {string|null|undefined} texto
 * @param {{ esBloqueo?: boolean, esGrupal?: boolean, esEvaluacion?: boolean }} [flags]
 * @returns {'[BLOQUEO]'|'[GRUPAL]'|'[EVALUACION]'|null}
 */
const extraerEtiquetaEstructural = (texto, flags = {}) => {
  const { esBloqueo = false, esGrupal = false, esEvaluacion = false } = flags || {};
  if (esBloqueo) return '[BLOQUEO]';
  if (esGrupal) return '[GRUPAL]';
  if (esEvaluacion) return '[EVALUACION]';

  if (typeof texto === 'string') {
    const match = texto.trim().match(REGEX_PREFIJO_UNICO);
    if (match) {
      return `[${match[1].toUpperCase()}]`;
    }
  }
  return null;
};

/**
 * Separa la etiqueta estructural de Cita.categoria ('[BLOQUEO]', '[GRUPAL]', '[EVALUACION]' o null)
 * del texto libre de observaciones (`notasLimpias`, sin prefijos estructurales).
 * @param {string|null|undefined} texto
 * @param {{ esBloqueo?: boolean, esGrupal?: boolean, esEvaluacion?: boolean }} [flags]
 * @returns {{ categoriaEstructural: '[BLOQUEO]'|'[GRUPAL]'|'[EVALUACION]'|null, notasLimpias: string|null }}
 */
const separarCategoriaYNotas = (texto, flags = {}) => {
  const categoriaEstructural = extraerEtiquetaEstructural(texto, flags);
  const limpio = limpiarPrefijosEstructurales(texto);
  return {
    categoriaEstructural,
    notasLimpias: limpio || null
  };
};

/**
 * Normaliza nombres, etiqueta estructural de categoría y notas limpias preservando el tipo de cita.
 * Mantiene `categoriaFinal` por retrocompatibilidad con callers o pruebas existentes.
 * @param {Object} params
 * @returns {{ nombreFinal: string, categoriaFinal: string|null|undefined, categoriaEstructural: string|null, notasLimpias: string|null }}
 */
const normalizarNombresYCategorias = ({
  nombre,
  notas,
  categoria,
  eraBloqueo = false,
  eraGrupal = false,
  eraEvaluacion = false,
  categoriaExistente,
  notasExistentes
}) => {
  let nombreFinal = nombre;

  if (nombreFinal) {
    const nomLimpio = limpiarPrefijosEstructurales(nombreFinal);
    if (eraBloqueo) {
      nombreFinal = `[BLOQUEO] ${nomLimpio}`.trim();
    } else if (eraGrupal) {
      nombreFinal = `[GRUPAL] ${nomLimpio}`.trim();
    } else {
      nombreFinal = nomLimpio;
    }
  }

  const categoriaEstructural = extraerEtiquetaEstructural(null, {
    esBloqueo: eraBloqueo,
    esGrupal: eraGrupal,
    esEvaluacion: eraEvaluacion
  });

  let valorFuente;
  if (notas !== undefined && notas !== null) {
    valorFuente = notas;
  } else if (notas === null && (categoria === undefined || categoria === null || categoria === '')) {
    valorFuente = null;
  } else if (categoria !== undefined) {
    valorFuente = categoria;
  } else {
    valorFuente = (notasExistentes !== undefined && notasExistentes !== null)
      ? notasExistentes
      : categoriaExistente;
  }

  const limpio = limpiarPrefijosEstructurales(valorFuente);
  const notasLimpias = limpio || null;

  let categoriaFinal;
  if (categoriaEstructural) {
    categoriaFinal = notasLimpias ? `${categoriaEstructural} ${notasLimpias}` : categoriaEstructural;
  } else if (notasLimpias !== null) {
    categoriaFinal = notasLimpias;
  } else if (valorFuente === '' || valorFuente === null) {
    categoriaFinal = valorFuente;
  }

  return {
    nombreFinal,
    categoriaFinal,
    categoriaEstructural,
    notasLimpias
  };
};

/**
 * Valida la unicidad del correo electrónico al editar un paciente para prevenir error P2002
 * @param {Object} prisma - Cliente Prisma
 * @param {Object} params
 * @returns {Promise<{ emailFinal?: string, error?: string }>}
 */
const validarEmailUnicoPaciente = async (prisma, { eraBloqueo, eraGrupal, email, emailLimpio, pacienteActual }) => {
  let emailFinal = pacienteActual ? pacienteActual.email : undefined;

  if (!eraBloqueo && !eraGrupal && email !== undefined) {
    if (emailLimpio) {
      const emailHash = generarBlindIndex(emailLimpio);
      if (!pacienteActual || emailHash !== pacienteActual.emailHash) {
        const pacienteExistente = await prisma.paciente.findFirst({
          where: {
            OR: [
              { emailHash },
              { email: { equals: emailLimpio, mode: 'insensitive' } }
            ],
            ...(pacienteActual && { id: { not: pacienteActual.id } })
          }
        });

        if (pacienteExistente) {
          const pacienteDesc = descifrarPaciente(pacienteExistente);
          return {
            error: `El correo "${emailLimpio}" ya está registrado con el paciente "${pacienteDesc.nombre}". Por favor usa otro o déjalo vacío.`
          };
        }
      }
      emailFinal = emailLimpio;
    } else if (email === '') {
      // Si el usuario vacía el correo (opcional), conservar el placeholder sin-email- o generar uno único
      emailFinal = (pacienteActual && pacienteActual.email && pacienteActual.email.startsWith('sin-email-'))
        ? pacienteActual.email
        : `sin-email-${Date.now()}-${Math.random().toString(36).substring(2, 9)}@local.com`;
    }
  }

  return { emailFinal };
};

/**
 * Busca un paciente existente o crea uno nuevo al agendar una cita
 * @param {Object} prisma - Cliente Prisma
 * @param {Object} params
 * @returns {Promise<Object>} Paciente encontrado o creado (descifrado en memoria)
 */
const buscarOCrearPacienteParaCita = async (prisma, {
  nombreLimpio,
  emailLimpio,
  telefonoLimpio,
  enlaceZoomLimpio,
  montoValido,
  esBloqueo,
  esGrupal
}) => {
  let paciente;

  // 1. Buscar por emailHash (Blind index exacto O(1))
  if (emailLimpio) {
    const emailHash = generarBlindIndex(emailLimpio);
    paciente = await prisma.paciente.findFirst({
      where: { emailHash }
    });
  }

  // 2. Si no se encontró por email, buscar por teléfono o nombre en memoria descifrada
  if (!paciente && (telefonoLimpio || nombreLimpio)) {
    const todos = await prisma.paciente.findMany();
    const descifrados = todos.map(p => descifrarPaciente(p));

    if (telefonoLimpio) {
      paciente = descifrados.find(p => 
        (p.telefono || '').trim() === telefonoLimpio &&
        (p.nombre || '').trim().toLowerCase() === nombreLimpio.toLowerCase()
      );
    }

    if (!paciente && !esBloqueo && !esGrupal) {
      paciente = descifrados.find(p => {
        const nom = (p.nombre || '').trim().toLowerCase();
        return nom === nombreLimpio.toLowerCase() &&
               !p.nombre.startsWith('[BLOQUEO]') &&
               !p.nombre.startsWith('[GRUPAL]');
      });
    }
  }

  if (!paciente) {
    const emailSeguro = emailLimpio || `sin-email-${Date.now()}-${Math.random().toString(36).substring(2, 9)}@local.com`;
    const datosCifrados = cifrarPaciente({
      nombre: nombreLimpio,
      telefono: telefonoLimpio || '',
      email: emailSeguro,
      enlaceZoom: enlaceZoomLimpio || null,
      tarifaDefecto: (!esBloqueo && !esGrupal && montoValido !== null) ? montoValido : 500
    });

    const creado = await prisma.paciente.create({
      data: datosCifrados
    });
    return descifrarPaciente(creado);
  } else {
    // Descifrar primero para evitar comparar texto plano contra campos aún cifrados (vía emailHash)
    const pacientePlano = descifrarPaciente(paciente);

    // Actualizar datos de contacto, Zoom y tarifa habitual si cambiaron
    const updatePlano = {};
    if (telefonoLimpio && pacientePlano.telefono !== telefonoLimpio) updatePlano.telefono = telefonoLimpio;
    if (emailLimpio && (!pacientePlano.email || pacientePlano.email.startsWith('sin-email-'))) updatePlano.email = emailLimpio;
    if (enlaceZoomLimpio) updatePlano.enlaceZoom = enlaceZoomLimpio;
    if (!esBloqueo && !esGrupal && montoValido !== null) updatePlano.tarifaDefecto = montoValido;

    if (Object.keys(updatePlano).length > 0) {
      const updateCifrado = cifrarPaciente(updatePlano);
      const actualizado = await prisma.paciente.update({
        where: { id: pacientePlano.id },
        data: updateCifrado
      });
      return descifrarPaciente(actualizado);
    }
    return pacientePlano;
  }
};

/**
 * Combina en memoria notas descifradas y categoría de una cita para inspección de series legadas.
 * @param {Object} cita
 * @returns {string}
 */
const obtenerTextoNotasParaSerie = (cita) => {
  if (!cita) return '';
  let textoNotas = '';
  if (cita.notas) {
    textoNotas = esCifrado(cita.notas) ? (descifrar(cita.notas) || '') : String(cita.notas);
  }
  const textoCat = cita.categoria ? String(cita.categoria) : '';
  return `${textoNotas} ${textoCat}`.trim();
};

/**
 * Obtiene las citas futuras pertenecientes a la misma serie recurrente
 * @param {Object} citaActual - Cita base
 * @param {Object} dbClient - Cliente de base de datos (Prisma o transacción)
 * @returns {Promise<Array>} Lista de citas futuras
 */
const obtenerCitasFuturasDeSerie = async (citaActual, dbClient) => {
  if (!citaActual) return [];

  // 1. Si la cita tiene serieId explícito
  if (citaActual.serieId) {
    return await dbClient.cita.findMany({
      where: {
        serieId: citaActual.serieId,
        id: { not: citaActual.id },
        fechaHora: { gte: citaActual.fechaHora },
        estado_cita: { not: 'CANCELADA' }
      },
      orderBy: { fechaHora: 'asc' },
      include: { paciente: true }
    });
  }

  // 2. Fallback para citas creadas antes de la existencia de serieId:
  // Detectar si notas (cifradas o en claro) o categoría tienen formato "(Sesión X/N)"
  const matchSesion = obtenerTextoNotasParaSerie(citaActual).match(/\(Sesión\s+(\d+)\/(\d+)\)/i);
  if (matchSesion && citaActual.pacienteId) {
    const totalSerie = parseInt(matchSesion[2], 10);
    const sesionActual = parseInt(matchSesion[1], 10);

    if (totalSerie > 1 && sesionActual < totalSerie) {
      // Buscar citas del mismo paciente con fechaHora posterior no canceladas
      const candidatas = await dbClient.cita.findMany({
        where: {
          pacienteId: citaActual.pacienteId,
          id: { not: citaActual.id },
          fechaHora: { gte: citaActual.fechaHora },
          estado_cita: { not: 'CANCELADA' }
        },
        orderBy: { fechaHora: 'asc' },
        include: { paciente: true }
      });

      // Filtrar las que compartan el total de la serie ej "(Sesión Y/totalSerie)"
      return candidatas.filter((c) => {
        const matchCand = obtenerTextoNotasParaSerie(c).match(/\(Sesión\s+\d+\/(\d+)\)/i);
        return matchCand ? parseInt(matchCand[1], 10) === totalSerie : false;
      });
    }
  }

  return [];
};

module.exports = {
  ETIQUETAS_ESTRUCTURALES,
  limpiarPrefijosEstructurales,
  extraerEtiquetaEstructural,
  separarCategoriaYNotas,
  parseMontoValido,
  normalizarNombresYCategorias,
  validarEmailUnicoPaciente,
  buscarOCrearPacienteParaCita,
  obtenerCitasFuturasDeSerie
};
