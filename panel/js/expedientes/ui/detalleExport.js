// panel/js/expedientes/ui/detalleExport.js
// Submódulo hoja de exportación (HTML imprimible y .txt) para el detalle de sesión clínica

import { escapeHtmlText } from '../render/notasList.js?v=1.06';

const CAMPOS_NOTA_IMPRIMIBLE = [
  { key: 'estadoActual', label: '1. Estado Actual / Motivo de Consulta:', color: '#ec4899' },
  { key: 'insightPaciente', label: '2. Insight del Paciente:', color: '#b45309' },
  { key: 'eventoPrincipal', label: '3. Evento Principal / Relevante:', color: '#c2410c' },
  { key: 'intervenciones', label: '4. Intervenciones Clínicas Realizadas:', color: '#0284c7' },
  { key: 'formulacionClinica', label: '5. Formulación Clínica en Evolución:', color: '#7c3aed' },
  { key: 'tareasAsignadas', label: '6. Tareas y Acuerdos Asignados:', color: '#15803d' },
  { key: 'pendientesProximaSesion', label: '7. Pendientes para Próxima Sesión:', color: '#9a3412' }
];

const CAMPOS_NOTA_TXT = [
  { key: 'resumenBreve', encabezado: 'RESUMEN CLÍNICO:' },
  { key: 'estadoActual', encabezado: '1. ESTADO ACTUAL / MOTIVO DE CONSULTA:' },
  { key: 'insightPaciente', encabezado: '2. INSIGHT DEL PACIENTE:' },
  { key: 'eventoPrincipal', encabezado: '3. EVENTO PRINCIPAL / RELEVANTE:' },
  { key: 'intervenciones', encabezado: '4. INTERVENCIONES CLÍNICAS REALIZADAS:' },
  { key: 'formulacionClinica', encabezado: '5. FORMULACIÓN CLÍNICA EN EVOLUCIÓN:' },
  { key: 'tareasAsignadas', encabezado: '6. TAREAS Y ACUERDOS ASIGNADOS:' },
  { key: 'pendientesProximaSesion', encabezado: '7. PENDIENTES PRÓXIMA SESIÓN:' }
];

export function generarHtmlNotaIndividualImprimible(p, nota, sesionNumero, fechaHoy) {
  const d = new Date(nota.fechaSesion);
  const fechaTxt = d.toLocaleDateString('es-MX', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' });
  const fechaCap = fechaTxt.charAt(0).toUpperCase() + fechaTxt.slice(1);

  const camposHtml = CAMPOS_NOTA_IMPRIMIBLE
    .filter((campo) => Boolean(nota[campo.key]))
    .map((campo) => `
      <div class="campo-doc">
        <strong style="color: ${campo.color};">${campo.label}</strong>
        <p>${escapeHtmlText(nota[campo.key])}</p>
      </div>
    `)
    .join('');

  return `
    <!DOCTYPE html>
    <html lang="es">
    <head>
      <meta charset="UTF-8">
      <title>Nota de Sesión #${sesionNumero} — ${escapeHtmlText(p.nombre)} — PsicoLau</title>
      <link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700;800&display=swap" rel="stylesheet">
      <style>
        @page {
          size: letter portrait;
          margin: 8mm 12mm;
        }
        * {
          box-sizing: border-box;
        }
        html, body {
          font-family: 'Inter', system-ui, -apple-system, sans-serif;
          color: #1e293b;
          background: #ffffff;
          line-height: 1.35;
          font-size: 9pt;
          margin: 0;
          padding: 0;
        }
        .header-membrete {
          border-bottom: 2px solid #EC5E86;
          padding-bottom: 6px;
          margin-bottom: 8px;
          display: flex;
          justify-content: space-between;
          align-items: flex-end;
        }
        .brand-title {
          color: #EC5E86;
          font-size: 16pt;
          font-weight: 800;
          margin: 0;
          letter-spacing: -0.5px;
          line-height: 1.1;
        }
        .brand-sub {
          color: #3EB8CC;
          font-size: 9.5pt;
          font-weight: 600;
          margin: 1px 0 0 0;
        }
        .brand-prof {
          color: #64748b;
          font-size: 8.5pt;
          margin: 1px 0 0 0;
        }
        .paciente-box {
          background: #f8fafc;
          border: 1px solid #e2e8f0;
          border-radius: 6px;
          padding: 6px 10px;
          margin-bottom: 8px;
        }
        .paciente-grid {
          display: grid;
          grid-template-columns: 1.4fr 1.3fr 0.9fr;
          gap: 6px;
          font-size: 9pt;
        }
        .paciente-grid strong {
          color: #334155;
        }
        .sesion-num-badge {
          background: #EC5E86;
          color: #ffffff;
          font-size: 8pt;
          font-weight: 700;
          padding: 2px 8px;
          border-radius: 4px;
          display: inline-block;
        }
        .resumen-box {
          background: #f0fdf4;
          border-left: 3px solid #22c55e;
          padding: 6px 10px;
          font-size: 9pt;
          color: #166534;
          margin-bottom: 8px;
          border-radius: 0 4px 4px 0;
        }
        .campo-doc {
          border: 1px solid #e2e8f0;
          border-radius: 6px;
          padding: 5px 8px;
          margin-bottom: 6px;
          page-break-inside: avoid;
        }
        .campo-doc strong {
          color: #0f172a;
          display: block;
          margin-bottom: 2px;
          font-size: 8.5pt;
          text-transform: uppercase;
          letter-spacing: 0.3px;
        }
        .campo-doc p {
          margin: 0;
          color: #334155;
          white-space: pre-line;
          font-size: 8.8pt;
        }
        .firma-area {
          margin-top: 14px;
          display: flex;
          justify-content: flex-end;
          page-break-inside: avoid;
        }
        .firma-box {
          border-top: 1px solid #94a3b8;
          width: 240px;
          text-align: center;
          padding-top: 4px;
          font-size: 8.5pt;
          color: #334155;
        }
        .footer-confidencial {
          margin-top: 8px;
          border-top: 1px solid #cbd5e1;
          padding-top: 4px;
          font-size: 7.5pt;
          color: #94a3b8;
          text-align: center;
          page-break-inside: avoid;
        }
      </style>
    </head>
    <body>
      <div class="header-membrete">
        <div>
          <h1 class="brand-title">PSICOLAU</h1>
          <p class="brand-sub">Psicología Clínica y Resiliencia</p>
          <p class="brand-prof">Ana Laura Gómez Díaz · Psicoterapia y Neuropsicología</p>
        </div>
        <div style="text-align: right; font-size: 8.5pt; color: #64748b;">
          <div><strong>NOTA CLÍNICA INDIVIDUAL</strong></div>
          <div>Fecha de emisión: ${fechaHoy}</div>
          <div>Dominio: psicolau.com</div>
        </div>
      </div>

      <div class="paciente-box">
        <div class="paciente-grid">
          <div><strong>Paciente:</strong> ${escapeHtmlText(p.nombre)}</div>
          <div><strong>Fecha de Sesión:</strong> ${fechaCap}</div>
          <div><strong>Sesión:</strong> <span class="sesion-num-badge">Sesión #${sesionNumero}</span></div>
        </div>
      </div>

      ${nota.resumenBreve ? `
        <div class="resumen-box">
          <strong style="display: block; margin-bottom: 1px;">Resumen Clínico:</strong>
          ${escapeHtmlText(nota.resumenBreve)}
        </div>
      ` : ''}

      ${camposHtml}

      <div class="firma-area">
        <div class="firma-box">
          <strong>Psic. Ana Laura Gómez Díaz</strong><br>
          Psicóloga Clínica y Neuropsicóloga
        </div>
      </div>

      <div class="footer-confidencial">
        Documento médico confidencial emitido bajo secreto profesional deontológico.
        <br>© PsicoLau — psicolau.com
      </div>
    </body>
    </html>
  `;
}

export function construirContenidoNotaTxt(p, nota, sesionNumero, fechaHoy) {
  const d = new Date(nota.fechaSesion);
  const fechaTxt = d.toLocaleDateString('es-MX', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' });
  const fechaEmision = fechaHoy || new Date().toLocaleDateString('es-MX', { year: 'numeric', month: 'long', day: 'numeric' });

  let txt = `=======================================================\n`;
  txt += `PSICOLAU — NOTA CLÍNICA DE SESIÓN #${sesionNumero}\n`;
  txt += `Psicología Clínica y Neuropsicología · Ana Laura Gómez Díaz\n`;
  txt += `Dominio: psicolau.com | Fecha de emisión: ${fechaEmision}\n`;
  txt += `=======================================================\n\n`;
  txt += `DATOS DEL PACIENTE:\n`;
  txt += `• Paciente: ${p.nombre}\n`;
  txt += `• Teléfono: ${p.telefono || 'No registrado'}\n`;
  txt += `• Fecha de Sesión: ${fechaTxt.toUpperCase()}\n`;
  txt += `• Número de Sesión: Sesión #${sesionNumero}\n\n`;
  txt += `=======================================================\n`;
  txt += `CONTENIDO DE LA SESIÓN:\n`;
  txt += `=======================================================\n\n`;

  for (const campo of CAMPOS_NOTA_TXT) {
    if (nota[campo.key]) {
      txt += `${campo.encabezado}\n${nota[campo.key]}\n\n`;
    }
  }

  txt += `=======================================================\n`;
  txt += `Documento médico confidencial emitido bajo secreto profesional.\n`;

  return txt;
}

export function construirNombreArchivoNotaTxt(p, nota, sesionNumero) {
  const d = new Date(nota.fechaSesion);
  const nombreSanitizado = (p?.nombre || 'paciente').replace(/\s+/g, '_').toLowerCase();
  const fechaIso = d.toISOString().split('T')[0];
  return `Nota_Sesion_${sesionNumero}_${nombreSanitizado}_${fechaIso}.txt`;
}
