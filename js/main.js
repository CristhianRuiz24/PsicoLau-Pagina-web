document.addEventListener('DOMContentLoaded', () => {
  // Menú móvil
  const menuToggle = document.querySelector('.menu-toggle');
  const navLinks = document.querySelector('.nav-links');

  if (menuToggle && navLinks) {
    menuToggle.addEventListener('click', () => {
      navLinks.classList.toggle('active');
    });
  }

  // Manejo del formulario de contacto / citas (conexión directa asistida por WhatsApp)
  const contactForm = document.getElementById('contact-form');
  if (contactForm) {
    const showAlertMessage = (msgEl, text) => {
      if (!msgEl) return;
      msgEl.textContent = text;
      msgEl.style.backgroundColor = '#f8d7da';
      msgEl.style.color = '#721c24';
      msgEl.style.border = '1px solid #f5c6cb';
      msgEl.style.display = 'block';
    };

    contactForm.addEventListener('submit', (e) => {
      e.preventDefault();

      const msgEl = document.getElementById('formMessage');
      const privacyCheck = document.getElementById('privacyCheck');
      const nameInput = document.getElementById('name');
      const reasonSelect = document.getElementById('reason');
      const mensajeInput = document.getElementById('mensaje');

      const nombre = nameInput ? nameInput.value.trim() : '';
      const reasonText = reasonSelect && reasonSelect.selectedIndex > 0
        ? reasonSelect.options[reasonSelect.selectedIndex].text
        : '';
      const mensaje = mensajeInput ? mensajeInput.value.trim() : '';

      if (!privacyCheck || !privacyCheck.checked) {
        showAlertMessage(msgEl, 'Debes aceptar el Aviso de Privacidad para continuar.');
        return;
      }

      if (!nombre || !mensaje) {
        showAlertMessage(msgEl, 'Por favor completa tu nombre y el mensaje de consulta.');
        return;
      }

      const waAnchor = document.querySelector('a[href*="wa.me/"]');
      const phoneMatch = waAnchor ? (waAnchor.getAttribute('href') || '').match(/wa\.me\/([+0-9]+)/) : null;
      const whatsappPhone = phoneMatch ? phoneMatch[1].replace(/\+/g, '') : '5216633641973';

      let waText = `¡Hola! Mi nombre es *${nombre}*.\n`;
      waText += 'Te contacto desde tu sitio web para solicitar informes sobre una consulta.\n\n';
      if (reasonText) {
        waText += `*Motivo de consulta:* ${reasonText}\n`;
      }
      waText += `*Mensaje:* ${mensaje}`;

      const waUrl = `https://wa.me/${whatsappPhone}?text=${encodeURIComponent(waText)}`;

      if (msgEl) {
        msgEl.textContent = '';

        const strongEl = document.createElement('strong');
        strongEl.textContent = `¡Muchas gracias, ${nombre}!`;
        msgEl.appendChild(strongEl);
        msgEl.appendChild(document.createElement('br'));
        msgEl.appendChild(document.createTextNode('Te estamos conectando directamente por WhatsApp para atender tu consulta.'));

        const fallbackSpan = document.createElement('span');
        fallbackSpan.style.fontSize = '0.9rem';
        fallbackSpan.style.display = 'block';
        fallbackSpan.style.marginTop = '0.6rem';
        fallbackSpan.appendChild(document.createTextNode('Si no se abrió automáticamente, '));

        const fallbackLink = document.createElement('a');
        fallbackLink.href = waUrl;
        fallbackLink.target = '_blank';
        fallbackLink.rel = 'noopener noreferrer';
        fallbackLink.style.color = '#155724';
        fallbackLink.style.fontWeight = '700';
        fallbackLink.style.textDecoration = 'underline';
        fallbackLink.textContent = 'haz clic aquí para abrir WhatsApp';
        fallbackSpan.appendChild(fallbackLink);
        fallbackSpan.appendChild(document.createTextNode('.'));

        msgEl.appendChild(fallbackSpan);

        msgEl.style.backgroundColor = '#d4edda';
        msgEl.style.color = '#155724';
        msgEl.style.border = '1px solid #c3e6cb';
        msgEl.style.display = 'block';
      }

      window.open(waUrl, '_blank', 'noopener,noreferrer');
      setTimeout(() => contactForm.reset(), 1200);
    });
  }

  // Marcar enlace activo según la URL (soporta rutas canónicas limpias y extensiones .html)
  let currentPath = window.location.pathname.split('/').pop().replace(/\.html$/, '');
  if (!currentPath || currentPath === 'index') currentPath = '';
  const menuItems = document.querySelectorAll('.nav-links a');
  menuItems.forEach(link => {
    let linkHref = (link.getAttribute('href') || '').replace(/\.html$/, '').replace(/^\//, '');
    if (linkHref === 'index') linkHref = '';
    if (linkHref === currentPath) {
      link.classList.add('active');
    }
  });
  // Lógica del acordeón para Preguntas Frecuentes con Accesibilidad ARIA
  const faqItems = document.querySelectorAll('.faq-item');
  if (faqItems.length > 0) {
    faqItems.forEach((item, index) => {
      const questionBtn = item.querySelector('.faq-question');
      const answer = item.querySelector('.faq-answer');
      const answerId = `faq-answer-${index + 1}`;
      
      if (answer && !answer.id) {
        answer.id = answerId;
      }
      
      if (questionBtn) {
        questionBtn.setAttribute('aria-expanded', 'false');
        questionBtn.setAttribute('aria-controls', answerId);

        questionBtn.addEventListener('click', () => {
          const isActive = item.classList.toggle('active');
          questionBtn.setAttribute('aria-expanded', isActive ? 'true' : 'false');
          
          if (isActive) {
            answer.style.maxHeight = answer.scrollHeight + "px";
          } else {
            answer.style.maxHeight = null;
          }
        });
      }
    });
  }

  // Fachadas de video ligeras (Click-to-Play con youtube-nocookie)
  const videoFacades = document.querySelectorAll('.video-facade');
  videoFacades.forEach(facade => {
    const playVideo = () => {
      const videoId = facade.getAttribute('data-video-id');
      const title = facade.getAttribute('data-video-title') || 'Video de testimonio';
      if (!videoId) return;

      const iframe = document.createElement('iframe');
      iframe.src = `https://www.youtube-nocookie.com/embed/${videoId}?autoplay=1&rel=0`;
      iframe.title = title;
      iframe.allow = 'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture';
      iframe.allowFullscreen = true;

      facade.innerHTML = '';
      facade.appendChild(iframe);
      facade.style.cursor = 'default';
      facade.classList.add('video-playing');
    };

    facade.addEventListener('click', playVideo);
    facade.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        playVideo();
      }
    });
  });

  // Respaldo de imagen de perfil (fallback seguro sin inline onerror)
  const profileImg = document.querySelector('.profile-img');
  if (profileImg) {
    profileImg.addEventListener('error', () => {
      profileImg.src = 'assets/logo-nav.webp';
      profileImg.style.boxShadow = 'none';
    });
  }
});



