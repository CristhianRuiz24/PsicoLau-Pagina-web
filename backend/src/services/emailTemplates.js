/**
 * emailTemplates.js — Generadores de plantillas HTML transaccionales y políticas de sesión para PsicoLau.
 * Extraído de emailService.js (Spec 031 / RF-5).
 */

const { escapeHtml } = require('../utils/sanitizer');

/**
 * Renderiza el layout base para correos electrónicos transaccionales de PsicoLau.
 * Implementa tablas HTML con estilos inline compatibles con Outlook, Gmail, Apple Mail y Yahoo.
 */
const construirPlantillaBase = ({ titulo, subtitulo, badge, contenidoHtml, botonAccion, textoFooter }) => {
  const badgeHtml = badge ? `
    <div style="margin-bottom: 16px;">
      <span style="display: inline-block; background-color: #FEF2F5; color: #EC5E86; font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.8px; padding: 5px 14px; border-radius: 20px; border: 1px solid #FCE4EC;">
        ${badge}
      </span>
    </div>` : '';

  const botonHtml = botonAccion ? `
    <table role="presentation" cellspacing="0" cellpadding="0" border="0" style="margin-top: 26px; margin-bottom: 8px;">
      <tr>
        <td align="center" style="border-radius: 8px; background-color: ${botonAccion.color || '#1E94A8'};">
          <a href="${botonAccion.url}" target="_blank" rel="noopener noreferrer" style="display: inline-block; padding: 13px 26px; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; font-size: 14px; font-weight: 600; color: #FFFFFF; text-decoration: none; border-radius: 8px; letter-spacing: 0.3px;">
            ${botonAccion.texto}
          </a>
        </td>
      </tr>
    </table>` : '';

  const footerCustom = textoFooter ? `
    <p style="margin: 0 0 10px; font-size: 12px; color: #718096; line-height: 1.5;">
      ${textoFooter}
    </p>` : '';

  return `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${escapeHtml(titulo)}</title>
</head>
<body style="margin: 0; padding: 24px 12px; background-color: #F8F9FA; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; -webkit-font-smoothing: antialiased; color: #2D3748; line-height: 1.6;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" style="max-width: 600px; background-color: #FFFFFF; border-radius: 12px; overflow: hidden; box-shadow: 0 4px 16px rgba(0,0,0,0.06); border: 1px solid #EAEAEA;" cellspacing="0" cellpadding="0" border="0">
          <!-- CABECERA INSTITUCIONAL PSICOLAU -->
          <tr>
            <td style="background: linear-gradient(135deg, #EC5E86 0%, #D84872 100%); padding: 26px 24px; text-align: center;">
              <h1 style="margin: 0; color: #FFFFFF; font-size: 22px; font-weight: 800; letter-spacing: 1px; text-transform: uppercase;">PSICOLAU</h1>
              <p style="margin: 5px 0 0; color: #FFE4EC; font-size: 12px; font-weight: 500; text-transform: uppercase; letter-spacing: 1.5px;">Psicología y Resiliencia</p>
            </td>
          </tr>
          <!-- CONTENIDO PRINCIPAL -->
          <tr>
            <td style="padding: 30px 28px 26px;">
              ${badgeHtml}
              <h2 style="margin: 0 0 8px; color: #1A202C; font-size: 19px; font-weight: 700; line-height: 1.3;">${titulo}</h2>
              ${subtitulo ? `<p style="margin: 0 0 20px; color: #718096; font-size: 14px;">${subtitulo}</p>` : '<div style="height: 12px;"></div>'}
              ${contenidoHtml}
              ${botonHtml}
            </td>
          </tr>
          <!-- PIE DE PÁGINA Y CONFIDENCIALIDAD -->
          <tr>
            <td style="background-color: #FDFBF9; padding: 22px 24px; text-align: center; border-top: 1px solid #F0ECE7; font-size: 11px; color: #A0AEC0; line-height: 1.6;">
              ${footerCustom}
              <p style="margin: 0 0 4px; font-weight: 600; color: #718096;">Lic. Laura Gómez Díaz · Psicóloga Clínica</p>
              <p style="margin: 0;">
                <a href="https://psicolau.com" target="_blank" rel="noopener noreferrer" style="color: #1E94A8; text-decoration: none; font-weight: 500;">psicolau.com</a> · Atención Psicológica en Línea
              </p>
              <p style="margin: 8px 0 0; font-size: 10px; color: #CBD5E0;">
                Este correo electrónico contiene información confidencial bajo secreto profesional.
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
};

/**
 * Construye el bloque HTML con tolerancia de puntualidad y política de cancelación/reagenda.
 */
const construirBloquePoliticasEmail = (config) => {
  const cfg = config || {};
  const minutos = Number(cfg.tiempoPuntualidadMinutos);
  const mostrarPuntualidad = cfg.incluirPuntualidadEmail === true && Number.isFinite(minutos) && minutos > 0;

  const politicaLimpia = typeof cfg.politicaCancelacion === 'string' ? cfg.politicaCancelacion.trim() : '';
  const mostrarPolitica = cfg.incluirPoliticaEmail === true && politicaLimpia.length > 0;

  if (!mostrarPuntualidad && !mostrarPolitica) return '';

  const bloques = [];
  if (mostrarPuntualidad) {
    const minutosSeguros = escapeHtml(String(Math.trunc(minutos)));
    bloques.push(`
      <p style="margin: 0${mostrarPolitica ? ' 0 10px' : ''}; font-size: 13px; color: #2D3748; line-height: 1.55;">
        <strong style="color: #1E94A8;">Tolerancia de puntualidad:</strong> Te agradecemos conectarte puntualmente; contamos con una tolerancia máxima de ${minutosSeguros} minutos.
      </p>`);
  }

  if (mostrarPolitica) {
    const politicaSegura = escapeHtml(politicaLimpia);
    bloques.push(`
      <p style="margin: 0; font-size: 13px; color: #4A5568; line-height: 1.55; white-space: pre-line;">
        <strong style="color: #EC5E86;">Política de cancelación y reagenda:</strong> ${politicaSegura}
      </p>`);
  }

  return `
      <div style="background-color: #FDFBF9; border: 1px solid #E2E8F0; border-left: 4px solid #1E94A8; border-radius: 8px; padding: 14px 18px; margin: 18px 0 20px;">
        <p style="margin: 0 0 8px; font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.6px; color: #1E94A8;">
          Lineamientos de tu Sesión
        </p>
        ${bloques.join('')}
      </div>`;
};

const escaparDatosContacto = ({ nombre, email, telefono, categoria }, categoriaDefault) => ({
  sNombre: escapeHtml(nombre),
  sEmail: escapeHtml(email),
  sTelefono: escapeHtml(telefono),
  sCategoria: escapeHtml(categoria || categoriaDefault),
  telLimpio: telefono ? escapeHtml(telefono.replace(/\D/g, '')) : ''
});

/**
 * Renderiza la tabla HTML compartida con la ficha de datos del paciente o remitente.
 */
const construirFichaContactoHtml = ({
  labelNombre, sNombre, sEmail, sTelefono, telLimpio, labelCategoria, sCategoria, padding = '12px 0', tableStyle = ''
}) => {
  const filaTel = telLimpio
    ? `<a href="https://wa.me/${telLimpio}" target="_blank" rel="noopener noreferrer" style="color: #1E94A8; text-decoration: none;">${sTelefono} 💬</a>`
    : (sTelefono || 'No proporcionado');

  return `
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="border-collapse: collapse; font-size: 14px;${tableStyle}">
      <tr style="border-bottom: 1px solid #EDF2F7;">
        <td style="padding: ${padding}; color: #718096; width: 36%; font-weight: 500;">${labelNombre}</td>
        <td style="padding: ${padding}; color: #1A202C; font-weight: 700;">${sNombre}</td>
      </tr>
      <tr style="border-bottom: 1px solid #EDF2F7;">
        <td style="padding: ${padding}; color: #718096; font-weight: 500;">Correo Electrónico</td>
        <td style="padding: ${padding}; font-weight: 600;">
          <a href="mailto:${sEmail}" style="color: #1E94A8; text-decoration: none;">${sEmail}</a>
        </td>
      </tr>
      <tr style="border-bottom: 1px solid #EDF2F7;">
        <td style="padding: ${padding}; color: #718096; font-weight: 500;">Teléfono / WhatsApp</td>
        <td style="padding: ${padding}; font-weight: 600;">${filaTel}</td>
      </tr>
      <tr>
        <td style="padding: ${padding}; color: #718096; font-weight: 500;">${labelCategoria}</td>
        <td style="padding: ${padding}; color: #1A202C; font-weight: 600;">
          <span style="background-color: #FEF3C7; color: #92400E; font-size: 12px; font-weight: 600; padding: 3px 10px; border-radius: 6px;">${sCategoria}</span>
        </td>
      </tr>
    </table>`;
};

const construirEmailConfirmacionPaciente = (nombrePaciente, configRecordatorio) => {
  const sNombre = escapeHtml(nombrePaciente);
  const bloquePoliticasHtml = construirBloquePoliticasEmail(configRecordatorio);

  const contenidoHtml = `
      <p style="margin: 0 0 16px; font-size: 15px; color: #2D3748; line-height: 1.6;">
        Hola <strong>${sNombre}</strong>, hemos recibido con éxito tu solicitud de atención a través de nuestro sitio web.
      </p>
      <div style="background-color: #FDFBF9; border: 1px solid #FCE4EC; border-left: 4px solid #EC5E86; border-radius: 8px; padding: 14px 18px; margin: 20px 0;">
        <p style="margin: 0; font-size: 14px; font-weight: 500; color: #1A202C; line-height: 1.5;">
          La <strong>Lic. Laura Gómez Díaz</strong> revisará tu solicitud y se pondrá en contacto contigo a la brevedad vía WhatsApp o correo para acordar el horario de tu sesión y brindarte los detalles para tu atención en línea.
        </p>
      </div>
      ${bloquePoliticasHtml}
      <p style="margin: 0; font-size: 14px; color: #4A5568; line-height: 1.6;">
        Gracias por dar este paso y confiar en <strong>PsicoLau — Psicología y Resiliencia</strong>.
      </p>`;

  const html = construirPlantillaBase({
    titulo: '¡Solicitud Recibida!',
    subtitulo: 'Nos pondremos en contacto contigo muy pronto para coordinar tu cita.',
    badge: 'Confirmación',
    contenidoHtml,
    botonAccion: {
      texto: 'Escribir por WhatsApp',
      url: 'https://wa.me/525539268393?text=Hola%20Lic.%20Laura%2C%20acabo%20de%20dejar%20mis%20datos%20en%20el%20sitio%20web',
      color: '#25D366'
    },
    textoFooter: 'Si no solicitaste este contacto, puedes hacer caso omiso de este correo.'
  });

  return { subject: 'Solicitud Recibida - PsicoLau', html };
};

const construirEmailAvisoLaura = (citaDetalles) => {
  const { paciente, categoria } = citaDetalles;
  const contacto = escaparDatosContacto({ ...paciente, categoria }, 'Consulta Psicológica');
  const replyTo = paciente.email && !paciente.email.startsWith('sin-email-') ? paciente.email : undefined;

  const contenidoHtml = construirFichaContactoHtml({
    ...contacto,
    labelNombre: 'Paciente',
    labelCategoria: 'Servicio Solicitado',
    padding: '12px 0'
  });

  const botonAccion = contacto.telLimpio ? {
    texto: `Contactar por WhatsApp (${contacto.sTelefono}) →`,
    url: `https://wa.me/${contacto.telLimpio}?text=Hola%20${encodeURIComponent(contacto.sNombre)}%2C%20te%20saluda%20la%20Lic.%20Laura%20G%C3%B3mez%20de%20PsicoLau.%20Recib%C3%AD%20tu%20solicitud%20en%20el%20sitio%20web.`,
    color: '#25D366'
  } : {
    texto: `Responder a ${contacto.sNombre} por Correo →`,
    url: `mailto:${contacto.sEmail}?subject=Contacto%20PsicoLau%20-%20Hola%20${encodeURIComponent(contacto.sNombre)}`,
    color: '#1E94A8'
  };

  const html = construirPlantillaBase({
    titulo: 'Nueva Solicitud de Consulta',
    subtitulo: 'Un paciente ha dejado sus datos de contacto para ser atendido.',
    badge: 'Nuevo Paciente',
    contenidoHtml,
    botonAccion,
    textoFooter: 'Puedes hacer clic en el botón para contactar al paciente directamente o responder a este correo.'
  });

  return { subject: `Nueva solicitud de consulta - ${contacto.sNombre}`, html, replyTo };
};

const construirEmailMensajeContacto = (datos) => {
  const contacto = escaparDatosContacto(datos, 'Consulta General');
  const sMensaje = escapeHtml(datos.mensaje);

  const fichaHtml = construirFichaContactoHtml({
    ...contacto,
    labelNombre: 'Nombre',
    labelCategoria: 'Motivo de Consulta',
    padding: '10px 0',
    tableStyle: ' margin-bottom: 20px;'
  });

  const contenidoHtml = `
    ${fichaHtml}
    <p style="margin: 0 0 8px; font-size: 12px; font-weight: 700; color: #64748B; text-transform: uppercase; letter-spacing: 0.5px;">
      Mensaje recibido:
    </p>
    <div style="background-color: #F8FAFC; border-left: 4px solid #EC5E86; padding: 14px 18px; border-radius: 6px; font-size: 14px; line-height: 1.6; color: #1E293B; white-space: pre-wrap;">${sMensaje}</div>`;

  const html = construirPlantillaBase({
    titulo: 'Nuevo Mensaje de Contacto',
    subtitulo: 'Un visitante te ha escrito desde el formulario web.',
    badge: 'Contacto Web',
    contenidoHtml,
    botonAccion: {
      texto: `Responder a ${contacto.sNombre} →`,
      url: `mailto:${contacto.sEmail}?subject=Re:%20Tu%20consulta%20en%20PsicoLau`,
      color: '#1E94A8'
    },
    textoFooter: 'Puedes responder directamente haciendo clic en el botón o en "Responder" desde tu correo.'
  });

  return { subject: `Nuevo mensaje de contacto en web - ${contacto.sNombre}`, html, replyTo: datos.email };
};

module.exports = {
  escapeHtml,
  construirPlantillaBase,
  construirBloquePoliticasEmail,
  construirEmailConfirmacionPaciente,
  construirEmailAvisoLaura,
  construirEmailMensajeContacto
};
