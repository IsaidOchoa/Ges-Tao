
import { DOMHelpers } from "../utils/DOMHelpers.js";

export class SidebarManager {
  constructor({ api, stateManager, periodAdminManager }) {
    this.api = api;
    this.helpers = new DOMHelpers();
    this.stateManager = stateManager;
    this.periodAdminManager = periodAdminManager;
    this._abortController = null;
    this._container = null;

    // Suscribirse a eventos de invalidación
    this.stateManager.subscribe("cacheInvalidated", (module) => {
      if (module === "sidebar" || module === "all" || module === "counters") {
        this._onInvalidated(module);
      }
    });
  }

  async _onInvalidated(module) {
    if (!this._container) return;

    // Solo re-renderizar si el sidebar está visible
    await this.renderRelationsPanel(this._container);
  }


  async loadPeriods(selectElement) {
    if (!selectElement) return;

    try {
      const selectedValue = selectElement.value;
      const res = await this.api.listarPeriodos();

      if (!res?.success) {
        throw new Error(res?.error || "Error cargando periodos");
      }

      const periodos = res.data || [];

      selectElement.innerHTML =
        '<option value="">Todos los periodos (Histórico)</option>';

      periodos.forEach((periodo) => {
        const option = document.createElement("option");
        option.value = periodo.id;
        option.textContent = periodo.descripcion;
        selectElement.appendChild(option);
      });

      selectElement.value = selectedValue;

      this._addAdminButton(selectElement);
      this._renderPeriodOptions(selectElement);

      return periodos;
    } catch (error) {
      console.error("Error cargando periodos:", error);
      selectElement.innerHTML =
        '<option value="">Error al cargar periodos</option>';
      this._renderPeriodOptions(selectElement);
      return [];
    }
  }


  _
  _addAdminButton(selectElement) {
    if (!selectElement?.parentElement) return;

    let row = selectElement.closest(".period-selector-row");

    if (row) return;

    const parent = selectElement.parentElement;
    row = document.createElement("div");
    row.className = "period-selector-row";

    parent.insertBefore(row, selectElement);
    row.appendChild(selectElement);

    selectElement.classList.add("period-native-select");

    const selector = document.createElement("div");
    selector.className = "period-search-select";

    selector.innerHTML = `
    <button type="button" class="period-select-trigger" aria-expanded="false">
      <span class="period-select-value">Todos los periodos (Histórico)</span>
      <i class="fa-solid fa-chevron-down"></i>
    </button>

    <div class="period-select-dropdown hidden">
      <input
        type="text"
        class="period-search-input"
        placeholder="Buscar periodo..."
        autocomplete="off"
      >
      <div class="period-options-list"></div>
    </div>
  `;

    row.insertBefore(selector, selectElement);

    const adminBtn = document.createElement("button");
    adminBtn.className = "period-admin-btn";
    adminBtn.innerHTML = '<i class="fa-solid fa-gear"></i>';
    adminBtn.title = "Administrar periodos";
    adminBtn.type = "button";

    row.appendChild(adminBtn);

    const trigger = selector.querySelector(".period-select-trigger");
    const dropdown = selector.querySelector(".period-select-dropdown");
    const searchInput = selector.querySelector(".period-search-input");
    const valueLabel = selector.querySelector(".period-select-value");

    const closeDropdown = () => {
      dropdown.classList.add("hidden");
      trigger.setAttribute("aria-expanded", "false");
      searchInput.value = "";
      this._renderPeriodOptions(selectElement);
    };

    trigger.addEventListener("click", () => {
      const isOpening = dropdown.classList.contains("hidden");

      dropdown.classList.toggle("hidden", !isOpening);
      trigger.setAttribute("aria-expanded", String(isOpening));

      if (isOpening) {
        searchInput.value = "";
        this._renderPeriodOptions(selectElement);
        searchInput.focus();
      }
    });

    searchInput.addEventListener("input", () => {
      this._renderPeriodOptions(selectElement, searchInput.value);
    });

    selectElement.addEventListener("change", () => {
      const selectedOption = selectElement.selectedOptions[0];

      valueLabel.textContent =
        selectedOption?.textContent || "Seleccionar periodo";

      closeDropdown();
    });

    selector.addEventListener("click", (event) => {
      const option = event.target.closest("[data-period-value]");
      if (!option) return;

      selectElement.value = option.dataset.periodValue;
      selectElement.dispatchEvent(
        new Event("change", { bubbles: true })
      );
    });

    this._periodOutsideClick = (event) => {
      if (!row.contains(event.target)) {
        closeDropdown();
      }
    };

    document.addEventListener("click", this._periodOutsideClick);

    adminBtn.addEventListener("click", async () => {
      if (!this.periodAdminManager) return;

      await this.periodAdminManager.open(async () => {
        await this.loadPeriods(selectElement);

        if (this._container) {
          await this.renderRelationsPanel(this._container);
        }
      });
    });

    this._periodSelector = {
      selectElement,
      selector,
      trigger,
      dropdown,
      searchInput,
      valueLabel
    };

    this._renderPeriodOptions(selectElement);
  }

  _renderPeriodOptions(selectElement, search = "") {
    const selector = this._periodSelector?.selectElement === selectElement
      ? this._periodSelector.selector
      : selectElement.closest(".period-selector-row")
        ?.querySelector(".period-search-select");

    if (!selector) return;

    const list = selector.querySelector(".period-options-list");
    const valueLabel = selector.querySelector(".period-select-value");
    const normalizedSearch = search.trim().toLowerCase();

    const options = Array.from(selectElement.options);

    list.innerHTML = "";

    options.forEach((option) => {
      const label = option.textContent.trim();

      if (!label.toLowerCase().includes(normalizedSearch)) return;

      const item = document.createElement("button");
      item.type = "button";
      item.className = "period-option";
      item.dataset.periodValue = option.value;
      item.textContent = label;

      if (option.value === selectElement.value) {
        item.classList.add("selected");
      }

      list.appendChild(item);
    });

    if (!list.children.length) {
      const empty = document.createElement("div");
      empty.className = "period-search-empty";
      empty.textContent = "No se encontraron periodos";
      list.appendChild(empty);
    }

    const selectedOption = selectElement.selectedOptions[0];

    if (valueLabel && selectedOption) {
      valueLabel.textContent = selectedOption.textContent;
    }
  }


  renderContext(container, context) {
    if (!container || !context) return;

    const {
      entityName,
      entityType,
      entityId,
      codigo,
      matricula,
      clave_ee,
      clave,
      planNombre,
      periodoIngreso,
    } = context;

    const entityConfig = {
      docente: {
        label: "Código",
        value: codigo,
        icon: '<i class="fa-solid fa-chalkboard-user"></i>',
        meta: "DOCENTE",
      },
      alumno: {
        label: "Matrícula",
        value: matricula,
        icon: '<i class="fa-solid fa-user-graduate"></i>',
        meta: "ALUMNO",
      },
      ee: {
        label: "NRC",
        value: clave_ee,
        icon: '<i class="fa-solid fa-book-open"></i>',
        meta: "EXPERIENCIA EDUCATIVA",
      },
      generacion: {
        label: "Clave",
        value: clave,
        icon: '<i class="fa-solid fa-users"></i>',
        meta: "GENERACIÓN",
      },
      evento: {
        label: "ID",
        value: entityId,
        icon: '<i class="fa-solid fa-calendar-days"></i>',
        meta: "EVENTO ACADÉMICO",
      },
    };

    const config = entityConfig[entityType] || {
      label: "ID",
      value: entityId,
      icon: '<i class="fa-solid fa-user"></i>',
      meta: entityType.toUpperCase(),
    };

    // 1) Tipo de entidad (encabezado jerárquico)
    let html = `
      <div class="entity-meta">
        <h5 class="meta-item">${this.helpers.escapeHtml(config.meta)}</h5>
      </div>
    `;

    // 2) Card de identidad
    html += `
      <div class="entity-badge ${entityType}">
        <span class="icon">${config.icon}</span>
        <div>
          <strong class="evento-context-name">
            ${this.helpers.escapeHtml(
      entityName || context.nombre || context.nombre_evento || ""
    )}
          </strong>
          <small>${this.helpers.escapeHtml(config.label)}: ${this.helpers.escapeHtml(String(config.value ?? entityId))}</small>
        </div>
      </div>
    `;

    // 3) Contexto estructural solo para generación
    if (entityType === "generacion") {
      const plan = this.helpers.escapeHtml(planNombre || "Sin plan");
      const ingreso = this.helpers.escapeHtml(periodoIngreso || "Sin periodo");

      html += `
        <div class="context-section" style="margin-top: 1rem;">
          <span class="section-label">Contexto</span>
          <div class="context-info">
            <div class="relation-block">
              <span class="relation-label">Plan de estudio</span>
              <span class="relation-value">${plan}</span>
            </div>
            <div class="relation-block">
              <span class="relation-label">Periodo de ingreso</span>
              <span class="relation-value">${ingreso}</span>
            </div>
          </div>
        </div>
      `;
    }

    container.innerHTML = html;
    // Si el nombre no llegó en el contexto, consultarlo en el catálogo.
    if (entityType === "evento" && !entityName && !context.nombre && !context.nombre_evento) {
      this._loadEventoNombre(container, entityId);
    }
  }

  async _loadEventoNombre(container, eventoId) {
    try {
      const respuesta = await this.api.listarEventosAcademicos();

      if (!respuesta?.success) {
        throw new Error(respuesta?.error || "No se pudieron consultar los eventos.");
      }

      const evento = (respuesta.rows || []).find(
        (item) => Number(item.id) === Number(eventoId)
      );

      const nameElement = container.querySelector(".evento-context-name");

      if (nameElement) {
        nameElement.textContent = evento?.nombre || "Evento académico";
      }
    } catch (error) {
      console.error(
        "[SidebarManager] Error cargando nombre del evento:",
        error
      );
    }
  }
  async renderRelationsPanel(container) {
    if (!container) return;

    this._container = container;

    const { entityType, entityId } = this.stateManager.context || {};
    const periodId = this.stateManager.activePeriod;

    // Los eventos utilizan este espacio para mostrar sus fechas.
    if (entityType === "evento") {
      await this._renderEventoResumen(container, entityId);
      return;
    }

    const relationDefs = {
      docente: [
        {
          key: "ee_asignada",
          label: "Experiencia Educativa",
          fetch: async () => {
            if (!periodId)
              return { value: "Sin periodo seleccionado", empty: true };

            const res = await this.api.obtenerEEDelDocente?.({
              docenteId: entityId,
              periodoId: periodId,
            });

            const ee = res?.data?.[0];

            return ee
              ? { value: ee.nombre || ee.clave_ee, empty: false }
              : { value: "Sin asignar", empty: true };
          },
        },
        {
          key: "tutorados",
          label: "Tutorados",
          fetch: async () => {
            if (!periodId)
              return { value: "Sin periodo seleccionado", empty: true };

            const res = await this.api.obtenerTutorados?.({
              docenteId: entityId,
              periodoId: periodId,
            });

            const count = res?.data?.length || 0;

            return {
              value:
                count > 0
                  ? `${count} alumno${count !== 1 ? "s" : ""}`
                  : "Sin asignar",
              empty: count === 0,
            };
          },
        },
      ],

      ee: [
        {
          key: "docente_asignado",
          label: "Docente Asignado",
          fetch: async () => {
            if (!periodId)
              return { value: "Sin periodo seleccionado", empty: true };

            const res = await this.api.obtenerDocenteDeEE?.({
              eeId: entityId,
              periodoId: periodId,
            });

            const doc = res?.data?.[0];

            return doc
              ? {
                value: `${doc.tratamiento} ${doc.apellido_paterno}`,
                empty: false,
              }
              : { value: "Sin asignar", empty: true };
          },
        },
        {
          key: "alumnos_inscritos",
          label: "Alumnos Inscritos",
          fetch: async () => {
            if (!periodId)
              return { value: "Sin periodo seleccionado", empty: true };

            const res = await this.api.obtenerAlumnosDeEE?.({
              eeId: entityId,
              periodoId: periodId,
            });

            const count = res?.data?.length || 0;

            return {
              value:
                count > 0
                  ? `${count} alumno${count !== 1 ? "s" : ""}`
                  : "Sin inscritos",
              empty: count === 0,
            };
          },
        },
      ],

      alumno: [
        {
          key: "tutor_asignado",
          label: "Tutor Académico",
          fetch: async () => {
            if (!periodId)
              return { value: "Sin periodo seleccionado", empty: true };

            const res = await this.api.obtenerTutorDeAlumno?.({
              alumnoId: entityId,
              periodoId: periodId,
            });

            const tutor = res?.data?.[0];

            return tutor
              ? {
                value: `${tutor.tratamiento} ${tutor.apellido_paterno}`,
                empty: false,
              }
              : { value: "Sin asignar", empty: true };
          },
        },
        {
          key: "ee_inscritas",
          label: "EE Inscritas",
          fetch: async () => {
            if (!periodId)
              return { value: "Sin periodo seleccionado", empty: true };

            const res = await this.api.obtenerEEDeAlumno?.({
              alumnoId: entityId,
              periodoId: periodId,
            });

            const count = res?.data?.length || 0;

            return {
              value:
                count > 0
                  ? `${count} materia${count !== 1 ? "s" : ""}`
                  : "Sin inscritas",
              empty: count === 0,
            };
          },
        },
      ],
    };

    const relations = relationDefs[entityType] || [];

    container.innerHTML = `
      <div class="sidebar-relations-panel">
        <div class="relations-panel-title">Relaciones Actuales</div>
        <div id="relations-list">
          ${relations
        .map(
          (rel) => `
            <div class="relation-block" data-relation="${rel.key}">
              <div class="relation-label">${rel.label}</div>
              <div class="relation-value loading">Cargando...</div>
            </div>
          `,
        )
        .join("")}
        </div>
      </div>
    `;

    relations.forEach(async (rel) => {
      try {
        const data = await rel.fetch();

        const valueEl = container.querySelector(
          `[data-relation="${rel.key}"] .relation-value`,
        );

        if (valueEl) {
          valueEl.textContent = data.value;
          valueEl.classList.toggle("empty", data.empty);
        }
      } catch (error) {
        console.warn(`Error cargando ${rel.key}:`, error);

        const valueEl = container.querySelector(
          `[data-relation="${rel.key}"] .relation-value`,
        );

        if (valueEl) {
          valueEl.textContent = "Error";
          valueEl.classList.add("empty");
        }
      }
    });
  }

  async _renderEventoResumen(container, entityId) {
    try {
      const res = await this.api.listarEventosAcademicos();
      const eventos = res?.rows || res?.data || [];

      const evento = eventos.find(
        (item) => String(item.id) === String(entityId)
      );

      if (!evento) {
        container.innerHTML = "";
        return;
      }

      const formatearFecha = (fecha) => {
        if (!fecha) return "No definida";

        const [year, month, day] = fecha.split("-");
        return `${day}/${month}/${year}`;
      };

      container.innerHTML = `
      <div class="sidebar-relations-panel event-summary-panel">
        <div class="event-dates-list">
          <div class="event-date-block">
            <span class="event-date-label">Fecha de inicio</span>
            <span class="event-date-value">
              ${formatearFecha(evento.fecha_inicio)}
            </span>
          </div>

          <div class="event-date-block">
            <span class="event-date-label">Fecha de fin</span>
            <span class="event-date-value">
              ${formatearFecha(evento.fecha_fin)}
            </span>
          </div>
        </div>
      </div>
    `;
    } catch (error) {
      console.error("Error cargando resumen del evento:", error);
      container.innerHTML = "";
    }
  }

  cleanup() {
    if (this._abortController) {
      this._abortController.abort();
      this._abortController = null;
    }
    if (this._periodOutsideClick) {
      document.removeEventListener("click", this._periodOutsideClick);
      this._periodOutsideClick = null;
    }

    this._periodSelector = null;

    this._container = null;
  }
}
