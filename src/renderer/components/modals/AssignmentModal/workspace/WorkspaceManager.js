// src/renderer/components/modals/AssignmentModal/workspace/WorkspaceManager.js

import { PeriodAdhesionCard } from "./PeriodAdhesionCard.js";
import { TAB_CONFIGS } from "../config/TabConfig.js";
import { ConsultRenderer } from "../relations/consult/ConsultRenderer.js";
import { SearchableSelect } from "../../../common/SearchableSelect.js";

export class WorkspaceManager {
  constructor({ api, stateManager, toast, confirm, uiLoader }) {
    this.api = api;
    this.stateManager = stateManager;
    this.toast = toast;
    this.confirm = confirm;
    this.uiLoader = uiLoader;

    this._renderers = new Map();
    this._components = new Map();
    this._searchableSelects = new Map();
    this._abortController = null;
    this._workspaceContent = null;
    this._activeOption = null;
    this._viewsInitialized = { gestionar: false, consultar: false };
    this._listenersInitialized = false;

    this._lastKnownPeriodId = null;
    this._initComponents();
  }

  get _currentPeriodId() {
    return this.stateManager.activePeriod || this._lastKnownPeriodId || null;
  }

  _initComponents() {
    this.periodAdhesion = new PeriodAdhesionCard({
      api: this.api,
      stateManager: this.stateManager,
      toast: this.toast,
      confirm: this.confirm,
    });
    this._components.set("adhesion", this.periodAdhesion);
  }

  registerRenderer(relationType, rendererInstance) {
    this._renderers.set(relationType, rendererInstance);
    this._components.set(relationType, rendererInstance);
  }

  async render(container) {
    if (!container) return;
    this._workspaceContent = container;

    // 1. Generar los tabs correctos según el contexto (ALUMNO, EE o DOCENTE)
    await this._generateTabs();
    // 2. Renderizar la vista de gestionar
    await this._ensureGestionarView();
    // 3. Renderizar el estado de los tabs (overlay, etc.)
    await this._renderOptionTabs();
    // 4. Configurar los listeners de clic en los tabs
    await this._setupOptionTabs();
  }

  async switchView(tabId) {
    if (!this._workspaceContent) return;
    if (this.stateManager.activeTab === tabId) return;

    this.stateManager.setActiveTab(tabId);

    if (tabId === "gestionar") {
      await this._showGestionarView();
    } else if (tabId === "consultar") {
      await this._showConsultView();
    }
  }

  async _showGestionarView() {
    const gestionarView =
      this._workspaceContent.querySelector("#view-gestionar");
    const adhesionSection = this._workspaceContent.querySelector(
      ".section-period-adhesion",
    );
    const consultSection = this._workspaceContent.querySelector(
      ".section-consult-view",
    );

    if (gestionarView) gestionarView.style.display = "";
    if (adhesionSection) adhesionSection.style.display = "";
    if (consultSection) consultSection.style.display = "none";

    await this._renderOptionTabs();
  }


  async _showConsultView() {
    const gestionarView =
      this._workspaceContent.querySelector("#view-gestionar");
    const adhesionSection = this._workspaceContent.querySelector(
      ".section-period-adhesion",
    );
    const consultSection = this._workspaceContent.querySelector(
      ".section-consult-view",
    );

    if (gestionarView) gestionarView.style.display = "none";
    if (adhesionSection) adhesionSection.style.display = "none";

    if (!consultSection) {
      await this._createConsultSection();
    } else {
      consultSection.style.display = "block";
      const consultRenderer = this._components.get("consult");
      if (consultRenderer && !this.stateManager.isCacheValid("consult")) {
        await consultRenderer.render();
      }
    }
  }

  async _generateTabs() {
    const { entityType } = this.stateManager.context || {};

    // Obtener la configuración según el contexto (docente, alumno o ee)
    this._tabsConfig = TAB_CONFIGS[entityType] || TAB_CONFIGS.docente;

    const tabsContainer = this._workspaceContent.querySelector("#option-tabs");
    if (!tabsContainer) return;

    // Generar los botones de los tabs dinámicamente
    tabsContainer.innerHTML = this._tabsConfig
      .map(
        (tab, index) => `
      <button class="option-tab-btn ${index === 0 ? "active" : ""}" data-option="${tab.key}">
        <i class="fa-solid ${tab.icon}"></i> ${tab.label}
      </button>
    `,
      )
      .join("");

    // Establecer la primera opción como la activa por defecto
    this._activeOption = this._tabsConfig[0]?.key || "ee_asignadas";
  }

  async _renderActiveOptionContent() {
    if (!this._workspaceContent) return;

    const contentContainer =
      this._workspaceContent.querySelector("#option-content");
    if (!contentContainer) return;

    const { entityType, entityId } = this.stateManager.context || {};
    const periodId = this._currentPeriodId;

    console.log("[DEBUG] _renderActiveOptionContent - periodId:", periodId);

    // Determinar si la tab activa requiere periodo
    const tabConfig = this._tabsConfig?.find(
      (t) => t.key === this._activeOption,
    );
    const requiresPeriod = tabConfig?.requiresPeriod !== false;

    // Solo exigir periodo si la tab lo requiere
    if (requiresPeriod && !periodId) {
      contentContainer.innerHTML =
        '<p class="empty-text" style="text-align: center; padding: 2rem; color: var(--text-muted);">Seleccione un periodo para gestionar relaciones</p>';
      return;
    }

    // Si YA hay periodo (o no se requiere), eliminar el mensaje de vacío si existe
    const emptyMsg = contentContainer.querySelector(".empty-text");
    if (emptyMsg) {
      emptyMsg.remove();
    }

    const renderer = this._renderers.get(this._activeOption);
    if (!renderer) {
      contentContainer.innerHTML =
        '<p class="error-text">Renderer no encontrado</p>';
      return;
    }

    const cardConfig = this._getCardConfig(this._activeOption, entityId);
    const cardRefs = this._createOrUpdateCard(contentContainer, cardConfig);

    // Clave de caché normalizada: sin periodo usa 'sinperiodo'
    const periodSuffix = requiresPeriod ? periodId : "sinperiodo";
    const cacheKey = `${this._activeOption}_${entityId}_${periodSuffix}`;

    if (!this.stateManager.isCacheValid(cacheKey)) {
      console.log(`[${this._activeOption}] Cache inválido, renderizando...`);
      await renderer.render(
        { entityType, entityId },
        requiresPeriod ? periodId : null,
        cardRefs,
      );
    } else {
      console.log(`[${this._activeOption}] Cache válido, no se re-renderiza`);
    }
  }

  _createOrUpdateCard(container, config) {
    let card = container.querySelector(
      `.option-card[data-option="${config.selectId}"]`,
    );

    if (!card) {
      const controlsHTML = config.readOnly
        ? ""
        : `
        <div class="assignment-controls">
          <div class="select-wrapper">
            <label class="form-label">Asignar nuevo ${config.title.toLowerCase()}</label>
            <select id="${config.selectId}" class="form-select">
              <option value="">Cargando...</option>
            </select>
          </div>
          ${config.requiresAssignmentDate
          ? `
              <div class="assignment-date-row">
                <div class="form-group">
                  <label class="form-label" for="${config.dateInputId}">Fecha de asignación</label>
                  <input type="date" id="${config.dateInputId}" class="form-input" required>
                </div>
                <button class="btn btn-primary" data-action="assign">
                  <i class="fa-solid fa-plus"></i> Asignar
                </button>
              </div>
            `
          : `
              <div class="btn-wrapper">
                <button class="btn btn-primary" data-action="assign">
                  <i class="fa-solid fa-plus"></i> Asignar
                </button>
              </div>
            `
        }
        </div>`;

      const actionsTh = config.readOnly
        ? ""
        : `<th style="width: 60px; text-align: center;">Acciones</th>`;

      const temp = document.createElement("div");
      temp.innerHTML = `
      <div class="option-card" data-option="${config.selectId}" style="display: none;">
        ${controlsHTML}
        <div class="assigned-list-header">
          <h5><i class="fa-solid fa-${config.icon}"></i> ${config.listHeader}</h5>
          <span class="badge badge-counter" id="${config.counterId}">0</span>
        </div>
        <div class="table-container">
          <table class="relations-table" id="${config.listId}-table">
            <thead>
              <tr>
                ${config.columns
          .map(
            (col) => `
                  <th style="width: ${col.width}; text-align: ${col.align || "left"};">${col.label.replace(/\n/g, "<br>")}</th>
                `,
          )
          .join("")}
                ${actionsTh}
              </tr>
            </thead>
            <tbody id="${config.listId}">
              <!-- Items se insertan aquí -->
            </tbody>
          </table>
        </div>
      </div>
    `;
      card = temp.firstElementChild;
      container.appendChild(card);
    }

    container.querySelectorAll(".option-card").forEach((c) => {
      c.style.display = c === card ? "block" : "none";
    });

    const select = card.querySelector(`#${config.selectId}`);

    if (select && !this._searchableSelects.has(select)) {
      const searchableSelect = new SearchableSelect(select, {
        placeholder: "Buscar...",
      });

      this._searchableSelects.set(select, searchableSelect);
    }

    return {
      card,
      select,
      dateInput: card.querySelector(`#${config.dateInputId}`),
      assignButton: card.querySelector('[data-action="assign"]'),
      counter: card.querySelector(`#${config.counterId}`),
      listContainer: card.querySelector(`#${config.listId}`),
      body: card,
    };
  }

  _getCardConfig(optionType, entityId) {
    const { entityType } = this.stateManager.context || {};
    const tabConfig = TAB_CONFIGS[entityType]?.find(
      (t) => t.key === optionType,
    );

    if (!tabConfig) {
      return {
        title: "Elementos",
        icon: "list",
        selectId: `select-${optionType}-${entityId}`,
        listId: `assigned-${optionType}-list-${entityId}`,
        counterId: `counter-${optionType}-${entityId}`,
        columns: [],
        removeBtnText: "Eliminar",
        singleItem: false,
        allowEditRelation: false,
        readOnly: false,
        listHeader: "Elementos asignados",
      };
    }

    return {
      title: tabConfig.title,
      icon: tabConfig.icon,
      selectId: `select-${optionType}-${entityId}`,
      listId: `assigned-${optionType}-list-${entityId}`,
      counterId: `counter-${optionType}-${entityId}`,
      columns: tabConfig.columns,
      removeBtnText: tabConfig.removeBtnText,
      singleItem: tabConfig.singleItem || false,
      allowEditRelation: tabConfig.allowEditRelation || false,
      readOnly: tabConfig.readOnly || false,
      requiresAssignmentDate: tabConfig.requiresAssignmentDate || false,
      dateInputId: `date-${optionType}-${entityId}`,
      listHeader: tabConfig.listHeader || `${tabConfig.title} asignados`,
    };
  }

  async _createConsultSection() {
    const consultSection = document.createElement("div");
    consultSection.className = "workspace-section section-consult-view";
    consultSection.style.display = "block";

    // El contenedor donde ConsultRenderer inyectará la tabla
    consultSection.innerHTML = `<div id="historial-container"></div>`;

    this._workspaceContent.appendChild(consultSection);

    const consultRenderer = new ConsultRenderer({
      api: this.api,
      stateManager: this.stateManager,
      container: consultSection.querySelector("#historial-container"),
    });

    this._components.set("consult", consultRenderer);
    await consultRenderer.render();
  }

  async _ensureGestionarView() {
    if (this._viewsInitialized.gestionar) return;

    const firstTab = this._tabsConfig?.[0];
    const requiresPeriod = firstTab?.requiresPeriod !== false;

    if (requiresPeriod) {
      await this.periodAdhesion.render(this._workspaceContent);
    }

    this._viewsInitialized.gestionar = true;
  }

  async _setupOptionTabs() {
    if (this._listenersInitialized || !this._workspaceContent) return;

    const tabsContainer = this._workspaceContent.querySelector("#option-tabs");
    if (!tabsContainer) return;

    this._listenersInitialized = true;

    tabsContainer.addEventListener("click", (e) => {
      const btn = e.target.closest(".option-tab-btn");
      if (!btn) return;

      tabsContainer
        .querySelectorAll(".option-tab-btn")
        .forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");

      this._activeOption = btn.dataset.option;

      this._renderActiveOptionContent();
    });
  }

  async _renderOptionTabs() {
    if (!this._workspaceContent) return;

    const tabsContainer = this._workspaceContent.querySelector("#option-tabs");
    const contentContainer =
      this._workspaceContent.querySelector("#option-content");
    const overlay = document.getElementById("relations-overlay");

    if (!tabsContainer || !overlay) return;

    const periodId = this._currentPeriodId;
    const { entityType, entityId } = this.stateManager.context || {};

    console.log(
      "[DEBUG] _renderOptionTabs - Periodo:",
      periodId,
      "Entidad:",
      entityType,
      entityId,
    );

    // Determinar si la tab activa requiere periodo
    const tabConfig = this._tabsConfig?.find(
      (t) => t.key === this._activeOption,
    );
    const requiresPeriod = tabConfig?.requiresPeriod !== false;

    // Si la tab NO requiere periodo, saltar todas las validaciones de periodo
    if (!requiresPeriod) {
      console.log("[DEBUG] Tab no requiere periodo, habilitando directamente");
      tabsContainer.style.display = "flex";
      tabsContainer.classList.remove("blurred");
      if (contentContainer) {
        contentContainer.style.display = "block";
        contentContainer.classList.remove("blurred");
      }
      overlay.classList.add("hidden");
      await this._renderActiveOptionContent();
      return;
    }

    // Caso 1: Sin periodo (solo si la tab lo requiere)
    if (!periodId) {
      tabsContainer.style.display = "flex";
      tabsContainer.classList.add("blurred");
      if (contentContainer) {
        contentContainer.style.display = "block";
        contentContainer.classList.add("blurred");
      }

      this._updateOverlayContent(overlay, {
        icon: "fa-circle-info",
        title: "Periodo no detectado",
        message:
          "Seleccione un periodo en el buscador para habilitar las herramientas de asignación",
        showButton: false,
      });

      overlay.classList.remove("hidden");
      console.log("[DEBUG] Caso 1: Sin periodo seleccionado");
      return;
    }

    // Caso 2: Verificar si la entidad pertenece al periodo
    const belongsToPeriod = await this._checkEntityBelongsToPeriod(
      entityType,
      entityId,
      periodId,
    );

    if (!belongsToPeriod) {
      console.log("[DEBUG] Caso 2: Entidad NO pertenece al periodo");

      this._updateOverlayContent(overlay, {
        icon: "fa-circle-exclamation",
        title: `${this._getEntityLabel()} no pertenece al periodo seleccionado.`,
        message: `¿Desea asignarlo?`,
        showButton: true,
        buttonText: "Asociar al periodo",
        buttonAction: () => this._handleAddToPeriod(periodId),
      });

      overlay.classList.remove("hidden");

      tabsContainer.style.display = "flex";
      tabsContainer.classList.add("blurred");
      if (contentContainer) {
        contentContainer.style.display = "block";
        contentContainer.classList.add("blurred");
      }

      return;
    }

    // Caso 3: Todo OK - habilitar
    console.log("[DEBUG] Caso 3: Todo OK, habilitando workspace");

    tabsContainer.style.display = "flex";
    tabsContainer.classList.remove("blurred");
    if (contentContainer) {
      contentContainer.style.display = "block";
      contentContainer.classList.remove("blurred");
    }

    overlay.classList.add("hidden");

    await this._renderActiveOptionContent();
  }

  _updateOverlayContent(overlay, config) {
    const overlayContent = overlay.querySelector(".overlay-content");
    if (!overlayContent) return;

    let html = `
      <i class="fa-solid ${config.icon}"></i>
      <p style="font-weight: 600; margin-bottom: 0.5rem;">${config.title}</p>
      <p style="margin: 0 0 1rem 0; opacity: 0.9;">${config.message}</p>
    `;

    if (config.showButton) {
      html += `
        <button class="btn btn-primary" id="overlay-action-btn" style="margin-top: 0.5rem;">
          <i class="fa-solid fa-plus"></i> ${config.buttonText}
        </button>
      `;
    }

    overlayContent.innerHTML = html;

    if (config.showButton && config.buttonAction) {
      const btn = overlayContent.querySelector("#overlay-action-btn");
      btn?.addEventListener("click", () => config.buttonAction());
    }
  }

  async _checkEntityBelongsToPeriod(entityType, entityId, periodId) {
    try {
      const res = await this.api.obtenerPeriodosDeEntidad({
        entityType,
        entityId,
      });
      const periods = res?.success ? res.data : [];

      // DEBUG: Ver qué devuelve la API
      console.log("[DEBUG] Periodos de la entidad:", periods);
      console.log("[DEBUG] Periodo seleccionado:", periodId, typeof periodId);

      // Usar comparación laxa (==) porque los IDs pueden ser string o number
      const belongs = periods.some((p) => p.id == periodId);

      console.log("[DEBUG] ¿Pertenece al periodo?", belongs);

      return belongs;
    } catch (error) {
      console.error("Error verificando pertenencia:", error);
      return false;
    }
  }

  _getEntityLabel() {
    const { entityType } = this.stateManager.context || {};
    const labels = {
      docente: "docente",
      alumno: "alumno",
      ee: "experiencia educativa",
      generacion: "generación",
    };
    return labels[entityType] || "entidad";
  }

  async _handleAddToPeriod(periodId) {
    const { entityType, entityId } = this.stateManager.context || {};

    try {
      const res = await this.api.agregarEntidadAPeriodo({
        entityType,
        entityId,
        periodId,
      });

      if (!res?.success) throw new Error(res?.error || "Error al agregar");

      if (entityType === "docente") {
        window.dispatchEvent(
          new CustomEvent("gestao:tutorial:hito", {
            detail: { id: "periodo-docente-asociado" },
          }),
        );
      }

      this.toast.success("Entidad asociada al periodo correctamente");

      // Invalidar TODO el caché para forzar re-verificación
      this.stateManager.invalidateAll();

      // Re-renderizar tabs para actualizar overlay
      await this._renderOptionTabs();

      // Actualizar sidebar
      if (this.sidebarManager) {
        await this.sidebarManager.renderRelationsPanel(
          document.getElementById("sidebar-relations-panel"),
        );
      }
    } catch (error) {
      console.error("Error agregando al periodo:", error);
      this.toast.error(`Error: ${error.message}`);
    }
  }

  async refresh(relationType = null) {
    await this._renderOptionTabs();

    if (!relationType) {
      this.stateManager.invalidateAll();

      for (const [type, renderer] of this._renderers) {
        await renderer.refresh();
        this.stateManager.setCache(type, true);
      }
    } else {
      this.stateManager.invalidate(relationType);
      const renderer = this._renderers.get(relationType);
      if (renderer) {
        await renderer.refresh();
        this.stateManager.setCache(relationType, true);
      }
    }
  }

  invalidate(module) {
    this.stateManager.invalidate(module);
  }

  invalidateModules(modules) {
    this.stateManager.invalidateModules(modules);
  }

  cleanup() {
    if (this._abortController) {
      this._abortController.abort();
      this._abortController = null;
    }
    for (const searchableSelect of this._searchableSelects.values()) {
      searchableSelect.destroy();
    }

    this._searchableSelects.clear();
    this.periodAdhesion.cleanup();

    for (const [type, renderer] of this._renderers) {
      renderer.destroy();
    }

    const consultSection = this._workspaceContent?.querySelector(
      ".section-consult-view",
    );
    if (consultSection) consultSection.remove();

    this._viewsInitialized = { gestionar: false, consultar: false };
    this._listenersInitialized = false;
  }
}
