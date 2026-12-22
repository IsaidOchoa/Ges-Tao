// src/renderer/components/modals/AssignmentModal/relations/tutor/TutorRenderer.js

import { BaseRelationRenderer } from '../BaseRelationRenderer.js';

export class TutorRenderer extends BaseRelationRenderer {
  constructor({ api, toast, confirm, stateManager, uiLoader }) {
    super({ api, toast, confirm, stateManager, moduleName: 'tutor_asignado', uiLoader });
    this._editListenerBound = false;
  }

  bindEvents() {
    super.bindEvents();

    if (this._editListenerBound || !this._cardRefs?.listContainer) return;

    this._cardRefs.listContainer.addEventListener('click', (event) => {
      const button = event.target.closest('button[data-action]');

      if (!button) return;

      const action = button.dataset.action;
      const row = button.closest('tr');

      if (!row) return;

      if (action === 'edit-date') {
        const input = row.querySelector('.assignment-date-input');
        const editButton = row.querySelector('[data-action="edit-date"]');
        const saveButton = row.querySelector('[data-action="save-date"]');

        if (!input || !editButton || !saveButton) return;

        input.disabled = false;
        input.focus();
        editButton.hidden = true;
        saveButton.hidden = false;
      }

      if (action === 'save-date') {
        this._updateAssignmentDate(row, button);
      }
    });

    this._editListenerBound = true;
  }

  async loadSelect() {
    if (!this._cardRefs?.select || !this._context || !this._periodId) return;

    const { select, assignButton, dateInput } = this._cardRefs;

    select.disabled = true;
    select.innerHTML = '<option value="">Cargando...</option>';

    if (assignButton) assignButton.disabled = true;
    if (dateInput) dateInput.disabled = true;

    try {
      const res = await this.api.listarDocentesDisponibles({
        periodoId: this._periodId
      });

      const items = res?.success ? res.data : [];

      if (items.length === 0) {
        select.innerHTML = '<option value="" disabled>No hay docentes disponibles</option>';
      } else {
        select.innerHTML = '<option value="">Seleccionar tutor...</option>' +
          items.map(doc => {
            const nombre = `${doc.tratamiento || ''} ${doc.apellido_paterno || ''} ${doc.apellido_materno || ''} ${doc.nombres || ''}`.trim();

            return `<option value="${this.helpers.escapeHtml(doc.id)}">${this.helpers.escapeHtml(nombre)} (${this.helpers.escapeHtml(doc.codigo)})</option>`;
          }).join('');
      }

      select.disabled = items.length === 0;

      if (assignButton) assignButton.disabled = items.length === 0;
      if (dateInput) dateInput.disabled = items.length === 0;

    } catch (error) {
      console.error('Error cargando docentes:', error);

      select.innerHTML = '<option value="" disabled>Error al cargar</option>';
      select.disabled = true;

      if (assignButton) assignButton.disabled = true;
      if (dateInput) dateInput.disabled = true;
    }
  }

  async renderList() {
    if (!this._cardRefs?.listContainer || !this._context || !this._periodId) return;

    const { listContainer } = this._cardRefs;
    const { entityId } = this._context;

    this._showLoading();

    try {
      const res = await this.api.obtenerTutorDeAlumno({
        alumnoId: entityId,
        periodoId: this._periodId
      });

      if (!res?.success) {
        throw new Error(res?.error || 'Respuesta inválida');
      }

      const newItems = res.data || [];

      this._hideLoading();

      const unchanged = newItems.length === this._currentItems.size &&
        newItems.every(item => {
          const current = this._currentItems.get(item.id);

          return current &&
            current.fecha_asignacion === item.fecha_asignacion &&
            current.nombre_completo === item.nombre_completo &&
            current.codigo === item.codigo &&
            current.correo === item.correo;
        });

      if (unchanged) return;

      listContainer.innerHTML = '';
      this._currentItems.clear();

      if (newItems.length === 0) {
        listContainer.innerHTML = `
          <tr class="empty-row">
            <td colspan="${this._getColumnCount()}">Sin tutor asignado</td>
          </tr>
        `;
        return;
      }

      const fragment = document.createDocumentFragment();

      newItems.forEach(doc => {
        fragment.appendChild(this._createItem(doc));
      });

      listContainer.appendChild(fragment);

    } catch (error) {
      this._hideLoading();
      console.error('Error cargando tutor:', error);
      listContainer.innerHTML = this.helpers.errorTemplate(error.message);
    }
  }

  async refreshCounter() {
    const count = this._currentItems.size;
    this._updateCounterText(count);
  }

  async assign() {
    if (!this._cardRefs?.select || !this._cardRefs?.assignButton) return;

    const { select, assignButton, dateInput } = this._cardRefs;
    const docenteId = select.value;
    const fechaAsignacion = dateInput?.value;

    if (!docenteId) {
      this.toast.warning('Seleccione un tutor');
      return;
    }

    if (!fechaAsignacion) {
      this.toast.warning('Indique la fecha de asignación');
      dateInput?.focus();
      return;
    }

    if (!this._isValidDate(fechaAsignacion)) {
      this.toast.warning('La fecha de asignación no es válida');
      dateInput?.focus();
      return;
    }

    const { entityId } = this._context;

    assignButton.disabled = true;
    assignButton.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Asignando...';

    try {
      const res = await this.api.asignarTutor({
        alumnoId: entityId,
        docenteId,
        periodoId: this._periodId,
        fechaAsignacion
      });

      if (!res?.success) {
        throw new Error(res?.error || 'Error al asignar tutor');
      }

      this.toast.success('Tutor asignado correctamente');

      const selectedOption = select.options[select.selectedIndex];
      const nombreCompleto = selectedOption.text.split('(')[0].trim();
      const codigo = selectedOption.text.match(/\(([^)]+)\)/)?.[1] || '';

      const newItem = {
        id: docenteId,
        nombre_completo: nombreCompleto,
        codigo,
        correo: '',
        fecha_asignacion: fechaAsignacion
      };

      await this._addItemToList(newItem);

      if (dateInput) dateInput.value = '';

      await this.refreshCounter();
      await this.loadSelect();

      this.stateManager.invalidateModules([
        'tutor_asignado',
        'counters',
        'sidebar'
      ]);

    } catch (error) {
      console.error('Error asignando tutor:', error);
      this.toast.error(error.message);

    } finally {
      assignButton.innerHTML = '<i class="fa-solid fa-plus"></i> Asignar';
      assignButton.disabled = select.disabled;

      if (dateInput) {
        dateInput.disabled = select.disabled;
      }
    }
  }

  async _updateAssignmentDate(row, button) {
    const { entityId: alumnoId } = this._context;
    const docenteId = row.dataset.id;
    const input = row.querySelector('.assignment-date-input');
    const editButton = row.querySelector('[data-action="edit-date"]');
    const saveButton = row.querySelector('[data-action="save-date"]');

    if (!input || !docenteId) return;

    const fechaAsignacion = input.value;

    if (!fechaAsignacion) {
      this.toast.warning('Indique la fecha de asignación');
      input.focus();
      return;
    }

    if (!this._isValidDate(fechaAsignacion)) {
      this.toast.warning('La fecha de asignación no es válida');
      input.focus();
      return;
    }

    const currentItem = this._currentItems.get(docenteId);

    if (currentItem?.fecha_asignacion === fechaAsignacion) {
      input.disabled = true;
      editButton.hidden = false;
      saveButton.hidden = true;
      return;
    }

    button.disabled = true;
    button.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i>';

    try {
      const res = await this.api.actualizarFechaAsignacionTutor({
        alumnoId,
        docenteId,
        fechaAsignacion
      });

      if (!res?.success) {
        throw new Error(res?.error || 'No se pudo actualizar la fecha');
      }

      if (currentItem) {
        currentItem.fecha_asignacion = fechaAsignacion;
      }

      input.disabled = true;
      editButton.hidden = false;
      saveButton.hidden = true;

      this.toast.success('Fecha de asignación actualizada');

      this.stateManager.invalidateModules([
        'tutor_asignado',
        'counters',
        'sidebar'
      ]);

    } catch (error) {
      console.error('Error actualizando fecha de asignación:', error);
      this.toast.error(error.message);

    } finally {
      button.disabled = false;
      button.innerHTML = '<i class="fa-solid fa-check"></i>';
    }
  }

  _isValidDate(value) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;

    const [year, month, day] = value.split('-').map(Number);
    const date = new Date(Date.UTC(year, month - 1, day));

    return date.getUTCFullYear() === year &&
      date.getUTCMonth() === month - 1 &&
      date.getUTCDate() === day;
  }

  async remove(docenteId, docenteName) {
    if (!this._cardRefs) return;

    const confirmed = await this.confirm.ask(
      '¿Desasignar tutor?',
      `¿Quitar al tutor <strong>"${this.helpers.escapeHtml(docenteName)}"</strong>?`
    );

    if (!confirmed) return;

    const btn = this._cardRefs.listContainer.querySelector(
      `button[data-id="${docenteId}"]`
    );

    const originalState = btn
      ? { html: btn.innerHTML, disabled: btn.disabled }
      : null;

    if (btn) {
      btn.disabled = true;
      btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Quitando...';
    }

    try {
      const { entityId } = this._context;

      const res = await this.api.removerTutor({
        alumnoId: entityId,
        docenteId,
        periodoId: this._periodId
      });

      if (!res?.success) {
        throw new Error(res?.error || 'Error al desasignar');
      }

      this.toast.success('Tutor desasignado correctamente');

      this._removeItemFromList(docenteId);

      await this.refreshCounter();
      await this.loadSelect();

      this.stateManager.invalidateModules([
        'tutor_asignado',
        'counters',
        'sidebar'
      ]);

    } catch (error) {
      console.error('Error desasignando tutor:', error);
      this.toast.error(`No se pudo desasignar: ${error.message}`);

      if (btn && originalState) {
        btn.disabled = originalState.disabled;
        btn.innerHTML = originalState.html;
      }
    }
  }

  _createItem(doc) {
    const row = document.createElement('tr');
    row.className = 'table-row';
    row.dataset.id = doc.id;

    const nombre = doc.nombre_completo ||
      `${doc.tratamiento || ''} ${doc.apellido_paterno || ''} ${doc.nombres || ''}`.trim() ||
      'Sin nombre';

    const codigo = doc.codigo || '-';
    const correo = doc.correo || '-';
    const fecha = doc.fecha_asignacion || '';

    row.innerHTML = `
      <td class="col-nombre">
        <strong>${this.helpers.escapeHtml(nombre)}</strong>
      </td>
      <td class="col-codigo">
        <span class="badge-clave">${this.helpers.escapeHtml(codigo)}</span>
      </td>
      <td class="col-correo">
        <span>${this.helpers.escapeHtml(correo)}</span>
      </td>
      <td class="col-fecha">
        <input
          type="date"
          class="assignment-date-input form-input"
          value="${this.helpers.escapeHtml(fecha)}"
          disabled
          aria-label="Fecha de asignación"
        >
      </td>
      <td class="col-actions">
        <button
          type="button"
          class="btn-edit-row"
          data-action="edit-date"
          title="Editar fecha de asignación"
        >
          <i class="fa-solid fa-pen"></i>
        </button>
        <button
          type="button"
          class="btn-save-row"
          data-action="save-date"
          title="Guardar fecha"
          hidden
        >
          <i class="fa-solid fa-check"></i>
        </button>
        <button
          type="button"
          class="btn-remove-row"
          data-id="${this.helpers.escapeHtml(doc.id)}"
          data-name="${this.helpers.escapeHtml(nombre)}"
          title="Desasignar tutor"
        >
          <i class="fa-solid fa-user-slash"></i>
        </button>
      </td>
    `;

    this._currentItems.set(doc.id, doc);
    return row;
  }
}