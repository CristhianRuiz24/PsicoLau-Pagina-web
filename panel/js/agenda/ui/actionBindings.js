// panel/js/agenda/ui/actionBindings.js
// Spec 030 (RF-1): Orquestador idempotente de delegación universal de eventos en /panel

import { manejarAccionAgenda } from './bindings/agendaBindings.js?v=1.05';
import { manejarAccionExpedientesYPagos } from './bindings/expedientesPagosBindings.js?v=1.05';
import {
  manejarBackdrop,
  manejarEventoInput,
  manejarEventoChange,
  manejarEventoSubmit
} from './bindings/formsInputsBindings.js?v=1.05';

const initializedDocs = new WeakSet();

export function handleDocumentClick(event) {
  const backdropAction = event?.target?.dataset?.backdropAction;
  if (backdropAction) {
    manejarBackdrop(backdropAction, event);
    return;
  }

  const target = event?.target;
  const actionEl = typeof target?.closest === 'function'
    ? target.closest('[data-action]')
    : (target?.dataset?.action ? target : null);
  if (!actionEl) return;

  const action = actionEl.dataset?.action;
  if (!action) return;

  if (action === 'stop-propagation') {
    event.stopPropagation?.();
    return;
  }

  if (actionEl.dataset?.stopPropagation === 'true') {
    event.stopPropagation?.();
  }

  if (manejarAccionAgenda(action, actionEl.dataset, event, actionEl)) return;
  manejarAccionExpedientesYPagos(action, actionEl.dataset, event, actionEl);
}

export function initActionBindings(doc = document) {
  if (!doc || typeof doc.addEventListener !== 'function' || initializedDocs.has(doc)) {
    return;
  }
  initializedDocs.add(doc);

  doc.addEventListener('click', (event) => handleDocumentClick(event));
  doc.addEventListener('change', (event) => manejarEventoChange(event));
  doc.addEventListener('input', (event) => manejarEventoInput(event));
  doc.addEventListener('submit', (event) => manejarEventoSubmit(event));
}
