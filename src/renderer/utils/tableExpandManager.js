
// src/renderer/utils/tableExpandManager.js

function setExpansionState(row, detailsRow, isExpanded) {
  const cell = detailsRow.querySelector('.expansion-cell');
  const content = detailsRow.querySelector('.expansion-content');

  if (!cell || !content) return;

  if (isExpanded) {
    // Preparar el estado inicial de apertura.
    detailsRow.classList.remove('is-closing');
    detailsRow.classList.remove('hidden');
    row.classList.add('expanded');

    cell.style.paddingTop = '0px';
    cell.style.paddingBottom = '0px';

    content.style.maxHeight = '0px';
    content.style.opacity = '0';
    content.style.transform = 'translateY(-6px)';

    void detailsRow.offsetHeight;

    requestAnimationFrame(() => {
      cell.style.removeProperty('padding-top');
      cell.style.removeProperty('padding-bottom');

      content.style.maxHeight = `${content.scrollHeight}px`;
      content.style.opacity = '1';
      content.style.transform = 'translateY(0)';

      const finishOpening = (event) => {
        if (
          event.target !== content ||
          event.propertyName !== 'max-height'
        ) return;

        content.removeEventListener('transitionend', finishOpening);
        content.style.maxHeight = 'none';
      };

      content.addEventListener('transitionend', finishOpening);
    });

  } else {
    // Capturar la altura actual antes de contraer.
    content.style.maxHeight = `${content.scrollHeight}px`;
    content.style.opacity = '1';
    content.style.transform = 'translateY(0)';

    void detailsRow.offsetHeight;

    detailsRow.classList.add('is-closing');
    row.classList.remove('expanded');

    const finishClosing = (event) => {
      if (
        event.target !== content ||
        event.propertyName !== 'max-height'
      ) return;

      content.removeEventListener('transitionend', finishClosing);

      detailsRow.classList.add('hidden');
      detailsRow.classList.remove('is-closing');

      content.style.removeProperty('max-height');
      content.style.removeProperty('opacity');
      content.style.removeProperty('transform');

      cell.style.removeProperty('padding-top');
      cell.style.removeProperty('padding-bottom');
    };

    content.addEventListener('transitionend', finishClosing);

    requestAnimationFrame(() => {
      content.style.maxHeight = '0px';
      content.style.opacity = '0';
      content.style.transform = 'translateY(-6px)';

      cell.style.paddingTop = '0px';
      cell.style.paddingBottom = '0px';
    });
  }
} // Cierre de setExpansionState()


export function initTableExpandManager() {
  console.log('[TableExpandManager] Inicializando gestor global de expansión...');

  document.addEventListener('click', (e) => {

    // ==========================================
    // CASO 1: Clic explícito en la flecha
    // ==========================================
    const arrow = e.target.closest('.row-arrow');

    if (arrow) {
      e.preventDefault();
      e.stopPropagation();

      const row = arrow.closest('.data-row');
      const rowId = row?.dataset.id;
      const detailsRow = rowId
        ? document.getElementById(`details-${rowId}`)
        : null;

      if (!row || !detailsRow) return;

      const isNowExpanded = !row.classList.contains('expanded');

      setExpansionState(row, detailsRow, isNowExpanded);

      row.dispatchEvent(new CustomEvent('table:rowExpanded', {
        bubbles: true,
        detail: { rowId, isExpanded: isNowExpanded }
      }));

      return;
    }

    // ==========================================
    // CASO 2: Clic en cualquier parte de la fila
    // ==========================================
    const row = e.target.closest('.data-row');
    if (!row) return;

    // Compatibilidad con módulos antiguos.
    if (row.hasAttribute('onclick')) {
      return;
    }

    // Ignorar elementos interactivos.
    const isInteractive = e.target.closest(
      'button, input, select, a, .context-menu, .action-icon-container, .btn-manage'
    );

    if (isInteractive) {
      return;
    }

    e.preventDefault();

    const rowId = row.dataset.id;
    const detailsRow = rowId
      ? document.getElementById(`details-${rowId}`)
      : null;

    if (!detailsRow) return;

    const isNowExpanded = !row.classList.contains('expanded');

    setExpansionState(row, detailsRow, isNowExpanded);

    row.dispatchEvent(new CustomEvent('table:rowExpanded', {
      bubbles: true,
      detail: { rowId, isExpanded: isNowExpanded }
    }));
  });

  console.log('[TableExpandManager] Listener global registrado exitosamente.');
}
