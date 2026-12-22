
import { BaseRelationRenderer } from "../BaseRelationRenderer.js";

export class TutoradoListRenderer extends BaseRelationRenderer {
  constructor({ api, toast, confirm, stateManager, uiLoader }) {
    super({
      api,
      toast,
      confirm,
      stateManager,
      moduleName: "tutorados",
      uiLoader,
    });

    this._editListenerBound = false;
  }

  bindEvents() {
    super.bindEvents();

    if (this._editListenerBound || !this._cardRefs?.listContainer) return;

    const listContainer = this._cardRefs.listContainer;

    listContainer.addEventListener("click", (event) => {
      const button = event.target.closest('button[data-action="edit-date"]');
      if (!button) return;

      const row = button.closest("tr");
      const input = row?.querySelector(".assignment-date-input");

      if (!input) return;

      input.disabled = false;
      input.focus();
      input.showPicker?.();
    });

    listContainer.addEventListener("keydown", (event) => {
      if (event.key !== "Enter" || !event.target.matches(".assignment-date-input")) {
        return;
      }

      event.preventDefault();

      const row = event.target.closest("tr");
      if (row) this._updateAssignmentDate(row);
    });

    this._editListenerBound = true;
  }

  async loadSelect() {
    if (!this._cardRefs?.select || !this._context || !this._periodId) return;

    const { select, assignButton, dateInput } = this._cardRefs;
    const { entityId } = this._context;

    select.disabled = true;
    select.innerHTML = '<option value="">Cargando...</option>';

    if (assignButton) assignButton.disabled = true;
    if (dateInput) dateInput.disabled = true;

    try {
      const res = await this.api.listarAlumnosDisponibles({
        periodoId: this._periodId,
        excludeDocenteId: entityId,
      });

      if (!res?.success) {
        throw new Error(res?.error || "No se pudieron cargar los alumnos");
      }

      const items = res.data || [];

      if (items.length === 0) {
        select.innerHTML =
          '<option value="" disabled>Todos los alumnos ya tienen tutor asignado</option>';
        select.disabled = true;

        if (assignButton) assignButton.disabled = true;
        if (dateInput) dateInput.disabled = true;
        return;
      }

      select.innerHTML =
        '<option value="">Seleccionar alumno...</option>' +
        items
          .map((al) => {
            const nombre =
              al.nombre_completo ||
              `${al.nombres || ""} ${al.apellido_paterno || ""}`.trim();

            return `<option value="${this.helpers.escapeHtml(al.id)}">${this.helpers.escapeHtml(nombre)} (${this.helpers.escapeHtml(al.matricula || "-")})</option>`;
          })
          .join("");

      select.disabled = false;
      if (assignButton) assignButton.disabled = false;
      if (dateInput) dateInput.disabled = false;
    } catch (error) {
      console.error("Error cargando alumnos disponibles:", error);

      select.innerHTML =
        '<option value="" disabled>Error al cargar lista</option>';
      select.disabled = true;

      if (assignButton) assignButton.disabled = true;
      if (dateInput) dateInput.disabled = true;
    }
  }

  async renderList() {
    if (!this._cardRefs?.listContainer || !this._context || !this._periodId) {
      return;
    }

    const { listContainer } = this._cardRefs;
    const { entityId } = this._context;

    this._showLoading();

    try {
      const res = await this.api.obtenerTutorados({
        docenteId: entityId,
        periodoId: this._periodId,
      });

      if (!res?.success) {
        throw new Error(res?.error || "Respuesta inválida");
      }

      const newItems = res.data || [];

      const unchanged =
        newItems.length === this._currentItems.size &&
        newItems.every((item) => {
          const current = this._currentItems.get(item.id);

          return (
            current &&
            current.fecha_asignacion === item.fecha_asignacion &&
            current.nombre_completo === item.nombre_completo &&
            current.matricula === item.matricula &&
            current.programa_academico === item.programa_academico
          );
        });

      this._hideLoading();

      if (unchanged) return;

      listContainer.innerHTML = "";
      this._currentItems.clear();

      if (newItems.length === 0) {
        listContainer.innerHTML = `
          <tr class="empty-row">
            <td colspan="${this._getColumnCount()}">Ningún tutorado asignado</td>
          </tr>
        `;
        return;
      }

      const fragment = document.createDocumentFragment();

      newItems.forEach((alumno) => {
        fragment.appendChild(this._createItem(alumno));
      });

      listContainer.appendChild(fragment);
    } catch (error) {
      this._hideLoading();
      console.error("Error cargando tutorados:", error);
      listContainer.innerHTML = this.helpers.errorTemplate(error.message);
    }
  }

  async refreshCounter() {
    if (!this._cardRefs?.counter) return;

    const rows =
      this._cardRefs.listContainer?.querySelectorAll("tr[data-id]") || [];

    this._updateCounterText(rows.length);
  }

  async assign() {
    if (!this._cardRefs?.select || !this._cardRefs?.assignButton) return;

    const { select, assignButton, dateInput } = this._cardRefs;
    const { entityId } = this._context;
    const alumnoId = select.value;
    const fechaAsignacion = dateInput?.value;

    if (!alumnoId) {
      this.toast.warning("Seleccione un alumno");
      return;
    }

    if (!fechaAsignacion) {
      this.toast.warning("Indique la fecha de asignación");
      dateInput?.focus();
      return;
    }

    if (!this._isValidDate(fechaAsignacion)) {
      this.toast.warning("La fecha de asignación no es válida");
      dateInput?.focus();
      return;
    }

    assignButton.disabled = true;
    assignButton.innerHTML =
      '<i class="fa-solid fa-spinner fa-spin"></i> Asignando...';

    try {
      const res = await this.api.asignarTutor({
        docenteId: entityId,
        alumnoId,
        periodoId: this._periodId,
        fechaAsignacion,
      });

      if (!res?.success) {
        throw new Error(res?.error || "Error al asignar tutorado");
      }

      this.toast.success("Tutorado asignado correctamente");

      const selectedOption = select.options[select.selectedIndex];
      const nombreCompleto = selectedOption.text.split("(")[0].trim();
      const matricula =
        selectedOption.text.match(/\(([^)]+)\)/)?.[1] || "";

      const newItem = {
        id: alumnoId,
        nombre_completo: nombreCompleto,
        matricula,
        programa_academico: "",
        fecha_asignacion: fechaAsignacion,
      };

      await this._addItemToList(newItem);

      if (dateInput) dateInput.value = "";

      await this.refreshCounter();
      await this.loadSelect();

      this.stateManager.invalidateModules([
        "tutorados",
        "counters",
        "sidebar",
      ]);
    } catch (error) {
      console.error("Error asignando tutorado:", error);
      this.toast.error(error.message);
    } finally {
      assignButton.innerHTML = '<i class="fa-solid fa-plus"></i> Asignar';
      assignButton.disabled = select.disabled;

      if (dateInput) {
        dateInput.disabled = select.disabled;
      }
    }
  }

  async _updateAssignmentDate(row) {
    const docenteId = this._context?.entityId;
    const alumnoId = row.dataset.id;
    const input = row.querySelector(".assignment-date-input");
    const editButton = row.querySelector('[data-action="edit-date"]');

    if (!docenteId || !alumnoId || !input || !editButton) return;

    const fechaAsignacion = input.value;

    if (!fechaAsignacion) {
      this.toast.warning("Indique la fecha de asignación");
      input.focus();
      return;
    }

    if (!this._isValidDate(fechaAsignacion)) {
      this.toast.warning("La fecha de asignación no es válida");
      input.focus();
      return;
    }

    const currentItem = this._currentItems.get(alumnoId);

    if (currentItem?.fecha_asignacion === fechaAsignacion) {
      input.disabled = true;
      return;
    }

    input.disabled = true;
    editButton.disabled = true;
    editButton.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i>';

    try {
      const res = await this.api.actualizarFechaAsignacionTutor({
        docenteId,
        alumnoId,
        fechaAsignacion,
      });

      if (!res?.success) {
        throw new Error(res?.error || "No se pudo actualizar la fecha");
      }

      if (currentItem) {
        currentItem.fecha_asignacion = fechaAsignacion;
      }

      this.toast.success("Fecha de asignación actualizada");

      this.stateManager.invalidateModules([
        "tutorados",
        "tutor_asignado",
        "counters",
        "sidebar",
      ]);
    } catch (error) {
      console.error("Error actualizando fecha de asignación:", error);
      this.toast.error(error.message);
      input.disabled = false;
      input.focus();
    } finally {
      editButton.disabled = false;
      editButton.innerHTML = '<i class="fa-solid fa-pen"></i>';
    }
  }

  _isValidDate(value) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;

    const [year, month, day] = value.split("-").map(Number);
    const date = new Date(Date.UTC(year, month - 1, day));

    return (
      date.getUTCFullYear() === year &&
      date.getUTCMonth() === month - 1 &&
      date.getUTCDate() === day
    );
  }

  async remove(alumnoId, alumnoName) {
    if (!this._cardRefs) return;

    const confirmed = await this.confirm.ask(
      "¿Remover tutoría?",
      `¿Quitar tutoría de <strong>"${this.helpers.escapeHtml(alumnoName)}"</strong>?`,
    );

    if (!confirmed) return;

    const btn = this._cardRefs.listContainer.querySelector(
      `button[data-id="${alumnoId}"]`,
    );

    const originalState = btn
      ? { html: btn.innerHTML, disabled: btn.disabled }
      : null;

    if (btn) {
      btn.disabled = true;
      btn.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Quitando...';
    }

    try {
      const res = await this.api.removerTutor({
        docenteId: this._context.entityId,
        alumnoId,
        periodoId: this._periodId,
      });

      if (!res?.success) {
        throw new Error(res?.error || "Error al remover");
      }

      this.toast.success("Tutoría removida correctamente");

      this._removeItemFromList(alumnoId);
      await this.refreshCounter();
      await this.loadSelect();

      this.stateManager.invalidateModules([
        "tutorados",
        "tutor_asignado",
        "counters",
        "sidebar",
      ]);
    } catch (error) {
      console.error("Error removiendo tutorado:", error);
      this.toast.error(`No se pudo remover: ${error.message}`);

      if (btn && originalState) {
        btn.disabled = originalState.disabled;
        btn.innerHTML = originalState.html;
      }
    }
  }

  _createItem(alumno) {
    const row = document.createElement("tr");
    row.className = "table-row";
    row.dataset.id = alumno.id;

    const nombre =
      alumno.nombre_completo ||
      `${alumno.nombres || ""} ${alumno.apellido_paterno || ""}`.trim() ||
      "Sin nombre";

    const matricula = alumno.matricula || "-";
    const programa = alumno.programa_academico || "-";
    const fecha = alumno.fecha_asignacion || "";

    row.innerHTML = `
    <td class="col-nombre">
      <strong>${this.helpers.escapeHtml(nombre)}</strong>
    </td>
    <td class="col-matricula">
      <span class="badge-matricula">${this.helpers.escapeHtml(matricula)}</span>
    </td>
    <td class="col-programa">
      <span>${this.helpers.escapeHtml(programa)}</span>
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
        class="btn-remove-row"
        data-id="${this.helpers.escapeHtml(alumno.id)}"
        data-name="${this.helpers.escapeHtml(nombre)}"
        title="Remover tutoría"
      >
        <i class="fa-solid fa-user-slash"></i>
      </button>
    </td>
  `;

    this._currentItems.set(alumno.id, alumno);
    return row;
  }
}
