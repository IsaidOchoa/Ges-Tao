// src/renderer/modules/EmisionModule.js
/**
 * @description Gestiona la interfaz y lógica para la generación de constancias docentes
 * @version 2.4.0 (Con soporte para Tesis: DDT, DJG, PS)
 */

import { Toast } from "../components/common/Toast.js";
import { FirmanteModule } from "./FirmanteModule.js";

export class EmisionModule {
  constructor() {
    this.datosMaestros = {
      tipos: [],
      programas: [],
      periodos: [],
      docentes: [],
      firmantes: [],
      ee: [],
    };

    this.contexto = {
      tipo: null,
      programa: null,
      periodo: null,
      docente: null,
    };

    this.datosAutoCargados = {
      ee: [],
      fecha: new Date(),
      firmas: [],
      tesis: [],
    };

    this.configuracionPanelDerecho = {
      rutaGuardado: null,
      recordarRuta: true,
      logotipoUrl: null,
      logotipoRecursoId: null,
      textosEditables: {
        saludo: "A quien corresponda,",
        mencion_final:
          "Para los fines que al interesado convenga se extiende la presente",
      },
      textosOriginales: {
        saludo: "A quien corresponda,",
        mencion_final:
          "Para los fines que al interesado convenga se extiende la presente",
      },
      panelColapsado: false,
      rutaResumen: "",
    };

    this.periodosAsignadosDocente = [];
    this.periodosIncluidos = new Set();

    // Periodos derivados de las tesis del docente seleccionado.
    this.periodosTesisDocente = [];
    this._periodosTesisRequestId = 0;

    // Estado para selección y filtrado de tesis.
    this.tesisAsignadasDocente = [];
    this.tesisSeleccionadaId = null;
    this.filtroRolTesis = "todos";

    // Permite descartar respuestas de consultas anteriores.
    this._tesisRequestId = 0;
    this.firmanteModule = new FirmanteModule();
    this._listenersCleanup = [];
    this._previewDebounceTimer = null;
    this._firmaSlotIdCounter = 0;
    this._isGenerando = false;
    this._pageW = 816;
    this._pageH = 1056;
    this._userZoom = 1;
    this._baseFitZoom = 1;
    this._resizeTimer = null;
    this._previewBgColor = "#ffffff";
  }

  async init() {
    this._limpiarToastsResiduales();

    if (!this._verificarElementosCriticos()) {
      Toast.error(
        "Error de inicialización: elementos del formulario no encontrados",
        8000,
      );
      console.error(
        "[EmisionModule] DOM incompleto. Verificar HTML de la vista.",
      );
      return;
    }

    try {
      await this.cargarDatosIniciales();
      this.configurarFormulario();
      this._baseFitZoom = this._calcularZoomAjuste();
      await this.configurarPanelDerecho();
      this.establecerFechaDefault();
      this.actualizarPreview();
      this._restaurarEstadoPanel();
      await this.firmanteModule.init();

      window.emisionModuleInstance = this;

      if (process?.env?.NODE_ENV === "development") {
        console.log("EmisionModule inicializado correctamente");
      }
    } catch (err) {
      console.error("Error crítico en init():", err);
      Toast.error("No se pudo cargar el módulo de emisión", 10000);
    }
  }

  _limpiarToastsResiduales() {
    if (typeof Toast?.clear === "function") {
      Toast.clear();
      return;
    }

    const selectoresToast = [
      ".toast-container",
      ".toast-wrapper",
      "[data-component='toast']",
      ".notification-area",
    ];

    selectoresToast.forEach((selector) => {
      document.querySelectorAll(selector).forEach((el) => {
        if (el.animate) {
          el.animate([{ opacity: 1 }, { opacity: 0 }], {
            duration: 200,
            easing: "ease-out",
          }).onfinish = () => el.remove();
        } else {
          el.remove();
        }
      });
    });
  }

  _verificarElementosCriticos() {
    const elementosRequeridos = [
      "form-constancia",
      "tipo-search",
      "tipo-dropdown",
      "sel-programa",
      "docente-search",
      "docente-dropdown",
      "periodo-search",
      "periodo-dropdown",
      "input-fecha-emision",
      "preview-frame",
      "preview-placeholder",
      "btn-generar",
      "btn-limpiar",
      "panel-derecho",
      "btn-toggle-panel-derecho",
    ];

    return elementosRequeridos.every((id) => {
      const existe = document.getElementById(id) !== null;
      if (!existe && process?.env?.NODE_ENV === "development") {
        console.warn(`[EmisionModule] Elemento #${id} no encontrado en el DOM`);
      }
      return existe;
    });
  }

  async cargarDatosIniciales() {
    try {
      if (!window.electronAPI?.obtenerDatosConstancia) {
        throw new Error(
          "API 'obtenerDatosConstancia' no disponible. Verificar preload.js",
        );
      }

      const resp = await window.electronAPI.obtenerDatosConstancia();

      if (!resp?.success) {
        throw new Error(resp?.error || "Respuesta inválida del servidor");
      }

      const data = resp.data || {};

      this.datosMaestros = {
        tipos: Array.isArray(data.tipos) ? data.tipos : [],
        programas: Array.isArray(data.programas) ? data.programas : [],
        periodos: Array.isArray(data.periodos) ? data.periodos : [],
        docentes: Array.isArray(data.docentes) ? data.docentes : [],
        firmantes: Array.isArray(data.firmantes) ? data.firmantes : [],
        ee: Array.isArray(data.ee) ? data.ee : [],
      };

      this.llenarSelectores();
    } catch (err) {
      console.error("[EmisionModule] Error en cargarDatosIniciales:", {
        message: err.message,
        stack: err.stack,
        timestamp: new Date().toISOString(),
      });

      Toast.error(
        "Error al cargar catálogos. Verifique su conexión o contacte a soporte.",
        8000,
      );
      this._deshabilitarFormulario(true);
    }
  }

  async _reloadPeriodosDocente() {
    if (!this.contexto.docente) return;
    await this.cargarPeriodosDocente();
    this.renderControlPeriodos();
    this._updatePeriodosUI();
  }

  async cargarPeriodosDocente() {
    if (!this.contexto.docente) {
      this.periodosAsignadosDocente = [];
      return;
    }

    const resp = await window.electronAPI.obtenerPeriodosConAsignacion({
      docenteId: Number(this.contexto.docente),
    });

    if (!resp?.success) {
      throw new Error(
        resp?.error || "No se pudieron recuperar los periodos del docente."
      );
    }

    this.periodosAsignadosDocente = Array.isArray(resp.data)
      ? resp.data
      : [];
  }

  async cargarPeriodosTesisDocente() {
    if (!this.contexto.docente) {
      this.periodosTesisDocente = [];
      return false;
    }

    const tipo = this.datosMaestros.tipos.find(
      (t) => String(t.id) === String(this.contexto.tipo)
    );

    const config = this._configuracionTipo(tipo?.clave);

    if (!config.roles?.length) {
      this.periodosTesisDocente = [];
      return false;
    }

    const requestId = ++this._periodosTesisRequestId;
    const docenteId = Number(this.contexto.docente);

    const resp = await window.electronAPI.obtenerPeriodosTesisDocente({
      docenteId,
      roles: config.roles,
    });

    // Ignorar respuestas de un docente o consulta anterior.
    if (
      requestId !== this._periodosTesisRequestId ||
      String(this.contexto.docente) !== String(docenteId)
    ) {
      return false;
    }

    if (!resp?.success) {
      throw new Error(
        resp?.error || "No se pudieron recuperar los periodos del trabajo recepcional."
      );
    }

    this.periodosTesisDocente = Array.isArray(resp.data)
      ? resp.data
      : [];

    // Conservar el periodo solo si sigue estando disponible.
    const periodoValido = this.periodosTesisDocente.some(
      (p) => String(p.id) === String(this.contexto.periodo)
    );

    if (this.contexto.periodo && !periodoValido) {
      this.contexto.periodo = null;

      const periodoSearch = document.getElementById("periodo-search");
      if (periodoSearch) periodoSearch.value = "";
    }

    return true;
  }

  _configuracionTipo(clave) {
    const configuraciones = {
      EE: {
        periodo: "multiple",
        alumno: "ninguno",
      },
      EVENA: {
        periodo: "ninguno",
        alumno: "ninguno",
      },
      TUTO: {
        periodo: "ninguno",
        alumno: "ninguno",
      },
      DTUTO: {
        periodo: "ninguno",
        alumno: "unico",
      },
      PSINO: {
        periodo: "unico",
        alumno: "unico",
        roles: ["presidente", "secretario", "vocal"],
      },
      DTE: {
        periodo: "unico",
        alumno: "unico",
        roles: ["director", "codirector"],
      },
      DDTE: {
        periodo: "unico",
        alumno: "unico",
        roles: ["director", "codirector"],
      },
      DJURA: {
        periodo: "unico",
        alumno: "unico",
        roles: ["presidente", "secretario", "vocal"],
      },
    };

    // Primero se consulta la configuración explícita.
    const configuracion = configuraciones[clave];

    if (configuracion) {
      return configuracion;
    }

    // Compatibilidad temporal con los tipos todavía no configurados.
    const tipoActual = this.datosMaestros.tipos.find(
      (t) => t.clave === clave
    );

    return {
      periodo: tipoActual?.requiere_periodo
        ? "unico"
        : "ninguno",
      alumno: "ninguno",
    };
  }

  _deshabilitarFormulario(deshabilitar) {
    [
      "tipo-search",
      "sel-programa",
      "periodo-search",
      "docente-search",
      "sel-ee",
    ].forEach((id) => {
      const el = document.getElementById(id);
      if (el) el.disabled = deshabilitar;
    });

    const btn = document.getElementById("btn-generar");
    if (btn) btn.disabled = deshabilitar;
  }

  llenarSelectores() {
    const fill = (id, items, defaultTxt, valKey = "id", txtFn = null) => {
      const sel = document.getElementById(id);
      if (!sel) return;

      sel.innerHTML = `<option value="">${defaultTxt}</option>`;

      if (!Array.isArray(items) || items.length === 0) {
        sel.disabled = true;
        return;
      }

      const fragment = document.createDocumentFragment();

      items.forEach((item) => {
        const opt = document.createElement("option");
        opt.value = item[valKey] ?? "";
        opt.textContent =
          typeof txtFn === "function"
            ? txtFn(item)
            : item.nombre || item.clave || String(item[valKey] ?? "");

        fragment.appendChild(opt);
      });

      sel.appendChild(fragment);
      sel.disabled = false;
    };

    fill(
      "sel-programa",
      this.datosMaestros.programas,
      "Seleccione un programa...",
      "id",
      (i) => i.nombre
    );

    // Los buscadores utilizan directamente los datos ya cargados.
    this._renderDocenteDropdown();
    this._cerrarDocenteDropdown();
    this._restaurarOpcionesPeriodoGeneral();

    const docenteSearch = document.getElementById("docente-search");
    const periodoSearch = document.getElementById("periodo-search");

    if (docenteSearch) {
      docenteSearch.disabled = this.datosMaestros.docentes.length === 0;
    }

    if (periodoSearch) {
      periodoSearch.disabled = true;
    }
  }

  _renderDocenteDropdown(query = "") {
    const dropdown = document.getElementById("docente-dropdown");
    if (!dropdown) return;

    dropdown.innerHTML = "";

    const texto = String(query).trim().toLowerCase();

    const docentes = this.datosMaestros.docentes.filter((docente) => {
      const nombre = [
        docente.apellido_paterno,
        docente.apellido_materno,
        docente.nombres,
        docente.codigo,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();

      return nombre.includes(texto);
    });

    if (!docentes.length) {
      const vacio = document.createElement("div");
      vacio.className = "dd-item";
      vacio.textContent = "No se encontraron docentes.";
      dropdown.appendChild(vacio);
    } else {
      docentes.forEach((docente) => {
        const opcion = document.createElement("div");
        opcion.className = "dd-item";

        const apellido = [
          docente.apellido_paterno,
          docente.apellido_materno,
        ]
          .filter(Boolean)
          .join(" ");

        const nombre = [apellido, docente.nombres]
          .filter(Boolean)
          .join(", ");

        const codigo = docente.codigo
          ? `(${docente.codigo})`
          : "";

        opcion.textContent = `${nombre} ${codigo}`.trim();

        opcion.addEventListener("mousedown", (e) => {
          e.preventDefault();
          void this._seleccionarDocente(docente.id);
        });

        dropdown.appendChild(opcion);
      });
    }

    dropdown.classList.remove("hidden");
  }

  _renderPeriodoDropdown(query = "") {
    const dropdown = document.getElementById("periodo-dropdown");
    if (!dropdown) return;

    dropdown.innerHTML = "";

    const tipo = this.datosMaestros.tipos.find(
      (t) => String(t.id) === String(this.contexto.tipo)
    );

    const config = this._configuracionTipo(tipo?.clave);

    const periodos = config.roles
      ? this.periodosTesisDocente
      : this.datosMaestros.periodos;

    const texto = String(query).trim().toLowerCase();

    const filtrados = periodos.filter((periodo) => {
      const contenido = [
        periodo.clave,
        periodo.descripcion,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();

      return contenido.includes(texto);
    });

    if (!filtrados.length) {
      const vacio = document.createElement("div");
      vacio.className = "dd-item";
      vacio.textContent = "No se encontraron periodos.";
      dropdown.appendChild(vacio);
    } else {
      filtrados.forEach((periodo) => {
        const opcion = document.createElement("div");
        opcion.className = "dd-item";
        opcion.textContent = periodo.descripcion || "";
        opcion.addEventListener("mousedown", (e) => {
          e.preventDefault();
          this._seleccionarPeriodo(periodo.id);
        });

        dropdown.appendChild(opcion);
      });
    }

    dropdown.classList.remove("hidden");
  }

  _cerrarPeriodoDropdown() {
    document.getElementById("periodo-dropdown")?.classList.add("hidden");
  }

  _seleccionarPeriodo(id) {
    const tipo = this.datosMaestros.tipos.find(
      (t) => String(t.id) === String(this.contexto.tipo)
    );

    const config = this._configuracionTipo(tipo?.clave);

    const periodos = config.roles
      ? this.periodosTesisDocente
      : this.datosMaestros.periodos;

    const periodo = periodos.find(
      (p) => String(p.id) === String(id)
    );

    this.contexto.periodo = periodo ? String(periodo.id) : null;
    if (this.contexto.periodo) {
      this._emitirHitoTutorial("periodo-emision-seleccionado");
    }
    const search = document.getElementById("periodo-search");

    if (search) {
      search.value = periodo?.descripcion || "";
    }

    this._cerrarPeriodoDropdown();

    this.actualizarContexto();
    void this.sincronizarDatosContexto();
  }

  _cerrarDocenteDropdown() {
    document.getElementById("docente-dropdown")?.classList.add("hidden");
  }

  async _seleccionarDocente(id) {
    const docente = this.datosMaestros.docentes.find(
      (d) => String(d.id) === String(id)
    );

    this.contexto.docente = docente ? String(docente.id) : null;
    if (this.contexto.docente) {
      this._emitirHitoTutorial("docente-emision-seleccionado");
    }

    const search = document.getElementById("docente-search");

    if (search) {
      if (docente) {
        const apellido = [
          docente.apellido_paterno,
          docente.apellido_materno,
        ]
          .filter(Boolean)
          .join(" ");

        const nombre = [apellido, docente.nombres]
          .filter(Boolean)
          .join(", ");

        const codigo = docente.codigo
          ? `(${docente.codigo})`
          : "";

        search.value = `${nombre} ${codigo}`.trim();
      } else {
        search.value = "";
      }
    }

    this._cerrarDocenteDropdown();

    this._limpiarDatosEspecificos();

    // Invalida consultas anteriores de tesis.
    this._tesisRequestId++;

    this.renderControlPeriodos();

    if (!this.contexto.docente) {
      this.periodosTesisDocente = [];
      this._periodosTesisRequestId++;
      this.periodosAsignadosDocente = [];
      this.tesisAsignadasDocente = [];

      this.actualizarPreview();
      return;
    }

    await this.sincronizarDatosContexto();
  }

  configurarFormulario() {
    this._limpiarListenersPrevios();

    const bindWithCleanup = (id, event, handler) => {
      const el = document.getElementById(id);
      if (!el) return;

      el.addEventListener(event, handler);
      this._listenersCleanup.push(() => {
        el.removeEventListener(event, handler);
      });
    };

    const swatches = document.getElementById("bg-swatches");
    if (swatches) {
      bindWithCleanup("bg-swatches", "click", (e) => {
        const btn = e.target.closest(".bg-swatch");
        if (!btn) return;
        swatches
          .querySelectorAll(".bg-swatch")
          .forEach((b) => b.classList.remove("active"));
        btn.classList.add("active");
        this._previewBgColor = btn.dataset.bg;
        this._aplicarColorFondo();
      });
    }

    const onResize = () => {
      clearTimeout(this._resizeTimer);
      this._resizeTimer = setTimeout(() => {
        this._baseFitZoom = this._calcularZoomAjuste();
        this._aplicarZoom();
      }, 150);
    };
    window.addEventListener("resize", onResize);
    this._listenersCleanup.push(() =>
      window.removeEventListener("resize", onResize),
    );

    // Buscador de tipos de constancia
    bindWithCleanup("tipo-search", "input", (e) =>
      this.renderTipoDropdown(e.target.value),
    );
    bindWithCleanup("tipo-search", "focus", (e) =>
      this.renderTipoDropdown(e.target.value),
    );
    bindWithCleanup("tipo-search", "blur", () => {
      setTimeout(() => this._cerrarTipoDropdown(), 150);
    });
    bindWithCleanup("tipo-search", "keydown", (e) => {
      if (e.key === "Escape") this._cerrarTipoDropdown();
    });

    bindWithCleanup("sel-programa", "change", (e) => {
      if (e.target.value) {
        this._emitirHitoTutorial("programa-emision-seleccionado");
      }

      this.actualizarContexto();
    });

    bindWithCleanup("input-fecha-emision", "change", (e) => {
      this.datosAutoCargados.fecha = e.target.value
        ? new Date(e.target.value)
        : new Date();
      this.actualizarPreview();
    });

    bindWithCleanup("sel-ee", "change", () => {
      this.actualizarPreview();
    });

    bindWithCleanup("form-constancia", "submit", (e) => {
      e.preventDefault();
      this.generarConstancia(e);
    });

    bindWithCleanup("btn-zoom-in", "click", () =>
      this._setZoom(this._userZoom + 0.1),
    );
    bindWithCleanup("btn-zoom-out", "click", () =>
      this._setZoom(this._userZoom - 0.1),
    );
    bindWithCleanup("btn-zoom-reset", "click", () => this._setZoom(1));

    bindWithCleanup("btn-limpiar", "click", () => this.limpiarTodo());

    // Buscador de docentes.
    const docenteSearch = document.getElementById("docente-search");

    if (docenteSearch) {
      const abrir = () =>
        this._renderDocenteDropdown(docenteSearch.value);

      bindWithCleanup("docente-search", "input", () => {
        // Si había un docente seleccionado, invalidar su contexto.
        if (this.contexto.docente) {
          this.contexto.docente = null;

          this._limpiarDatosEspecificos();

          // Invalidar consultas anteriores.
          this._tesisRequestId++;
          this._periodosTesisRequestId++;

          this.periodosTesisDocente = [];
          this.periodosAsignadosDocente = [];
          this.tesisAsignadasDocente = [];

          this.renderControlPeriodos();
          this.actualizarPreview();
        }
        abrir();
      });

      bindWithCleanup("docente-search", "focus", abrir);
      bindWithCleanup("docente-search", "click", abrir);

      bindWithCleanup("docente-search", "blur", () => {
        setTimeout(() => this._cerrarDocenteDropdown(), 150);
      });

      bindWithCleanup("docente-search", "keydown", (e) => {
        if (e.key === "Escape") {
          this._cerrarDocenteDropdown();
        }
      });
    }
    // Buscador de periodos.
    const periodoSearch = document.getElementById("periodo-search");

    if (periodoSearch) {
      const abrir = () =>
        this._renderPeriodoDropdown(periodoSearch.value);

      bindWithCleanup("periodo-search", "input", () => {
        // Si había un periodo seleccionado, invalidarlo.
        if (this.contexto.periodo) {
          this.contexto.periodo = null;

          // Invalidar consultas y selección de tesis.
          this._tesisRequestId++;
          this._limpiarTesis();

          this.actualizarPreview();
        }
        abrir();
      });

      bindWithCleanup("periodo-search", "focus", abrir);
      bindWithCleanup("periodo-search", "click", abrir);

      bindWithCleanup("periodo-search", "blur", () => {
        setTimeout(() => this._cerrarPeriodoDropdown(), 150);
      });

      bindWithCleanup("periodo-search", "keydown", (e) => {
        if (e.key === "Escape") {
          this._cerrarPeriodoDropdown();
        }
      });
    }
    // Chips de periodos (EE)
    const search = document.getElementById("chips-search");
    if (search) {
      const abrir = () => this.renderChipsDropdown(search.value);
      bindWithCleanup("chips-search", "input", abrir);
      bindWithCleanup("chips-search", "focus", abrir);
      bindWithCleanup("chips-search", "click", abrir);
      bindWithCleanup("chips-search", "blur", () => {
        setTimeout(() => this._cerrarChipsDropdown(), 150);
      });
      bindWithCleanup("chips-search", "keydown", (e) => {
        if (e.key === "Escape") this._cerrarChipsDropdown();
      });
    }

    // NUEVO: Chips de tesis
    const tesisSearch = document.getElementById("chips-tesis-search");
    if (tesisSearch) {
      const abrirTesis = () => this.renderTesisDropdown(tesisSearch.value);
      bindWithCleanup("chips-tesis-search", "input", abrirTesis);
      bindWithCleanup("chips-tesis-search", "focus", abrirTesis);
      bindWithCleanup("chips-tesis-search", "click", abrirTesis);
      bindWithCleanup("chips-tesis-search", "blur", () => {
        setTimeout(() => this._cerrarTesisDropdown(), 150);
      });
      bindWithCleanup("chips-tesis-search", "keydown", (e) => {
        if (e.key === "Escape") this._cerrarTesisDropdown();
      });
    }

    const btnAsignarCtx = document.getElementById("btn-asignar-periodos-ctx");
    if (btnAsignarCtx) {
      bindWithCleanup("btn-asignar-periodos-ctx", "click", () =>
        this._openAsignacionesDocente(),
      );
    }

    const btnAsignarPerm = document.getElementById("btn-asignar-periodos");
    if (btnAsignarPerm) {
      bindWithCleanup("btn-asignar-periodos", "click", () =>
        this._openAsignacionesDocente(),
      );
    }

    if (search) {
      bindWithCleanup("chips-search", "focus", () =>
        this._reloadPeriodosDocente(),
      );
    }

    const onModalClosed = () => this._reloadPeriodosDocente();
    window.addEventListener("assignmentModalClosed", onModalClosed);
    this._listenersCleanup.push(() =>
      window.removeEventListener("assignmentModalClosed", onModalClosed),
    );
  }
  _emitirHitoTutorial(id, datos = {}) {
    window.dispatchEvent(
      new CustomEvent("gestao:tutorial:hito", {
        detail: { id, ...datos },
      })
    );
  }

  _tipoLabel(t) {
    return `${t.clave} — ${t.nombre}`;
  }

  renderTipoDropdown(query = "") {
    const dd = document.getElementById("tipo-dropdown");
    if (!dd) return;

    const q = (query || "").toLowerCase().trim();
    const opciones = this.datosMaestros.tipos.filter((t) =>
      `${t.clave} ${t.nombre} ${t.descripcion || ""}`.toLowerCase().includes(q),
    );

    dd.innerHTML = "";
    if (opciones.length === 0) {
      dd.classList.add("hidden");
      return;
    }

    opciones.forEach((t) => {
      const item = document.createElement("div");
      item.className = "dd-item";
      item.innerHTML = `
        <span>${this._escapeHtml(this._tipoLabel(t))}</span>
        ${t.plantilla_archivo ? "" : '<span class="dd-item-tag">sin formato</span>'}
      `;
      item.addEventListener("mousedown", (e) => e.preventDefault());
      item.addEventListener("click", () => this._selectTipo(t.id));
      dd.appendChild(item);
    });
    dd.classList.remove("hidden");
  }

  _selectTipo(id) {
    const tipo = this.datosMaestros.tipos.find(
      (t) => String(t.id) === String(id)
    );

    if (!tipo) return;

    const cambioTipo =
      String(this.contexto.tipo) !== String(tipo.id);

    this.contexto.tipo = String(tipo.id);
    this._emitirHitoTutorial("tipo-constancia-seleccionado", {
      tipoId: tipo.id,
      tipoClave: tipo.clave,
      nombre: tipo.nombre
    });
    const input = document.getElementById("tipo-search");

    if (input) {
      input.value = this._tipoLabel(tipo);
    }

    this._cerrarTipoDropdown();
    this._updateTipoHint(tipo);

    if (cambioTipo) {
      this._limpiarDatosEspecificos();
    }

    document
      .getElementById("emission-controls")
      ?.classList.remove("hidden");

    this.actualizarContexto();
    void this.sincronizarDatosContexto();
  }

  async sincronizarDatosContexto() {
    const tipo = this.datosMaestros.tipos.find(
      (t) => String(t.id) === String(this.contexto.tipo)
    );

    if (!tipo) return;

    const config = this._configuracionTipo(tipo.clave);

    if (!this.contexto.docente) {
      this.renderControlPeriodos();
      this.actualizarPreview();
      return;
    }

    try {
      // EE conserva su consulta y selector múltiple.
      if (config.periodo === "multiple") {
        await this.cargarPeriodosDocente();
        this.renderChips();
        this._updatePeriodosUI();

        await this.cargarAsignacionesMulti();
      } else {
        this.periodosAsignadosDocente = [];
        this.periodosIncluidos = new Set();
        this.datosAutoCargados.ee = [];
      }

      // Tesis utiliza periodos derivados de sus participaciones.
      if (config.roles && config.periodo === "unico") {
        const actualizado = await this.cargarPeriodosTesisDocente();

        // Una consulta anterior no debe modificar el contexto actual.
        if (!actualizado) return;

        this.renderControlPeriodos();

        if (this.contexto.periodo) {
          await this.cargarTesisDocente();
        } else {
          this._limpiarTesis();
        }
      } else {
        this.periodosTesisDocente = [];
        this._limpiarTesis();
        this.renderControlPeriodos();
      }

      this.actualizarPreview();

    } catch (error) {
      console.error(
        "[EmisionModule] Error sincronizando contexto:",
        error
      );

      Toast.error(
        "No se pudieron actualizar los datos de la constancia.",
        5000
      );
    }
  }

  _updateTipoHint(tipo) {
    const hint = document.getElementById("tipo-formato-hint");
    if (!hint) return;
    if (!tipo) {
      hint.textContent = "";
      return;
    }
    hint.textContent = tipo.plantilla_archivo
      ? `Formato activo: ${tipo.nombre_version || "v" + (tipo.version_formato ?? "?")}`
      : "Esta opcion aún no tiene formato registrado: la vista previa no esta disponible.";
  }

  _cerrarTipoDropdown() {
    const dd = document.getElementById("tipo-dropdown");
    if (dd) dd.classList.add("hidden");
  }

  _calcularZoomAjuste() {
    const wrap = document.getElementById("preview-frame-wrap");
    const area = document.getElementById("preview-area");
    const target = wrap && wrap.clientWidth > 0 ? wrap : area;
    if (!target) return 1;

    const pad = 24;
    const availW = target.clientWidth - pad;
    const availH = target.clientHeight - pad;
    if (availW <= 0 || availH <= 0) return 1;

    const z = Math.min(availW / this._pageW, availH / this._pageH);
    return Math.min(1, Math.round(z * 100) / 100);
  }

  _setZoom(z) {
    this._userZoom = Math.min(2.5, Math.max(0.5, Math.round(z * 10) / 10));
    const label = document.getElementById("zoom-level");
    if (label) label.textContent = `${Math.round(this._userZoom * 100)}%`;
    this._aplicarZoom();
  }

  _aplicarZoom() {
    const frame = document.getElementById("preview-frame");
    if (!frame) return;

    const z = this._baseFitZoom * this._userZoom;

    frame.style.width = `${Math.round(this._pageW * z)}px`;
    frame.style.height = `${Math.round(this._pageH * z)}px`;

    try {
      const doc = frame?.contentDocument;
      if (doc?.body) doc.body.style.zoom = z;
    } catch (e) {
      /* el iframe aún no está listo */
    }
  }

  _setPlaceholder(visible, message) {
    const placeholder = document.getElementById("preview-placeholder");
    const area = document.getElementById("preview-area");
    if (!placeholder || !area) return;

    if (message) {
      const p = placeholder.querySelector("p");
      if (p) p.textContent = message;
    }
    placeholder.style.display = visible ? "flex" : "none";
    area.classList.toggle("preview-empty", visible);
  }

  _aplicarColorFondo() {
    try {
      const frame = document.getElementById("preview-frame");
      const doc = frame?.contentDocument;
      if (doc?.body) {
        doc.body.style.setProperty(
          "background-color",
          this._previewBgColor,
          "important",
        );
      }
    } catch (e) {
      /* iframe aún no listo */
    }
  }

  async configurarPanelDerecho() {
    try {
      const config = (await window.electronAPI?.obtenerConfig?.()) || {};
      this.configuracionPanelDerecho.rutaGuardado =
        config.rutaConstancias || "";
      this.actualizarDisplayRuta();
      this._actualizarResumenRuta();
    } catch (err) {
      console.warn("[EmisionModule] No se pudo cargar configuración:", err);
    }

    const btnCambiarRuta = document.getElementById("btn-cambiar-ruta");
    if (btnCambiarRuta) {
      btnCambiarRuta.addEventListener("click", async () => {
        try {
          const ruta = await window.electronAPI.seleccionarDirectorio();
          if (ruta) {
            this.configuracionPanelDerecho.rutaGuardado = ruta;
            this.actualizarDisplayRuta();
            this._actualizarResumenRuta();

            const chkRecordar = document.getElementById("chk-recordar-ruta");
            if (chkRecordar?.checked) {
              await window.electronAPI.guardarConfig({
                key: "rutaConstancias",
                value: ruta,
              });
              Toast.success("Ruta predeterminada actualizada", 3000);
            }
          }
        } catch (err) {
          Toast.error("Error al seleccionar carpeta", 5000);
        }
      });
    }

    const btnAgregarFirma = document.getElementById("btn-agregar-firma");
    if (btnAgregarFirma) {
      btnAgregarFirma.addEventListener("click", () => this.agregarSlotFirma());
    }

    const btnGestionarFirmantes = document.getElementById(
      "btn-gestionar-firmantes",
    );
    if (btnGestionarFirmantes) {
      btnGestionarFirmantes.addEventListener("click", () => {
        this.firmanteModule.open();
      });
    }

    ["uv", "msicu"].forEach((clave) => {
      const btn = document.getElementById(`btn-cambiar-logo-${clave}`);
      if (!btn) return;

      btn.addEventListener("click", async () => {
        try {
          const ruta = await window.electronAPI.seleccionarArchivoImagen();
          if (!ruta) return;

          const resp = await window.electronAPI.guardarLogotipo({
            clave,
            rutaOrigen: ruta,
          });

          if (resp?.success) {
            Toast.success("Logotipo actualizado", 3000);
            await this.cargarPreviewLogotipos();
            this.actualizarPreview();
          } else {
            Toast.error(resp?.error || "Error al guardar el logotipo", 5000);
          }
        } catch (err) {
          Toast.error("Error al seleccionar la imagen", 5000);
        }
      });
    });

    const btnToggle = document.getElementById("btn-toggle-panel-derecho");
    if (btnToggle) {
      btnToggle.addEventListener("click", () => this.togglePanelDerecho());
    }

    await this.cargarFirmasPorDefecto();
    await this.cargarPreviewLogotipos();
  }

  async cargarPreviewLogotipos() {
    try {
      const resp = await window.electronAPI.obtenerLogotipos();
      if (!resp?.success) return;

      const pintar = (id, item, etiqueta) => {
        const box = document.getElementById(id);
        if (!box) return;
        box.innerHTML = item?.dataUri
          ? `<img src="${item.dataUri}" alt="${etiqueta}">`
          : `<i class="fa-solid fa-image"></i>`;
        box.title = item?.ruta || "Sin logotipo";
      };

      pintar("logo-uv-preview", resp.data.uv, "UV");
      pintar("logo-msicu-preview", resp.data.msicu, "MSICU");
    } catch (err) {
      console.warn("[EmisionModule] No se pudieron cargar logotipos:", err);
    }
  }

  actualizarDisplayRuta() {
    const display = document.getElementById("ruta-constancias-display");
    if (display) {
      display.textContent =
        this.configuracionPanelDerecho.rutaGuardado || "No configurada";
      display.title = this.configuracionPanelDerecho.rutaGuardado || "";
    }
  }

  _actualizarResumenRuta() {
    const ruta = this.configuracionPanelDerecho.rutaGuardado || "";
    const partes = ruta.split(/[/\\]/).filter(Boolean);
    const resumen =
      partes.length >= 2
        ? `.../${partes.slice(-2).join("/")}`
        : ruta || "Sin configurar";
    this.configuracionPanelDerecho.rutaResumen = resumen;
  }

  async recargarFirmantes() {
    try {
      await this.cargarDatosIniciales();
      this.renderizarSlotsFirmas();
    } catch (error) {
      console.error("Error recargando firmantes:", error);
    }
  }

  async cargarFirmasPorDefecto() {
    if (!this.contexto.tipo) {
      this.datosAutoCargados.firmas = [];
      this.renderizarSlotsFirmas();
      return;
    }

    const firmantes = this.datosMaestros.firmantes;
    if (firmantes.length >= 2) {
      this.datosAutoCargados.firmas = [
        { firmante_id: firmantes[0].id, texto: firmantes[0].texto },
        { firmante_id: firmantes[1].id, texto: firmantes[1].texto },
      ];
    } else if (firmantes.length === 1) {
      this.datosAutoCargados.firmas = [
        { firmante_id: firmantes[0].id, texto: firmantes[0].texto },
      ];
    } else {
      this.datosAutoCargados.firmas = [];
    }

    this.renderizarSlotsFirmas();
  }

  agregarSlotFirma() {
    this.datosAutoCargados.firmas.push({ firmante_id: null, texto: "" });
    this.renderizarSlotsFirmas();
    this.actualizarPreview();
  }

  eliminarSlotFirma(index) {
    this.datosAutoCargados.firmas.splice(index, 1);
    this.renderizarSlotsFirmas();
    this.actualizarPreview();
  }

  renderizarSlotsFirmas() {
    const container = document.getElementById("firma-slots-container");
    const countEl = document.getElementById("firma-count");
    if (!container) return;

    container.innerHTML = "";
    if (countEl) countEl.textContent = this.datosAutoCargados.firmas.length;

    this.datosAutoCargados.firmas.forEach((firma, index) => {
      const slot = document.createElement("div");
      slot.className = "firma-slot";

      const select = document.createElement("select");
      select.className = "form-control";
      select.innerHTML = '<option value="">Seleccione firmante...</option>';

      this.datosMaestros.firmantes.forEach((f) => {
        const opt = document.createElement("option");
        opt.value = f.id;
        opt.textContent = f.texto;
        if (String(firma.firmante_id) === String(f.id)) opt.selected = true;
        select.appendChild(opt);
      });

      select.addEventListener("change", (e) => {
        const firmante = this.datosMaestros.firmantes.find(
          (f) => String(f.id) === String(e.target.value),
        );
        this.datosAutoCargados.firmas[index] = {
          firmante_id: e.target.value ? parseInt(e.target.value, 10) : null,
          texto: firmante?.texto || "",
        };
        this.actualizarPreview();
      });

      const btnEliminar = document.createElement("button");
      btnEliminar.className = "btn btn-danger btn-sm";
      btnEliminar.innerHTML = '<i class="fa-solid fa-times"></i>';
      btnEliminar.type = "button";
      btnEliminar.addEventListener("click", () =>
        this.eliminarSlotFirma(index),
      );

      slot.appendChild(select);
      slot.appendChild(btnEliminar);
      container.appendChild(slot);
    });
  }

  _inyectarColorFondo(html) {
    const style = `<style id="preview-bg">body{background-color:${this._previewBgColor} !important;}</style>`;
    if (html.includes("</head>")) {
      return html.replace("</head>", `${style}</head>`);
    }
    return style + html;
  }

  togglePanelDerecho() {
    const container = document.querySelector(".emission-container");
    const btn = document.getElementById("btn-toggle-panel-derecho");
    if (!container || !btn) return;

    container.classList.toggle("panel-colapsado");
    this.configuracionPanelDerecho.panelColapsado =
      container.classList.contains("panel-colapsado");

    const icon = btn.querySelector("i");
    if (icon) {
      if (this.configuracionPanelDerecho.panelColapsado) {
        icon.classList.replace("fa-chevron-right", "fa-chevron-left");
      } else {
        icon.classList.replace("fa-chevron-left", "fa-chevron-right");
      }
    }

    setTimeout(() => {
      this._baseFitZoom = this._calcularZoomAjuste();
      this._aplicarZoom();
    }, 250);

    window.electronAPI
      ?.guardarConfig?.({
        key: "panelDerechoColapsado",
        value: this.configuracionPanelDerecho.panelColapsado,
      })
      .catch((err) =>
        console.warn("[EmisionModule] No se pudo guardar preferencia:", err),
      );
  }

  _restaurarEstadoPanel() {
    window.electronAPI
      ?.obtenerConfig?.()
      .then((config) => {
        if (config?.panelDerechoColapsado === true) {
          this.configuracionPanelDerecho.panelColapsado = true;
          const container = document.querySelector(".emission-container");
          if (container) {
            container.classList.add("panel-colapsado");
            const btn = document.getElementById("btn-toggle-panel-derecho");
            const icon = btn?.querySelector("i");
            if (icon)
              icon.classList.replace("fa-chevron-right", "fa-chevron-left");
          }
        }
      })
      .catch((err) =>
        console.warn("[EmisionModule] No se pudo restaurar estado:", err),
      );
  }

  _limpiarListenersPrevios() {
    this._listenersCleanup.forEach((cleanup) => {
      try {
        cleanup();
      } catch (err) {
        if (process?.env?.NODE_ENV === "development") {
          console.warn("[EmisionModule] Error limpiando listener:", err);
        }
      }
    });
    this._listenersCleanup = [];
  }

  _limpiarDatosEspecificos() {
    this.periodosIncluidos = new Set();
    this.periodosAsignadosDocente = [];
    this.periodosTesisDocente = [];
    this._periodosTesisRequestId++;
    this.contexto.periodo = null;

    this._limpiarTesis();

    this.datosAutoCargados.ee = [];
    this.datosAutoCargados.tesis = [];

    const periodo = document.getElementById("periodo-search");

    if (periodo) {
      periodo.value = "";
    }

    // Limpiar controles de periodos múltiples.
    const chips = document.getElementById("chips-container");

    if (chips) {
      chips.innerHTML = "";
    }

    const search = document.getElementById("chips-search");

    if (search) {
      search.value = "";
    }
  }

  _limpiarTesis() {
    this._tesisRequestId++;

    this.tesisAsignadasDocente = [];
    this.tesisSeleccionadaId = null;
    this.filtroRolTesis = "todos";
    this.datosAutoCargados.tesis = [];

    const search = document.getElementById("chips-tesis-search");
    if (search) {
      search.value = "";
      search.disabled = true;
    }

    this.renderChipsTesis();
    this.actualizarPreview();
  }

  _limpiarVistaPrevia() {
    // Cancelar cualquier actualización pendiente.
    if (this._previewDebounceTimer) {
      clearTimeout(this._previewDebounceTimer);
      this._previewDebounceTimer = null;
    }

    const frame = document.getElementById("preview-frame");
    const frameWrap = document.getElementById("preview-frame-wrap");

    if (frame) {
      frame.srcdoc = "";
      frame.classList.remove("visible");
    }

    if (frameWrap) {
      frameWrap.classList.add("hidden");
    }

    this._setPlaceholder(
      true,
      "Seleccione un tipo de constancia para generar la vista previa."
    );
  }


  _tipoRequiereEE() {
    const t = this.datosMaestros.tipos.find(
      (x) => String(x.id) === String(this.contexto.tipo),
    );
    return Boolean(t?.requiere_ee);
  }

  actualizarContexto() {
    this.contexto.programa =
      document.getElementById("sel-programa")?.value || null;
    // El ID del periodo se establece al seleccionar una opción del desplegable.
    this.renderControlPeriodos();
    if (this.contexto.tipo) {
      this.cargarFirmasPorDefecto();
    }
    this.actualizarPreview();
  }

  async cargarTesisDocente() {
    if (!this.contexto.docente || !this.contexto.periodo) {
      this._limpiarTesis();
      return;
    }

    const tipo = this.datosMaestros.tipos.find(
      (t) => String(t.id) === String(this.contexto.tipo)
    );

    const config = this._configuracionTipo(tipo?.clave);

    if (!config.roles?.length) {
      this._limpiarTesis();
      return;
    }

    const requestId = ++this._tesisRequestId;

    // Una consulta nueva invalida la selección anterior.
    this.tesisSeleccionadaId = null;
    this.datosAutoCargados.tesis = [];

    try {
      const resp =
        await window.electronAPI.obtenerParticipacionesTesisDocente({
          docenteId: parseInt(this.contexto.docente, 10),
          periodoId: parseInt(this.contexto.periodo, 10),
          roles: config.roles,
        });

      // Descartar respuestas de contextos anteriores.
      if (requestId !== this._tesisRequestId) return;

      if (!resp?.success) {
        throw new Error(resp?.error || "No se pudieron obtener las tesis.");
      }

      this.tesisAsignadasDocente = (resp.data || []).map((t) => ({
        ...t,
        id: Number(t.id),
        alumno_nombre: [
          t.alumno_nombres,
          t.alumno_ap,
          t.alumno_am,
        ]
          .filter(Boolean)
          .join(" "),
        roles: (t.roles_docente || "")
          .split(",")
          .map((rol) => rol.trim().toLowerCase())
          .filter(Boolean),
      }));

      this.renderChipsTesis();
      this._actualizarTesisPayload();

    } catch (error) {
      if (requestId !== this._tesisRequestId) return;

      console.error(
        "[EmisionModule] Error cargando participaciones de tesis:",
        error
      );

      this.tesisAsignadasDocente = [];
      this.tesisSeleccionadaId = null;
      this.datosAutoCargados.tesis = [];

      this.renderChipsTesis();

      Toast.error("No se pudieron cargar las tesis del docente.", 5000);
    }
  }

  renderChipsTesis() {
    const container = document.getElementById("chips-tesis-container");
    const filtros = document.getElementById("tesis-role-buttons");
    const search = document.getElementById("chips-tesis-search");

    const tipo = this.datosMaestros.tipos.find(
      (t) => String(t.id) === String(this.contexto.tipo)
    );

    const config = this._configuracionTipo(tipo?.clave);
    const roles = config.roles || [];

    const etiquetas = {
      director: "Director",
      codirector: "Codirector",
      presidente: "Presidente",
      secretario: "Secretario",
      vocal: "Vocal",
    };

    // Configurar los filtros disponibles según el tipo de constancia.
    if (filtros) {
      filtros.innerHTML = "";

      const opciones = [
        { valor: "todos", etiqueta: "Todos" },
        ...roles.map((rol) => ({
          valor: rol.toLowerCase(),
          etiqueta: etiquetas[rol.toLowerCase()] || rol,
        })),
      ];

      opciones.forEach((opcion) => {
        const boton = document.createElement("button");
        boton.type = "button";
        boton.className = "btn btn-secondary btn-sm";
        boton.textContent = opcion.etiqueta;
        boton.dataset.rol = opcion.valor;
        boton.disabled = !this.contexto.docente || !this.contexto.periodo;

        if (this.filtroRolTesis === opcion.valor) {
          boton.classList.add("active");
        }

        boton.addEventListener("click", () => {
          this.filtroRolTesis = opcion.valor;

          let cambioSeleccion = false;

          const seleccionada = this.tesisAsignadasDocente.find(
            (t) => Number(t.id) === Number(this.tesisSeleccionadaId)
          );

          if (
            seleccionada &&
            opcion.valor !== "todos" &&
            !seleccionada.roles.includes(opcion.valor)
          ) {
            this.tesisSeleccionadaId = null;
            this._actualizarTesisPayload();
            cambioSeleccion = true;
          }

          this.renderChipsTesis();

          if (cambioSeleccion) {
            this.actualizarPreview();
          }
        });

        filtros.appendChild(boton);
      });
    }

    if (search) {
      search.disabled = !this.contexto.docente || !this.contexto.periodo;
    }

    if (!container) return;

    this.renderTesisDropdown(search?.value || "");
  }

  renderTesisDropdown(query = "") {
    const container = document.getElementById("chips-tesis-container");
    const emptyState = document.getElementById("tesis-empty-state");

    if (!container) return;

    container.innerHTML = "";

    const hayContexto = Boolean(
      this.contexto.docente && this.contexto.periodo
    );

    if (!hayContexto) {
      if (emptyState) {
        emptyState.classList.remove("hidden");
        emptyState.innerHTML = `
        <i class="fa-solid fa-graduation-cap"></i>
        <p>Seleccione un docente y un periodo para consultar sus trabajos recepcionales.</p>
      `;
      }
      return;
    }

    const texto = String(query).trim().toLowerCase();

    const tesisFiltradas = this.tesisAsignadasDocente.filter((tesis) => {
      const coincideRol =
        this.filtroRolTesis === "todos" ||
        tesis.roles.includes(this.filtroRolTesis);

      const coincideTexto =
        !texto ||
        String(tesis.alumno_nombre || "").toLowerCase().includes(texto) ||
        String(tesis.titulo || "").toLowerCase().includes(texto);

      return coincideRol && coincideTexto;
    });

    if (!tesisFiltradas.length) {
      if (emptyState) {
        emptyState.classList.remove("hidden");

        const mensaje = this.tesisAsignadasDocente.length
          ? "No hay trabajos recepcionales que coincidan con los filtros aplicados."
          : "El docente no tiene trabajos recepcionales disponibles para este periodo.";

        emptyState.innerHTML = `
        <i class="fa-solid fa-graduation-cap"></i>
        <p>${mensaje}</p>
      `;
      }
      return;
    }

    if (emptyState) {
      emptyState.classList.add("hidden");
    }

    tesisFiltradas.forEach((tesis) => {
      const seleccionada =
        Number(tesis.id) === Number(this.tesisSeleccionadaId);

      const opcion = document.createElement("button");
      opcion.type = "button";
      opcion.className = "tesis-option";
      opcion.classList.toggle("selected", seleccionada);
      opcion.setAttribute("aria-pressed", String(seleccionada));

      const rolesTexto = tesis.roles
        .map((rol) => {
          const etiquetas = {
            director: "Director",
            codirector: "Codirector",
            presidente: "Presidente",
            secretario: "Secretario",
            vocal: "Vocal",
          };

          return etiquetas[rol] || rol;
        })
        .join(", ");

      // Recortar únicamente el texto mostrado, no el dato original.
      const tituloOriginal = String(
        tesis.titulo || "Sin título registrado"
      );

      const tituloVisible =
        tituloOriginal.length > 45
          ? `${tituloOriginal.slice(0, 45)}...`
          : tituloOriginal;

      opcion.innerHTML = `
      <span class="tesis-option-info">
        <strong>${this._escapeHtml(tesis.alumno_nombre || "Alumno sin nombre")}</strong>
        <span class="tesis-option-title" title="${this._escapeHtml(tituloOriginal)}">
          ${this._escapeHtml(tituloVisible)}
        </span>
        <small>${this._escapeHtml(rolesTexto)}</small>
      </span>

      <span class="tesis-option-indicator">
        <i class="${seleccionada
          ? "fa-solid fa-circle-check"
          : "fa-regular fa-circle"}"></i>
      </span>
    `;

      opcion.addEventListener("click", () => {
        this.tesisSeleccionadaId = seleccionada
          ? null
          : Number(tesis.id);

        this._actualizarTesisPayload();
        this.renderChipsTesis();
        this.actualizarPreview();
      });

      container.appendChild(opcion);
    });
  }

  _actualizarTesisPayload() {
    const tesisSeleccionada = this.tesisAsignadasDocente.find(
      (tesis) => Number(tesis.id) === Number(this.tesisSeleccionadaId)
    );

    if (!tesisSeleccionada) {
      this.tesisSeleccionadaId = null;
      this.datosAutoCargados.tesis = [];
      return;
    }

    const alumno =
      tesisSeleccionada.alumno_nombre ||
      [
        tesisSeleccionada.alumno_nombres,
        tesisSeleccionada.alumno_ap,
        tesisSeleccionada.alumno_am,
      ]
        .filter(Boolean)
        .join(" ");

    const periodo = [
      tesisSeleccionada.periodo_clave,
      tesisSeleccionada.periodo_descripcion,
    ]
      .filter(Boolean)
      .join(" - ");

    this.datosAutoCargados.tesis = [
      {
        ...tesisSeleccionada,

        id: Number(tesisSeleccionada.id),

        // Datos generales
        alumno_nombre: alumno,
        titulo: tesisSeleccionada.titulo || "",
        generacion: tesisSeleccionada.generacion || "",
        fecha_asignacion: tesisSeleccionada.fecha_asignacion || null,
        fecha_examen:
          tesisSeleccionada.fecha_examen ||
          tesisSeleccionada.fecha ||
          null,
        modalidad: tesisSeleccionada.modalidad || "",

        // Campos específicos de DT
        alumno,
        tema: tesisSeleccionada.titulo || "",
        periodo,
        fecha_presentacion: tesisSeleccionada.fecha || "",
        resultado: tesisSeleccionada.resultado || "",

        // Roles del docente
        rol: (tesisSeleccionada.roles || []).join(", "),
      },
    ];
  }

  _actualizarEstadoControlesTesis() {
    const habilitado = Boolean(
      this.contexto.docente && this.contexto.periodo
    );

    const search = document.getElementById("chips-tesis-search");
    if (search) {
      search.disabled = !habilitado;
    }

    const botones = document.querySelectorAll(
      "#tesis-role-buttons button"
    );

    botones.forEach((boton) => {
      boton.disabled = !habilitado;
    });
  }

  _cerrarTesisDropdown() {
    const dd = document.getElementById("chips-tesis-dropdown");
    if (dd) dd.classList.add("hidden");
  }

  _renderOpcionesPeriodoTesis() {
    const search = document.getElementById("periodo-search");
    if (!search) return;

    const periodos = this.periodosTesisDocente || [];

    const periodoActual = periodos.find(
      (p) => String(p.id) === String(this.contexto.periodo)
    );

    search.value = periodoActual
      ? `${periodoActual.clave || ""} - ${periodoActual.descripcion || ""}`.trim()
      : "";

    search.disabled =
      !this.contexto.docente || periodos.length === 0;
  }

  _restaurarOpcionesPeriodoGeneral() {
    const search = document.getElementById("periodo-search");
    if (!search) return;

    const periodoActual = this.datosMaestros.periodos.find(
      (p) => String(p.id) === String(this.contexto.periodo)
    );

    search.value = periodoActual
      ? `${periodoActual.clave || ""} - ${periodoActual.descripcion || ""}`.trim()
      : "";
  }

  renderControlPeriodos() {
    const tipo = this.datosMaestros.tipos.find(
      (t) => String(t.id) === String(this.contexto.tipo)
    );

    const gEE = document.getElementById("group-periodos-ee");
    const gSingle = document.getElementById("group-periodo-single");
    const gTesis = document.getElementById("group-tesis");
    const periodoSearch = document.getElementById("periodo-search"); const gAlumno = document.getElementById("group-alumno-single");

    if (!tipo) {
      gEE?.classList.add("hidden");
      gSingle?.classList.add("hidden");
      gTesis?.classList.add("hidden");

      if (periodoSearch) {
        periodoSearch.disabled = true;
        periodoSearch.value = "";
      }

      return;
    }

    const config = this._configuracionTipo(tipo.clave);
    const hayDocente = Boolean(this.contexto.docente);
    const esTipoTesis = Boolean(config.roles);

    // Periodos múltiples: EE.
    if (gEE) {
      gEE.classList.toggle("hidden", config.periodo !== "multiple");
    }

    // Periodo único: DT, DDT y DJG.
    if (gSingle) {
      gSingle.classList.toggle("hidden", config.periodo !== "unico");
    }

    if (periodoSearch) {
      if (esTipoTesis) {
        this._renderOpcionesPeriodoTesis();
      } else {
        this._restaurarOpcionesPeriodoGeneral();

        periodoSearch.disabled =
          config.periodo !== "unico" || !hayDocente;
      }
    }

    if (gTesis) {
      gTesis.classList.toggle("hidden", !esTipoTesis);
    }
    if (gAlumno) {
      gAlumno.classList.toggle(
        "hidden",
        esTipoTesis || config.alumno !== "unico"
      );
    }

    if (config.periodo === "multiple") {
      this.renderChips();
      this._updatePeriodosUI();
    }
    this._actualizarEstadoControlesTesis();
  }

  renderChips() {
    const box = document.getElementById("chips-container");
    if (!box) return;
    box.innerHTML = "";

    [...this.periodosIncluidos].forEach((id) => {
      const p = this.periodosAsignadosDocente.find((x) => String(x.id) === id);
      if (!p) return;

      const chip = document.createElement("span");
      chip.className = "chip";
      chip.innerHTML = `${p.clave} <button type="button" title="Quitar">&times;</button>`;
      chip.querySelector("button").addEventListener("click", async () => {
        this.periodosIncluidos.delete(id);
        this.renderChips();
        await this.cargarAsignacionesMulti();
      });
      box.appendChild(chip);
    });

    this._cerrarChipsDropdown();
  }

  renderChipsDropdown(query = "") {
    const dd = document.getElementById("chips-dropdown");
    if (!dd) return;

    const q = (query || "").toLowerCase();
    const opciones = this.periodosAsignadosDocente.filter(
      (p) =>
        !this.periodosIncluidos.has(String(p.id)) &&
        `${p.clave} ${p.descripcion}`.toLowerCase().includes(q),
    );

    dd.innerHTML = "";

    const docente = this._docenteSeleccionado();
    if (!docente || this.periodosAsignadosDocente.length === 0) {
      dd.classList.add("hidden");
      this._updatePeriodosUI();
      return;
    }

    if (opciones.length === 0) {
      dd.classList.add("hidden");
      return;
    }

    opciones.forEach((p) => {
      const item = document.createElement("div");
      item.className = "dd-item";
      item.textContent = p.descripcion || "";

      item.addEventListener("mousedown", (e) => e.preventDefault());
      item.addEventListener("click", async () => {
        const periodoId = String(p.id);
        this.periodosIncluidos.add(periodoId);
        this._emitirHitoTutorial("periodo-emision-seleccionado");
        const s = document.getElementById("chips-search");
        if (s) s.value = "";
        this.renderChips();
        await this.cargarAsignacionesMulti();
      });

      dd.appendChild(item);
    });

    dd.classList.remove("hidden");
    this._updatePeriodosUI();
  }

  _docenteSeleccionado() {
    const id = this.contexto.docente;
    if (!id) return null;
    return (
      this.datosMaestros.docentes.find((d) => String(d.id) === String(id)) ||
      null
    );
  }

  _docenteNombre(d) {
    if (!d) return "";
    return [d.nombres, d.apellido_paterno, d.apellido_materno]
      .filter(Boolean)
      .join(" ");
  }

  _openAsignacionesDocente() {
    const docente = this._docenteSeleccionado();
    if (!docente) {
      Toast.warning("Seleccione un docente primero", 3000);
      return;
    }
    window.assignmentModal.open({
      entityType: "docente",
      entityId: docente.id,
      entityName: this._docenteNombre(docente),
      codigo: docente.codigo,
    });
  }

  _updatePeriodosUI() {
    const docente = this._docenteSeleccionado();
    const search = document.getElementById("chips-search");
    const empty = document.getElementById("periodos-empty-state");
    const btnPerm = document.getElementById("btn-asignar-periodos");

    const sinDocente = !docente;
    const sinPeriodos =
      !sinDocente && (this.periodosAsignadosDocente || []).length === 0;

    if (search) {
      search.disabled = sinDocente || sinPeriodos;
      search.placeholder = sinDocente
        ? "Seleccione un docente primero..."
        : sinPeriodos
          ? "Docente sin periodos asignados"
          : "Agregar periodo...";
    }

    if (empty) {
      empty.classList.toggle("hidden", !sinPeriodos);
    }

    if (btnPerm) {
      btnPerm.disabled = sinDocente;
      btnPerm.title = sinDocente
        ? "Seleccione un docente para gestionar sus asignaciones"
        : "Gestionar asignaciones de " + this._docenteNombre(docente);
    }
  }

  _cerrarChipsDropdown() {
    const dd = document.getElementById("chips-dropdown");
    if (dd) dd.classList.add("hidden");
  }

  async cargarAsignacionesMulti() {
    if (!this.contexto.docente) return;

    const ids = [...this.periodosIncluidos]
      .map(Number)
      .filter(Boolean);

    if (ids.length === 0) {
      this.datosAutoCargados.ee = [];
      this.actualizarPreview();
      return;
    }

    const resp = await window.electronAPI.obtenerAsignacionesMulti({
      docenteId: this.contexto.docente,
      periodoIds: ids,
    });

    if (resp?.success) {
      this.datosAutoCargados.ee = resp.data.map((a) => ({
        id: a.ee_id,
        nombre: a.ee_nombre,
        nrc: a.nrc,
        hsm: a.carga_horaria,
        horas: (Number(a.carga_horaria) || 0) * 16,
        creditos: 8,
        periodo: a.periodo_clave,
        alumnos: Number(a.alumnos) || 0,
      }));

      if (this.datosAutoCargados.ee.length > 0) {
        this._emitirHitoTutorial("ee-emision-seleccionada");
      }

      this.actualizarPreview();
    }
  }

  establecerFechaDefault() {
    const input = document.getElementById("input-fecha-emision");
    if (input) {
      const hoy = new Date().toISOString().split("T")[0];
      input.value = hoy;
      this.datosAutoCargados.fecha = new Date();
    }
  }

  actualizarPreview() {
    clearTimeout(this._previewDebounceTimer);
    this._previewDebounceTimer = setTimeout(async () => {
      const frame = document.getElementById("preview-frame");
      if (!frame) return;

      if (!this.contexto.tipo) {
        frame.srcdoc = "";
        frame.classList.remove("visible");
        this._setPlaceholder(
          true,
          "Seleccione un tipo de constancia para generar la vista previa.",
        );
        return;
      }

      const tipo = this.datosMaestros.tipos.find(
        (t) => String(t.id) === String(this.contexto.tipo),
      );

      if (!tipo?.plantilla_archivo) {
        frame.srcdoc = "";
        frame.classList.remove("visible");
        this._setPlaceholder(
          true,
          "Este tipo de constancia aún no tiene un formato registrado.",
        );
        return;
      }

      try {
        const payload = this._buildPayload();
        const resp = await window.electronAPI.previsualizarConstancia(payload);
        if (resp?.success) {
          frame.srcdoc = this._inyectarColorFondo(resp.html);
          frame.classList.add("visible");
          this._setPlaceholder(false);
          frame.onload = () => this._habilitarEditables(frame);
          this._emitirHitoTutorial("vista-previa-generada");
        } else {
          frame.srcdoc = "";
          frame.classList.remove("visible");
          this._setPlaceholder(
            true,
            resp?.error || "No se pudo generar la vista previa.",
          );
        }
      } catch (err) {
        console.warn("[EmisionModule] Error en preview:", err);
      }
    }, 250);
  }

  _habilitarEditables(frame) {
    try {
      const doc = frame.contentDocument;
      if (!doc) return;
      doc.querySelectorAll("[data-editable-key]").forEach((el) => {
        el.setAttribute("contenteditable", "true");
        el.addEventListener("blur", () => {
          const key = el.getAttribute("data-editable-key");
          const nuevo = el.textContent.trim();
          if (nuevo !== this.configuracionPanelDerecho.textosEditables[key]) {
            this.configuracionPanelDerecho.textosEditables[key] = nuevo;
            console.log(`[EmisionModule] Texto editado: ${key}`);
          }
        });
      });
      this._aplicarZoom();
    } catch (e) {
      console.warn("[EmisionModule] No se pudieron habilitar editables:", e);
    }
  }

  _buildPayload() {
    const doc = this.datosMaestros.docentes.find(
      (d) => String(d.id) === String(this.contexto.docente),
    );

    const fecha = this.datosAutoCargados.fecha || new Date();
    const opts = { day: "numeric", month: "long", year: "numeric" };
    const fechaParts = new Intl.DateTimeFormat("es-MX", opts).formatToParts(
      fecha,
    );

    const tipo = this.datosMaestros.tipos.find(
      (t) => String(t.id) === String(this.contexto.tipo)
    );

    const config = this._configuracionTipo(tipo?.clave);

    const idsPeriodos = [...this.periodosIncluidos]
      .map(Number)
      .filter(Boolean);

    // Derivar tokens de concordancia para DDT (y otros que lo requieran)
    const esFemenino = doc?.articulo === "la";
    const docente_asignado = esFemenino ? "asignada" : "asignado";
    const docente_director = esFemenino ? "directora" : "director";

    return {
      tipo_constancia_id: this.contexto.tipo
        ? parseInt(this.contexto.tipo, 10)
        : null,
      programa_id: this.contexto.programa
        ? parseInt(this.contexto.programa, 10)
        : null,
      docente_id: this.contexto.docente
        ? parseInt(this.contexto.docente, 10)
        : null,
      periodo_id:
        config.periodo === "multiple"
          ? idsPeriodos[0] || null
          : this.contexto.periodo
            ? parseInt(this.contexto.periodo, 10)
            : null,
      periodo_ids:
        config.periodo === "multiple"
          ? idsPeriodos
          : [],
      ee_id: this.datosAutoCargados.ee?.[0]?.id || null,
      fecha_emision:
        document.getElementById("input-fecha-emision")?.value ||
        new Date().toISOString().split("T")[0],

      docente_tratamiento: doc?.tratamiento || "",
      docente_articulo: doc?.articulo || "",
      docente_nombre: [
        doc?.nombres,
        doc?.apellido_paterno,
        doc?.apellido_materno,
      ]
        .filter(Boolean)
        .join(" "),
      docente_codigo: doc?.codigo || "",
      docente_asignado,
      docente_director,

      periodo_clave:
        this.datosMaestros.periodos.find(
          (p) => String(p.id) === String(this.contexto.periodo),
        )?.clave || "",
      fecha_dia: fechaParts.find((p) => p.type === "day")?.value || "",
      fecha_mes: fechaParts.find((p) => p.type === "month")?.value || "",
      fecha_anio: fechaParts.find((p) => p.type === "year")?.value || "",

      ees: this.datosAutoCargados.ee || [],
      tesis: this.datosAutoCargados.tesis || [], // NUEVO
      tutorados: [],
      firmas: this.datosAutoCargados.firmas.map((f) => ({ texto: f.texto })),
      textos_overrides: this.configuracionPanelDerecho.textosEditables,
      ruta_guardado: this.configuracionPanelDerecho.rutaGuardado,
      logotipo_url: this.configuracionPanelDerecho.logotipoUrl,
    };
  }

  limpiarAutoCarga() {
    this.contexto.docente = null;

    const fechaActual = this.datosAutoCargados.fecha;
    const firmasActuales = this.datosAutoCargados.firmas;

    this.datosAutoCargados = {
      ee: [],
      fecha: fechaActual,
      firmas: firmasActuales,
      tesis: [],
    };

    const selEE = document.getElementById("sel-ee");
    if (selEE) {
      selEE.innerHTML = '<option value="">Ninguna</option>';
      selEE.disabled = true;
      selEE.value = "";
    }

    this.actualizarPreview();
    this._tesisRequestId++;
  }

  limpiarTodo() {
    const form = document.getElementById("form-constancia");
    if (form) form.reset();

    this.contexto = {
      tipo: null,
      programa: null,
      periodo: null,
      docente: null,
    };

    this.periodosIncluidos = new Set();
    this.periodosAsignadosDocente = [];
    this._limpiarTesis();

    this.limpiarAutoCarga();
    this._updateTipoHint(null);
    this._cerrarTipoDropdown();

    document
      .getElementById("emission-controls")
      ?.classList.add("hidden");

    this.renderControlPeriodos();

    this.establecerFechaDefault();

    const frame = document.getElementById("preview-frame");
    if (frame) {
      frame.srcdoc = "";
      frame.classList.remove("visible");
    }
    this._setPlaceholder(
      true,
      "Seleccione un tipo de constancia para generar la vista previa.",
    );

    Toast.success("Formulario restablecido", 3000);
  }

  async generarConstancia(e) {
    e.preventDefault();

    if (this._isGenerando) return;

    if (!this.contexto.tipo) {
      Toast.warning("Seleccione un tipo de constancia para continuar.", 6000);
      document.getElementById("tipo-search")?.focus();
      return;
    }

    if (!this.contexto.docente) {
      Toast.warning("Seleccione un docente para continuar.", 6000);
      document.getElementById("docente-search")?.focus();
      return;
    }

    const btn = document.getElementById("btn-generar");
    if (!btn) return;

    const originalState = {
      disabled: btn.disabled,
      html: btn.innerHTML,
      text: btn.textContent,
    };

    this._isGenerando = true;
    btn.disabled = true;
    btn.innerHTML =
      '<i class="fa-solid fa-spinner fa-spin"></i> Generando PDF...';

    try {
      const payload = this._buildPayload();

      if (process?.env?.NODE_ENV === "development") {
        console.log("Payload generarConstancia:", {
          ...payload,
          docente_nombre: payload.docente_nombre,
          firmas: `${payload.firmas.length} firma(s)`,
        });
      }

      const tipo = this.datosMaestros.tipos.find(
        (t) => String(t.id) === String(this.contexto.tipo)
      );

      const config = this._configuracionTipo(tipo?.clave);

      if (config.periodo === "multiple") {
        if (!payload.periodo_ids.length) {
          Toast.warning(
            "Seleccione al menos un periodo para emitir esta constancia.",
            6000
          );
          return;
        }

        if (!payload.ees.length) {
          Toast.error(
            "No se encontraron asignaciones de Experiencias Educativas " +
            "para los periodos seleccionados. Verifique que el docente tenga asignaciones activas.",
            7000
          );
          return;
        }
      }

      if (config.roles) {
        if (!this.contexto.periodo) {
          Toast.warning("Seleccione un periodo para continuar.", 6000);
          return;
        }

        if (!this.tesisSeleccionadaId) {
          Toast.warning("Seleccione un trabajo recepcional para continuar.", 6000);
          return;
        }
      }

      if (!window.electronAPI?.generarConstanciaPDF) {
        throw new Error("API de generación de PDF no disponible");
      }

      const resp = await window.electronAPI.generarConstanciaPDF(payload);

      if (resp?.success) {
        Toast.success(
          `Constancia emitida exitosamente. Folio: ${resp.folio}`,
          8000,
        );

        this._emitirHitoTutorial("constancia-emitida");
      } else {
        const errorMsg = resp?.error || "Error desconocido del servidor";
        console.error("[EmisionModule] Error del servidor:", errorMsg);
        Toast.error(`No se pudo generar la constancia: ${errorMsg}`, 10000);
      }
    } catch (err) {
      console.error("[EmisionModule] Error crítico en generarConstancia:", {
        message: err.message,
        stack: err.stack,
      });

      Toast.error(
        `Error de conexión o procesamiento: ${err.message}. ` +
        "Intente nuevamente o contacte a soporte técnico.",
        10000,
      );
    } finally {
      if (btn && originalState) {
        btn.disabled = originalState.disabled;
        btn.innerHTML = originalState.html;
      }
      this._isGenerando = false;
    }
  }

  _requiereExperienciaEducativa() {
    if (!this.contexto.tipo || !this.datosMaestros.tipos.length) {
      return false;
    }

    const tipoSeleccionado = this.datosMaestros.tipos.find(
      (t) => String(t.id) === String(this.contexto.tipo),
    );

    return Boolean(tipoSeleccionado?.requiere_ee);
  }

  _escapeHtml(str) {
    if (typeof str !== "string") return String(str ?? "");

    const map = {
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#039;",
    };

    return str.replace(/[&<>"']/g, (m) => map[m]);
  }

  destroy() {
    this._limpiarVistaPrevia();

    this._limpiarListenersPrevios();
    this._limpiarToastsResiduales();

    this.datosMaestros = {};
    this.contexto = {};
    this.datosAutoCargados = {};
    this.configuracionPanelDerecho = {};

    if (process?.env?.NODE_ENV === "development") {
      console.log("EmisionModule destruido - recursos liberados");
    }
  }

}
