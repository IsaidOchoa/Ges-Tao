// src/renderer/components/modals/AssignmentModal/relations/evento/EventoDocenteRenderer.js

import { BaseRelationRenderer } from "../BaseRelationRenderer.js";

export class EventoDocenteRenderer extends BaseRelationRenderer {
  constructor({ api, toast, confirm, stateManager, uiLoader }) {
    super({
      api,
      toast,
      confirm,
      stateManager,
      moduleName: "docentes_participantes",
      uiLoader,
    });

    this._tipoInput = null;
    this._horasInput = null;
    this._editingItemId = null;
  }

  // CONTROLES ADICIONALES
  _ensureExtraControls() {
    const { card, select, assignButton } = this._cardRefs || {};

    if (!card || !select || !assignButton) return;

    let controls = card.querySelector(".evento-participacion-controls");

    if (!controls) {
      controls = document.createElement("div");
      controls.className = "evento-participacion-controls";
      controls.style.cssText = `
        display: grid;
        grid-template-columns: minmax(180px, 1fr) minmax(130px, 1fr);
        gap: 12px;
        margin-top: 12px;
      `;

      controls.innerHTML = `
        <div class="form-group">
            <label class="form-label" for="evento-tipo-participacion">
                Tipo de participación
            </label>
            <select
                id="evento-tipo-participacion"
                class="form-input"
            >
                <option value="">Cargando tipos...</option>
            </select>
        </div>

        <div class="form-group">
          <label class="form-label" for="evento-horas">
            Horas
          </label>
          <input
            type="number"
            id="evento-horas"
            class="form-input"
            min="0"
            step="0.5"
            value="0"
          >
        </div>
      `;

      const controlsInline = card.querySelector(".controls-inline");
      if (controlsInline) {
        controlsInline.insertAdjacentElement("afterend", controls);
      } else {
        card.prepend(controls);
      }
    }

    this._tipoInput = controls.querySelector(
      "#evento-tipo-participacion",
    );

    this._horasInput = controls.querySelector("#evento-horas");
  }

  // CARGAR DOCENTES DISPONIBLES

  async loadSelect() {
    if (!this._cardRefs?.select || !this._context) return;

    this._ensureExtraControls();

    const { select, assignButton } = this._cardRefs;

    select.disabled = true;
    select.innerHTML = '<option value="">Cargando...</option>';

    this._tipoInput.disabled = true;
    this._tipoInput.innerHTML = '<option value="">Cargando tipos...</option>';

    if (assignButton) assignButton.disabled = true;

    try {
      const participantesRes = await this.api.obtenerParticipantesEvento(
        this._context.entityId
      );

      if (!participantesRes?.success) {
        throw new Error(
          participantesRes?.error ||
          "No se pudieron consultar los participantes"
        );
      }

      const participantes = participantesRes.data || [];

      const excludeIds = participantes
        .filter(item => item.estado === "activo")
        .map(item => Number(item.docente_id));

      const [docentesRes, tiposRes] = await Promise.all([
        this.api.listarDocentesSelect({ excludeIds }),
        this.api.listarTiposParticipacionEvento()
      ]);

      if (!docentesRes?.success) {
        throw new Error(
          docentesRes?.error || "No se pudieron cargar los docentes"
        );
      }

      if (!tiposRes?.success) {
        throw new Error(
          tiposRes?.error || "No se pudieron cargar los tipos de participación"
        );
      }

      const docentes = docentesRes.data || [];
      const tipos = tiposRes.data || [];

      // DOCENTES
      select.innerHTML = "";

      const docentePlaceholder = document.createElement("option");
      docentePlaceholder.value = "";
      docentePlaceholder.textContent = "Seleccionar docente...";
      select.appendChild(docentePlaceholder);

      docentes.forEach(docente => {
        const nombre = [
          docente.tratamiento,
          docente.nombres,
          docente.apellido_paterno,
          docente.apellido_materno
        ].filter(Boolean).join(" ");

        const option = document.createElement("option");
        option.value = docente.id;
        option.textContent = `${nombre} (${docente.codigo || "-"})`;

        select.appendChild(option);
      });

      if (docentes.length === 0) {
        select.innerHTML =
          '<option value="">No hay docentes disponibles</option>';
      }

      // TIPOS DE PARTICIPACIÓN
      this._tipoInput.innerHTML = "";

      const tipoPlaceholder = document.createElement("option");
      tipoPlaceholder.value = "";
      tipoPlaceholder.textContent = "Seleccionar tipo...";
      this._tipoInput.appendChild(tipoPlaceholder);

      tipos.forEach(tipo => {
        const option = document.createElement("option");
        option.value = tipo.id;
        option.textContent = tipo.nombre;

        this._tipoInput.appendChild(option);
      });

      if (tipos.length === 0) {
        this._tipoInput.innerHTML =
          '<option value="">No hay tipos disponibles</option>';
      }

      select.disabled = docentes.length === 0;
      this._tipoInput.disabled = tipos.length === 0;

      if (assignButton) {
        assignButton.disabled =
          docentes.length === 0 || tipos.length === 0;
      }

    } catch (error) {
      console.error("Error cargando datos para el evento:", error);

      select.innerHTML =
        '<option value="">Error al cargar docentes</option>';

      this._tipoInput.innerHTML =
        '<option value="">Error al cargar tipos</option>';

      select.disabled = true;
      this._tipoInput.disabled = true;

      if (assignButton) assignButton.disabled = true;

      this.toast.error(error.message);
    }
  }


  // LISTAR PARTICIPANTES
  async renderList() {
    if (!this._cardRefs?.listContainer || !this._context) return;

    const { listContainer } = this._cardRefs;
    const { entityId } = this._context;

    this._showLoading();

    try {
      const res = await this.api.obtenerParticipantesEvento(entityId);

      if (!res?.success) {
        throw new Error(res?.error || "Error al obtener participantes");
      }

      const items = res.data || [];

      this._hideLoading();

      listContainer.innerHTML = "";
      this._currentItems.clear();

      if (items.length === 0) {
        listContainer.innerHTML = `
          <tr class="empty-row">
            <td colspan="${this._getColumnCount()}">
              Sin docentes participantes registrados
            </td>
          </tr>
        `;

        return;
      }

      const fragment = document.createDocumentFragment();

      items.forEach((item) => {
        fragment.appendChild(this._createItem(item));
      });

      listContainer.appendChild(fragment);
    } catch (error) {
      this._hideLoading();

      console.error("Error cargando participantes del evento:", error);

      listContainer.innerHTML = this.helpers.errorTemplate(error.message);
    }
  }

  // CREAR FILA
  _createItem(item) {
    const row = document.createElement("tr");

    // El ID corresponde a evento_docente, no al docente.
    row.className = "table-row";
    row.dataset.id = String(item.id);

    const nombre =
      item.nombre_completo ||
      [
        item.tratamiento,
        item.apellido_paterno,
        item.apellido_materno,
        item.nombres,
      ]
        .filter(Boolean)
        .join(" ") ||
      "Sin nombre";

    const tipo = item.tipo_participacion || "-";
    const horas = Number(item.horas ?? 0);
    const activo = item.estado === "activo";

    row.innerHTML = `
      <td>
        <strong>${this.helpers.escapeHtml(nombre)}</strong>
      </td>

      <td>
        <span class="editable-relation-value"
          data-action="edit"
          data-id="${item.id}"
          title="Editar tipo de participación">
          ${this.helpers.escapeHtml(tipo)}
          <i class="fa-solid fa-pen-to-square"
             style="font-size: 0.75rem; opacity: 0.6;"></i>
        </span>
      </td>

      <td>
        <span class="editable-relation-value"
          data-action="edit"
          data-id="${item.id}"
          title="Editar horas">
          ${horas}
          <i class="fa-solid fa-pen-to-square"
             style="font-size: 0.75rem; opacity: 0.6;"></i>
        </span>
      </td>

      <td>
        <span class="badge ${activo ? "badge-success" : "badge-secondary"}">
          ${activo ? "Activo" : "Inactivo"}
        </span>
      </td>

      <td class="col-actions" style="text-align: center;">
        ${activo
        ? `
              <button
                class="btn-remove-row"
                data-action="remove"
                data-id="${item.id}"
                data-name="${this.helpers.escapeHtml(nombre)}"
                title="Retirar participación">
                <i class="fa-solid fa-user-slash"></i>
              </button>
            `
        : `
              <button
                class="btn-reactivate-row"
                data-action="reactivate"
                data-id="${item.id}"
                data-name="${this.helpers.escapeHtml(nombre)}"
                title="Reactivar participación">
                <i class="fa-solid fa-rotate-left"></i>
              </button>
            `
      }
      </td>
    `;
    this._currentItems.set(String(item.id), item);
    return row;
  }

  // CONTADOR: SOLO PARTICIPACIONES ACTIVAS
  async refreshCounter() {
    const count = Array.from(this._currentItems.values()).filter(
      (item) => item.estado === "activo",
    ).length;

    this._updateCounterText(count);
  }

  // ASIGNAR PARTICIPANTE

  async assign() {
    if (
      !this._cardRefs?.select ||
      !this._cardRefs?.assignButton ||
      !this._tipoInput ||
      !this._horasInput
    ) {
      return;
    }

    const { select, assignButton } = this._cardRefs;

    const docenteId = Number(select.value);
    const tipoParticipacionId = Number(this._tipoInput.value);
    const horas = Number(this._horasInput.value);

    if (!Number.isInteger(docenteId) || docenteId <= 0) {
      this.toast.warning("Seleccione un docente");
      select.focus();
      return;
    }

    if (
      !Number.isInteger(tipoParticipacionId) ||
      tipoParticipacionId <= 0
    ) {
      this.toast.warning("Seleccione un tipo de participación");
      this._tipoInput.focus();
      return;
    }

    if (
      this._horasInput.value.trim() === "" ||
      !Number.isFinite(horas) ||
      horas < 0
    ) {
      this.toast.warning("Ingrese una cantidad de horas válida");
      this._horasInput.focus();
      return;
    }

    const { entityId } = this._context;

    assignButton.disabled = true;
    assignButton.innerHTML = `
        <i class="fa-solid fa-spinner fa-spin"></i> Asignando...
    `;

    try {
      const res = await this.api.asignarDocenteEvento({
        evento_id: entityId,
        docente_id: docenteId,
        tipo_participacion_id: tipoParticipacionId,
        horas
      });

      if (!res?.success) {
        throw new Error(
          res?.error || "No se pudo asignar al docente"
        );
      }

      this.toast.success("Docente agregado al evento correctamente");

      this._tipoInput.value = "";
      this._horasInput.value = "0";

      await this.refresh();

      this.stateManager.invalidateModules([
        "docentes_participantes",
        "counters",
        "sidebar"
      ]);

    } catch (error) {
      console.error("Error asignando docente al evento:", error);
      this.toast.error(error.message);

    } finally {
      assignButton.disabled = false;
      assignButton.innerHTML = `
            <i class="fa-solid fa-plus"></i> Asignar
        `;

      await this.loadSelect();
    }
  }


  // EDITAR PARTICIPACIÓN

  async edit(itemId) {
    const item = this._currentItems.get(String(itemId));

    if (!item) return;

    if (item.estado !== "activo") {
      this.toast.warning("Solo puedes editar participaciones activas");
      return;
    }

    if (this._editingItemId && this._editingItemId !== String(itemId)) {
      this.toast.warning("Termina la edición actual antes de editar otra participación");
      return;
    }

    try {
      const tiposRes = await this.api.listarTiposParticipacionEvento();

      if (!tiposRes?.success) {
        throw new Error(
          tiposRes?.error || "No se pudieron cargar los tipos"
        );
      }

      const tipos = tiposRes.data || [];

      if (!tipos.length) {
        this.toast.warning("No hay tipos de participación disponibles");
        return;
      }

      const row = this._cardRefs.listContainer.querySelector(
        `tr[data-id="${itemId}"]`
      );

      if (!row) return;

      const celdas = row.querySelectorAll("td");

      if (celdas.length < 5) return;

      this._editingItemId = String(itemId);

      // Selector de tipo de participación
      const tipoSelect = document.createElement("select");
      tipoSelect.className = "form-input";
      tipoSelect.style.minWidth = "150px";

      tipos.forEach(tipo => {
        const option = document.createElement("option");
        option.value = tipo.id;
        option.textContent = tipo.nombre;
        option.selected =
          Number(tipo.id) === Number(item.tipo_participacion_id);

        tipoSelect.appendChild(option);
      });

      // Campo de horas
      const horasInput = document.createElement("input");
      horasInput.type = "number";
      horasInput.className = "form-input";
      horasInput.min = "0";
      horasInput.step = "0.5";
      horasInput.value = String(item.horas ?? 0);
      horasInput.style.width = "90px";

      // Acciones
      const acciones = document.createElement("div");
      acciones.style.cssText = `
            display: flex;
            justify-content: center;
            gap: 8px;
        `;

      acciones.innerHTML = `
            <button
                type="button"
                class="btn-reactivate-row"
                data-action="save-edit"
                data-id="${itemId}"
                title="Guardar cambios">
                <i class="fa-solid fa-check"></i>
            </button>

            <button
                type="button"
                class="btn-remove-row"
                data-action="cancel-edit"
                data-id="${itemId}"
                title="Cancelar edición">
                <i class="fa-solid fa-xmark"></i>
            </button>
        `;

      celdas[1].replaceChildren(tipoSelect);
      celdas[2].replaceChildren(horasInput);
      celdas[4].replaceChildren(acciones);

      tipoSelect.focus();

    } catch (error) {
      this._editingItemId = null;
      console.error("Error preparando edición:", error);
      this.toast.error(error.message);
    }
  }
  async saveEdit(itemId) {
    if (this._editingItemId !== String(itemId)) return;

    const row = this._cardRefs.listContainer.querySelector(
      `tr[data-id="${itemId}"]`
    );

    if (!row) return;

    const tipoSelect = row.querySelector("td:nth-child(2) select");
    const horasInput = row.querySelector("td:nth-child(3) input");

    if (!tipoSelect || !horasInput) return;

    const tipoParticipacionId = Number(tipoSelect.value);
    const horas = Number(horasInput.value);

    if (!Number.isInteger(tipoParticipacionId) || tipoParticipacionId <= 0) {
      this.toast.warning("Seleccione un tipo de participación válido");
      tipoSelect.focus();
      return;
    }

    if (
      horasInput.value.trim() === "" ||
      !Number.isFinite(horas) ||
      horas < 0
    ) {
      this.toast.warning("Ingrese una cantidad de horas válida");
      horasInput.focus();
      return;
    }

    try {
      const res = await this.api.actualizarParticipacionEvento({
        id: Number(itemId),
        tipo_participacion_id: tipoParticipacionId,
        horas
      });

      if (!res?.success) {
        throw new Error(
          res?.error || "No se pudo actualizar la participación"
        );
      }

      this._editingItemId = null;

      this.toast.success("Participación actualizada correctamente");

      await this.refresh();

      this.stateManager.invalidateModules([
        "docentes_participantes",
        "counters"
      ]);

    } catch (error) {
      console.error("Error guardando participación:", error);
      this.toast.error(error.message);
    }
  }

  async cancelEdit() {
    if (!this._editingItemId) return;

    this._editingItemId = null;
    await this.refresh();
  }

  // RETIRAR PARTICIPACIÓN
  async remove(itemId, itemName) {
    const item = this._currentItems.get(String(itemId));

    if (!item || item.estado !== "activo") return;

    const confirmed = await this.confirm.ask(
      "¿Retirar participación?",
      `¿Deseas retirar a <strong>"${this.helpers.escapeHtml(
        itemName || item.nombre_completo || "este docente",
      )}"</strong> del evento?`,
    );

    if (!confirmed) return;

    await this._changeStatus(itemId, "inactivo");
  }

  // REACTIVAR PARTICIPACIÓN
  async reactivate(itemId, itemName) {
    const item = this._currentItems.get(String(itemId));

    if (!item || item.estado !== "inactivo") return;

    const confirmed = await this.confirm.ask(
      "¿Reactivar participación?",
      `¿Deseas reactivar la participación de <strong>"${this.helpers.escapeHtml(
        itemName || item.nombre_completo || "este docente",
      )}"</strong>?`,
    );

    if (!confirmed) return;

    await this._changeStatus(itemId, "activo");
  }

  // CAMBIAR ESTADO
  async _changeStatus(itemId, nuevoEstado) {
    try {
      const res = await this.api.actualizarEstadoParticipacionEvento({
        id: Number(itemId),
        nuevoEstado,
      });

      if (!res?.success) {
        throw new Error(res?.error || "No se pudo cambiar el estado");
      }

      this.toast.success(
        nuevoEstado === "activo"
          ? "Participación reactivada correctamente"
          : "Participación retirada correctamente",
      );

      await this.refresh();

      this.stateManager.invalidateModules([
        "docentes_participantes",
        "counters",
        "sidebar",
      ]);
    } catch (error) {
      console.error("Error cambiando estado de participación:", error);
      this.toast.error(error.message);
    }
  }

  // EVENTOS
  bindEvents() {
    if (!this._cardRefs) return;

    this.unbindEvents();

    this._abortController = new AbortController();
    const signal = this._abortController.signal;

    this._cardRefs.assignButton?.addEventListener(
      "click",
      () => this.assign(),
      { signal }
    );

    this._cardRefs.listContainer?.addEventListener(
      "click",
      (event) => {
        const actionElement = event.target.closest("[data-action]");

        if (!actionElement) return;

        const action = actionElement.dataset.action;
        const itemId = actionElement.dataset.id;
        const itemName = actionElement.dataset.name;

        if (!itemId) return;

        switch (action) {
          case "edit":
            this.edit(itemId);
            break;

          case "save-edit":
            this.saveEdit(itemId);
            break;

          case "cancel-edit":
            this.cancelEdit();
            break;

          case "remove":
            this.remove(itemId, itemName);
            break;

          case "reactivate":
            this.reactivate(itemId, itemName);
            break;
        }
      },
      { signal }
    );
  }

  // LIMPIEZA
  destroy() {
    super.destroy();
    this._tipoInput = null;
    this._horasInput = null;
  }
}
