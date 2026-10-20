// src/renderer/modules/TesisModule.js
import { DataTable } from "../components/DataTable/DataTable.js";
import modalTesisHtml from "../views/partials/modals/modal-tesis.html";
import { FormAutosave } from "../utils/formAutosave.js";
import { UnsavedChangesGuard } from "../utils/unsavedChanges.js";
import { globalConfirm } from "../utils/confirmationModal.js";
import { Toast } from "../components/common/Toast.js";
import { Tooltip } from "../utils/toolTip.js";
import { FechaCompuesta } from "../utils/fechaCompuesta.js";

export class TesisModule {
  constructor() {
    this.data = [];
    this.docentes = [];
    this.alumnos = [];
    this.generaciones = [];
    this.table = null;
    this.modalElement = null;
    this.formAutosave = null;
    this.unsavedGuard = null;
    this.initialized = false;
    this._modalInjected = false;
    this._cleanup = [];
    this._editMode = false;
    this._tooltips = [];
    this.tbodyId = "tabla-tesis-body";
    this.instanceName = "tesisModuleInstance";
    this.ROLES = [
      "director",
      "codirector",
      "presidente",
      "secretario",
      "vocal",
    ];

    this.TIPS = {
      estado:
        "Define la fase del acta. 'En curso' solo requiere dirección; 'Lista para defensa' habilita el jurado; 'Aprobada' exige fecha y resultado.",
      "fecha-examen":
        "Día en que se realizó (o realizará) la defensa. No es la fecha de captura.",
      "hora-examen": "Hora de inicio de la defensa.",
      resultado:
        "Veredicto emitido por el jurado. Escríbelo o elige una sugerencia.",
      generacion: "Generación en la que ingresó el alumno.",
      "periodo-inicio":
        "Periodo en que inició la tesis. Solo se muestran periodos vinculados a la generación seleccionada.",
      "fecha-asignacion":
        "Día en que se asignó al director del trabajo. Puede ser muy anterior al examen.",
    };
  }

  _on(el, event, fn) {
    if (!el) return;
    el.addEventListener(event, fn);
    this._cleanup.push(() => el.removeEventListener(event, fn));
  }

  async init() {
    if (this.initialized) {
      this._cleanup.forEach((fn) => fn());
      this._cleanup = [];
    }
    this._injectModal();
    this._setupTooltips();
    await this._waitForDOM(this.tbodyId);
    await this._loadCatalogs();
    if (!this.data || this.data.length === 0) await this._loadData();
    this._renderTable();
    this._setupTableEvents();
    this._setupSearch();
    this._setupModalEvents();
    window[this.instanceName] = this;
    this.initialized = true;
  }

  _injectModal() {
    if (this._modalInjected || document.getElementById("modal-tesis")) {
      this.modalElement = document.getElementById("modal-tesis");
      this._modalInjected = true;
      return;
    }
    const t = document.createElement("div");
    t.innerHTML = modalTesisHtml;
    document.body.appendChild(t.firstElementChild);
    this.modalElement = document.getElementById("modal-tesis");
    this._modalInjected = true;
    FechaCompuesta.initAll(this.modalElement);
  }

  _setupTooltips() {
    if (!this.modalElement) return;
    this.modalElement.querySelectorAll("[data-tip]").forEach((el) => {
      if (el.dataset.tipBound) return;
      const content = this.TIPS[el.dataset.tip];
      if (!content) return;
      this._tooltips.push(
        new Tooltip({ target: el, content: content, position: "top" }),
      );
      el.dataset.tipBound = "1";
    });
  }

  async _waitForDOM(id, timeout = 2000) {
    const start = Date.now();
    while (Date.now() - start < timeout) {
      if (document.getElementById(id)) return true;
      await new Promise((r) => setTimeout(r, 50));
    }
    return false;
  }

  async _loadCatalogs() {
    try {
      const resultados = await Promise.all([
        window.electronAPI.listarDocentesSelect({}),
        window.electronAPI.obtenerAlumnosSelect(),
        window.electronAPI.listarGeneraciones(),
        window.electronAPI.listarPeriodos(),
      ]);
      this.docentes = (resultados[0] && resultados[0].data) || [];
      this.alumnos = (resultados[1] && resultados[1].data) || [];
      this.generaciones = (resultados[2] && resultados[2].data) || [];
      this.periodos = (resultados[3] && resultados[3].data) || [];
    } catch (e) {
      console.warn("[TesisModule] Error cargando catálogos:", e);
    }
  }

  async _loadData() {
    try {
      const res = await window.electronAPI.obtenerListaTesis();
      if (res && res.success) this.data = res.rows || [];
      else Toast.warning("No se pudieron cargar las actas", 4000);
    } catch (e) {
      console.error("[TesisModule] Error cargando actas:", e);
    }
  }

  _renderTable() {
    const tbody = document.getElementById(this.tbodyId);
    if (!tbody) return;
    const table = tbody.closest("table");

    if (!this.data || this.data.length === 0) {
      if (table) table.classList.remove("table-tesis");
      this.table = null;
      this._renderEmptyState();
      return;
    }

    if (table) table.classList.add("table-tesis");
    if (!this.table) {
      this.table = new DataTable({
        tbodyId: this.tbodyId,
        columns: this._getColumns(),
        expandable: false,
        actions: true,
      });
    }
    this.table.setData(this.data);
  }

  _getColumns() {
    const fmtFecha = (v) => (v ? v.split("-").reverse().join("/") : "-");
    return [
      {
        key: "folio",
        label: "Folio",
        format: (v) => "<strong>" + (v || "-") + "</strong>",
        width: "70px",
      },
      { key: "fecha", label: "Fecha examen", format: fmtFecha },
      { key: "hora", label: "Hora", width: "70px" },
      { key: "alumno_nombre", label: "Alumno" },
      { key: "alumno_matricula", label: "Matrícula" },
      { key: "generacion", label: "Generación" },
      { key: "titulo", label: "Título" },
      { key: "modalidad", label: "Modalidad" },
      { key: "resultado", label: "Resultado" },
      { key: "fecha_asignacion", label: "Fecha asignación", format: fmtFecha },
      { key: "director", label: "Director" },
      { key: "codirector", label: "Codirector" },
      { key: "presidente", label: "Presidente" },
      { key: "secretario", label: "Secretario" },
      { key: "vocal", label: "Vocal" },
      { key: "estado", label: "Estado" },
    ];
  }

  _findTesis(rowId) {
    return this.data.find(
      (x) =>
        String(x.id) === String(rowId) || String(x.folio) === String(rowId),
    );
  }

  _setupTableEvents() {
    const tbody = document.getElementById(this.tbodyId);
    this._on(tbody, "click", (e) => {
      const item = e.target.closest(".context-item");
      if (!item) return;
      e.preventDefault();
      e.stopPropagation();
      document
        .querySelectorAll(".context-menu")
        .forEach((m) => m.classList.add("hidden"));
      const action = item.dataset.action;
      const id = item.dataset.id;
      if (action === "edit") this._openEditFromMenu(id);
      if (action === "toggle") this._toggleEstado(id);
    });
  }

  async _openEditFromMenu(id) {
    const t = this._findTesis(id);
    if (!t) {
      Toast.error("Acta no encontrada", 4000);
      return;
    }
    const det = await window.electronAPI.obtenerDetalleTesis({ id: t.id });
    if (!det || !det.success) {
      Toast.error("No se pudo cargar el detalle de participantes", 6000);
      return;
    }
    const completo = Object.assign({}, t, {
      participantes: det.data.participantes || {},
    });
    this._openModal(completo);
  }

  async _toggleEstado(id) {
    const t = this._findTesis(id);
    if (!t) return;
    const nuevo = t.estado === "cancelada" ? "en_curso" : "cancelada";
    const pregunta =
      nuevo === "cancelada"
        ? "¿Cancelar el acta folio " + t.folio + "?"
        : "¿Reactivar el acta folio " + t.folio + "?";
    const ok = await globalConfirm.ask(pregunta);
    if (!ok) return;
    const res = await window.electronAPI.actualizarEstadoTesis({
      id: t.id,
      nuevoEstado: nuevo,
    });
    if (res && res.success) {
      Toast.success(
        nuevo === "cancelada" ? "Acta cancelada" : "Acta reactivada",
        4000,
      );
      await this._loadData();
      this._renderTable();
    } else {
      Toast.error((res && res.error) || "No se pudo cambiar el estado", 6000);
    }
  }

  async _cargarPeriodosPorGeneracion(generacionId, periodoId = null) {
    const select = document.getElementById("tesis-periodo-inicio");
    if (!select) return;

    const generacion = this.generaciones.find(
      (g) => String(g.id) === String(generacionId),
    );

    select.innerHTML = '<option value="">Seleccione un periodo...</option>';

    if (!generacion) {
      select.disabled = true;
      return;
    }

    const periodosDisponibles = Array.isArray(this.periodos)
      ? this.periodos
      : [];

    const periodoIngreso = periodosDisponibles.find(
      (p) => String(p.id) === String(generacion.periodo_ingreso_id),
    );

    let periodosValidos = periodosDisponibles;

    if (periodoIngreso && periodoIngreso.fecha_inicio) {
      const fechaBase = periodoIngreso.fecha_inicio;

      periodosValidos = periodosDisponibles.filter((p) => {
        return (
          p.fecha_inicio >= fechaBase && p.estado === "activo" && !p.deleted_at
        );
      });

      periodosValidos.sort((a, b) =>
        a.fecha_inicio > b.fecha_inicio ? 1 : -1,
      );
    }

    if (periodosValidos.length === 0) {
      select.innerHTML =
        '<option value="">No hay periodos disponibles posteriores a la generacion de ingreso</option>';
      select.disabled = true;
      return;
    }

    periodosValidos.forEach((p) => {
      const opt = document.createElement("option");
      opt.value = p.id;
      opt.textContent = `${p.clave} - ${p.descripcion}`;
      select.appendChild(opt);
    });

    // NUEVO: Preseleccionar el periodo si se proporcionó
    if (periodoId) {
      console.log(
        "[TesisModule] Intentando preseleccionar periodo:",
        periodoId,
      );
      select.value = String(periodoId); // Asegurar que sea string para la comparación

      if (select.value !== String(periodoId)) {
        console.warn(
          "[TesisModule] El periodo guardado NO está en la lista filtrada o no coincide.",
        );
        console.log(
          "[TesisModule] Opciones disponibles en el select:",
          Array.from(select.options).map((o) => o.value),
        );
      } else {
        console.log("[TesisModule] Periodo preseleccionado correctamente.");
      }
    }

    select.disabled = false;
  }

  _setupSearch() {
    const input = document.getElementById("buscador-tesis");
    this._on(input, "input", (e) => {
      const txt = e.target.value.toLowerCase().trim();
      if (!txt) {
        if (this.table) this.table.setData(this.data);
        return;
      }
      const filtered = this.data.filter((t) => {
        const folio = String(t.folio || "");
        const alumno = (t.alumno_nombre || "").toLowerCase();
        const titulo = (t.titulo || "").toLowerCase();
        return (
          folio.includes(txt) || alumno.includes(txt) || titulo.includes(txt)
        );
      });
      if (this.table) this.table.setData(filtered);
    });
  }

  _setupModalEvents() {
    const btnNuevo = document.getElementById("btn-nueva-tesis");
    this._on(btnNuevo, "click", (e) => {
      e.preventDefault();
      this._openModal();
    });

    const intentarCerrar = async () => {
      if (this.unsavedGuard && this.unsavedGuard.hasUnsavedChanges) {
        const ok = await globalConfirm.ask(
          "Tienes cambios sin guardar. ¿Salir sin guardar?",
        );
        if (!ok) return;
      }
      this._ejecutarCierre();
    };

    const btnClose = this.modalElement
      ? this.modalElement.querySelector(".btn-close")
      : null;
    this._on(btnClose, "click", intentarCerrar);
    this._on(
      document.getElementById("btn-cancelar-tesis"),
      "click",
      intentarCerrar,
    );
    this._on(this.modalElement, "click", (e) => {
      if (e.target === this.modalElement) intentarCerrar();
    });

    const btnSave = document.getElementById("btn-guardar-tesis");
    this._on(btnSave, "click", async (e) => {
      e.preventDefault();
      await this._saveTesis();
    });

    const onAssignmentModalClosed = () => {
      const currentAlumnoId = document.getElementById("tesis-alumno")?.value;
      if (currentAlumnoId) {
        this._actualizarGeneracionDesdeAlumno(parseInt(currentAlumnoId, 10));
      }
    };

    window.addEventListener("assignmentModalClosed", onAssignmentModalClosed);
    this._cleanup.push(() =>
      window.removeEventListener(
        "assignmentModalClosed",
        onAssignmentModalClosed,
      ),
    );
  }

  _ejecutarCierre() {
    if (this.unsavedGuard) this.unsavedGuard.destroy();
    this.unsavedGuard = null;
    if (this.formAutosave) this.formAutosave.clear();
    this.formAutosave = null;
    const form = document.getElementById("form-tesis");
    if (form) form.reset();
    if (this.modalElement) this.modalElement.classList.add("hidden");
  }

  _renderParticipantes(vals) {
    const grupos = [
      {
        cont: "part-director",
        roles: ["director", "codirector"],
        opcionales: ["codirector"],
      },
      {
        cont: "part-jurado",
        roles: ["presidente", "secretario", "vocal"],
        opcionales: [],
      },
    ];

    grupos.forEach((g) => {
      const wrap = document.getElementById(g.cont);
      if (!wrap) return;
      wrap.innerHTML = "";

      g.roles.forEach((rol) => {
        const v = vals[rol] || {};
        const div = document.createElement("div");
        div.className = "form-group";
        const etiqueta =
          rol.charAt(0).toUpperCase() +
          rol.slice(1) +
          (g.opcionales.includes(rol) ? " (opcional)" : "");

        let options = `<option value="">Sin ${rol}</option>`;
        this.docentes.forEach((d) => {
          const sel =
            v.docente_id != null && String(v.docente_id) === String(d.id)
              ? " selected"
              : "";
          options += `<option value="${d.id}"${sel}>${d.apellido_paterno || ""} ${d.nombres || ""}</option>`;
        });
        const extSel = v.docente_id == null && v.nombre ? " selected" : "";
        options += `<option value="externo"${extSel}>Externo</option>`;

        div.innerHTML =
          `<label>${etiqueta}</label>` +
          `<select class="form-control part-select" data-rol="${rol}">${options}</select>` +
          `<input type="text" class="form-control part-externo hidden" data-rol="${rol}" placeholder="Nombre del externo" value="${v.nombre || ""}">`;

        const selEl = div.querySelector(".part-select");
        const extEl = div.querySelector(".part-externo");
        const sync = () =>
          extEl.classList.toggle("hidden", selEl.value !== "externo");
        selEl.addEventListener("change", sync);
        sync();
        wrap.appendChild(div);
      });
    });
  }

  _renderGeneracionDropdown(query = "") {
    const dd = document.getElementById("tesis-generacion-dropdown");
    if (!dd) return;

    const q = (query || "").toLowerCase().trim();
    const opciones = this.generaciones.filter((g) =>
      `${g.nombre} ${g.clave || ""}`.toLowerCase().includes(q),
    );

    dd.innerHTML = "";

    if (opciones.length === 0) {
      dd.classList.add("hidden");
      return;
    }

    opciones.forEach((g) => {
      const item = document.createElement("div");
      item.className = "dd-item";
      item.textContent = g.nombre;

      item.addEventListener("mousedown", (e) => e.preventDefault());
      item.addEventListener("click", () => {
        this._seleccionarGeneracion(g);
      });

      dd.appendChild(item);
    });

    dd.classList.remove("hidden");
  }

  _seleccionarGeneracion(g) {
    const input = document.getElementById("tesis-generacion-buscador");
    const hidden = document.getElementById("tesis-generacion-id");

    if (input) input.value = g.nombre;
    if (hidden) hidden.value = g.id;

    this._cerrarGeneracionDropdown();
    this._cargarPeriodosPorGeneracion(g.id);
  }

  _cerrarGeneracionDropdown() {
    const dd = document.getElementById("tesis-generacion-dropdown");
    if (dd) dd.classList.add("hidden");
  }

  _sincronizarUIEstado(estado) {
    const esCancelada = estado === "cancelada";
    const habilitaJurado = estado === "en_defensa" || estado === "aprobada";
    const habilitaExamen = habilitaJurado; // fecha/hora opcionales; resultado se exige al aprobar

    this._setSeccion("base", !esCancelada);
    this._setSeccion("direccion", !esCancelada);
    this._setSeccion("jurado", habilitaJurado);
    this._setSeccion("examen", habilitaExamen);
  }

  _setSeccion(nombre, habilitada) {
    document.querySelectorAll(`[data-seccion="${nombre}"]`).forEach((el) => {
      const esControl = el.matches("input,select,textarea");
      const controles = esControl
        ? [el]
        : [...el.querySelectorAll("input,select,textarea")];
      controles.forEach((c) => (c.disabled = !habilitada));
      if (!esControl) el.classList.toggle("seccion-bloqueada", !habilitada);
    });
  }

  _actualizarGeneracionDesdeAlumno(alumnoId, periodoId = null) {
    const display = document.getElementById("tesis-generacion-display");
    const hidden = document.getElementById("tesis-generacion-id");
    const group = document.getElementById("group-generacion");
    const selectPeriodo = document.getElementById("tesis-periodo-inicio");
    const btnIr = document.getElementById("btn-editar-alumno-generacion");

    if (!display || !hidden || !group) return;

    display.value = "";
    display.placeholder = "Se carga automáticamente al seleccionar un alumno";
    hidden.value = "";
    group.classList.remove("fc-error");

    if (selectPeriodo) {
      selectPeriodo.innerHTML = '<option value="">Cargando...</option>';
      selectPeriodo.disabled = true;
    }

    if (btnIr) {
      btnIr.style.display = "none";
      const newBtn = btnIr.cloneNode(true);
      btnIr.parentNode.replaceChild(newBtn, btnIr);
    }

    if (!alumnoId) return;

    // 2. Buscar el alumno en caché
    const alumno = this.alumnos.find((a) => String(a.id) === String(alumnoId));
    if (!alumno) return;

    // 3. Si el caché no tiene generacion_id, consultar a la BD
    if (!alumno.generacion_id) {
      window.electronAPI
        .obtenerGeneracionDeAlumno({ alumnoId: alumno.id })
        .then((res) => {
          if (res?.success && res.data && res.data.length > 0) {
            const gen = res.data[0];
            alumno.generacion_id = gen.id;
            alumno.generacion_nombre = gen.nombre;
            this._actualizarGeneracionDesdeAlumno(alumnoId, periodoId);
          } else {
            this._mostrarErrorGeneracion(alumno, btnIr);
          }
        })
        .catch((err) => {
          console.error("Error consultando generación del alumno:", err);
          this._mostrarErrorGeneracion(alumno, btnIr);
        });
      return;
    }

    const generacion = this.generaciones.find(
      (g) => String(g.id) === String(alumno.generacion_id),
    );
    if (!generacion) {
      display.value = "Generación no encontrada en catálogo";
      group.classList.add("fc-error");
      return;
    }

    // 5. CASO ÉXITO: mostrar generación y cargar periodos
    display.value = generacion.nombre;
    hidden.value = generacion.id;
    group.classList.remove("fc-error");

    if (selectPeriodo) {
      this._cargarPeriodosPorGeneracion(generacion.id, periodoId);
    }
  }
  _mostrarErrorGeneracion(alumno, btnIr) {
    const display = document.getElementById("tesis-generacion-display");
    const group = document.getElementById("group-generacion");

    display.value = "Sin generación registrada";
    display.placeholder = "Sin generación registrada";
    group.classList.add("fc-error");

    const currentBtn = document.getElementById("btn-editar-alumno-generacion");

    if (currentBtn) {
      currentBtn.style.display = "inline-flex";
      currentBtn.addEventListener("click", () => {
        if (window.assignmentModal) {
          const nombreCompleto =
            [alumno.nombres, alumno.apellido_paterno, alumno.apellido_materno]
              .filter((p) => p && p.trim())
              .join(" ")
              .trim() || alumno.matricula;

          window.assignmentModal.open({
            entityType: "alumno",
            entityId: alumno.id,
            entityName: nombreCompleto,
            matricula: alumno.matricula,
          });
        } else {
          Toast.warning("El módulo de asignaciones no está disponible", 4000);
        }
      });
    }
  }

  async _openModal(t) {
    const modal = this.modalElement;
    const form = document.getElementById("form-tesis");
    if (!modal || !form) return;

    FechaCompuesta.initAll(modal);

    this._editMode = Boolean(t);
    form.reset();
    this.unsavedGuard = new UnsavedChangesGuard("#form-tesis");
    this.formAutosave = new FormAutosave("form-tesis", "tesis-form");

    const set = (id, v) => {
      const el = document.getElementById(id);
      if (el) el.value = v == null ? "" : v;
    };

    set("tesis-id", t ? t.id : "");
    set("tesis-folio", t ? t.folio : "");
    set("tesis-hora", t ? t.hora : "");
    set("tesis-estado", t ? t.estado || "en_curso" : "en_curso");
    set("tesis-modalidad", t ? t.modalidad || "tesis" : "tesis");
    set("tesis-resultado", t ? t.resultado : "");
    set("tesis-titulo", t ? t.titulo : "");

    FechaCompuesta.setISO("tesis-fecha", t ? t.fecha : "");
    FechaCompuesta.setISO(
      "tesis-fecha-asignacion",
      t ? t.fecha_asignacion : "",
    );
    FechaCompuesta.setISO(
      "tesis-fecha-asignacion-jurado",
      t ? t.fecha_asignacion_jurado : "",
    );

    // 1. Cargar Alumnos y asignar listener de cambio
    const selAl = document.getElementById("tesis-alumno");
    if (selAl) {
      let html = '<option value="">Seleccione alumno...</option>';
      if (this.alumnos.length === 0) {
        html += '<option value="" disabled>No hay alumnos registrados</option>';
      }
      this.alumnos.forEach((a) => {
        const s = t && String(t.alumno_id) === String(a.id) ? " selected" : "";
        html += `<option value="${a.id}"${s}>${a.matricula} - ${a.apellido_paterno || ""} ${a.nombres || ""}</option>`;
      });

      const newSelAl = selAl.cloneNode(true);
      selAl.parentNode.replaceChild(newSelAl, selAl);

      newSelAl.innerHTML = html;
      newSelAl.addEventListener("change", (e) => {
        this._actualizarGeneracionDesdeAlumno(
          e.target.value ? parseInt(e.target.value, 10) : null,
          null,
        );
      });
    }

    // 2. Cargar Generación y Periodos basados en el alumno seleccionado (al abrir el modal)
    const alumnoIdInicial = t ? t.alumno_id : null;
    const periodoIdInicial = t ? t.periodo_inicio_id : null;

    console.log("[TesisModule] Datos de la tesis al abrir modal:", t);
    console.log("[TesisModule] periodoIdInicial detectado:", periodoIdInicial);

    this._actualizarGeneracionDesdeAlumno(alumnoIdInicial, periodoIdInicial);

    // 3. Renderizar participantes
    this._renderParticipantes(t && t.participantes ? t.participantes : {});
    if (t && this.formAutosave) this.formAutosave.clear();

    // 4. Estado y sincronización UI
    const estadoInicial = t ? t.estado || "en_curso" : "en_curso";
    const selEstado = document.getElementById("tesis-estado");
    if (selEstado) selEstado.value = estadoInicial;

    this._sincronizarUIEstado(estadoInicial);

    if (selEstado) {
      selEstado.onchange = (e) => this._sincronizarUIEstado(e.target.value);
    }

    modal.classList.remove("hidden");
    setTimeout(() => {
      const el = document.getElementById("tesis-titulo");
      if (el) el.focus();
    }, 100);
  }

  async _saveTesis() {
    const get = (id) => {
      const el = document.getElementById(id);
      return el && el.value ? el.value.trim() : "";
    };

    // 1. Validar formato de fechas (días, meses, años válidos)
    const erroresFecha = FechaCompuesta.obtenerErrores([
      "tesis-fecha",
      "tesis-fecha-asignacion",
      "tesis-fecha-asignacion-jurado",
    ]);
    if (erroresFecha.length > 0) {
      Toast.warning(erroresFecha[0].mensaje, 6000);
      return;
    }

    const alumnoId = get("tesis-alumno");
    if (!alumnoId) {
      Toast.warning("Seleccione un alumno", 4000);
      return;
    }

    const generacionId = get("tesis-generacion-id");
    if (!generacionId) {
      Toast.warning(
        "El alumno seleccionado no tiene generación registrada. Asigne una generación para continuar.",
        4000,
      );
      return;
    }

    const estado = get("tesis-estado") || "en_curso";

    // Capturar valores de fechas y resultado para validaciones
    const fechaAsignacion = get("tesis-fecha-asignacion");
    const fechaAsignacionJurado = get("tesis-fecha-asignacion-jurado");
    const fechaExamen = get("tesis-fecha");
    const resultado = get("tesis-resultado");

    // 2. Validaciones de roles
    const tieneRol = (r) =>
      Boolean(document.querySelector(`.part-select[data-rol="${r}"]`)?.value);
    const tieneDirector = tieneRol("director");
    const juradoCompleto =
      tieneRol("presidente") && tieneRol("secretario") && tieneRol("vocal");

    // 3. Validaciones de negocio según el estado del acta
    if (estado !== "cancelada") {
      // Para cualquier acta activa, el director y su fecha de asignación son obligatorios
      if (!tieneDirector) {
        Toast.warning(
          "Toda acta activa requiere al menos un director asignado.",
          4000,
        );
        return;
      }
      if (!fechaAsignacion) {
        Toast.warning(
          "Debe registrar la fecha de asignación del director.",
          4000,
        );
        return;
      }
    }

    if (estado === "en_defensa" || estado === "aprobada") {
      // Si ya está lista para defensa o aprobada, el jurado y su fecha son obligatorios
      if (!juradoCompleto) {
        Toast.warning(
          "Para este estado, el jurado debe estar completo (Presidente, Secretario y Vocal).",
          6000,
        );
        return;
      }
      if (!fechaAsignacionJurado) {
        Toast.warning(
          "Debe registrar la fecha de designación del jurado.",
          4000,
        );
        return;
      }
    }

    if (estado === "aprobada") {
      // Si está aprobada, el examen ya ocurrió, por lo que fecha y resultado son obligatorios
      if (!fechaExamen) {
        Toast.warning("Un acta aprobada requiere la fecha del examen.", 4000);
        return;
      }
      if (!resultado) {
        Toast.warning(
          "Un acta aprobada requiere especificar el resultado.",
          4000,
        );
        return;
      }
    }

    // 4. Construir el objeto de participantes
    const alumno = this.alumnos.find((a) => String(a.id) === String(alumnoId));
    const participantes = [];

    document.querySelectorAll(".part-select").forEach((selEl) => {
      const rol = selEl.dataset.rol;
      const extEl = document.querySelector(
        '.part-externo[data-rol="' + rol + '"]',
      );

      if (selEl.value === "externo") {
        const nombre = extEl && extEl.value ? extEl.value.trim() : "";
        if (nombre)
          participantes.push({ rol: rol, docente_id: null, nombre: nombre });
      } else if (selEl.value) {
        const d = this.docentes.find(
          (x) => String(x.id) === String(selEl.value),
        );
        if (d) {
          participantes.push({
            rol: rol,
            docente_id: d.id,
            nombre: (d.apellido_paterno || "") + " " + (d.nombres || ""),
          });
        }
      }
    });

    // 5. Armar payload
    const datos = {
      id:
        this._editMode && get("tesis-id")
          ? parseInt(get("tesis-id"), 10)
          : null,
      alumno_id: parseInt(alumnoId, 10),
      alumno_nombre:
        (alumno.apellido_paterno || "") + " " + (alumno.nombres || ""),
      alumno_matricula: alumno.matricula,
      fecha: fechaExamen || null,
      hora: get("tesis-hora") || null,
      modalidad: get("tesis-modalidad") || "tesis",
      resultado: resultado || null,
      titulo: get("tesis-titulo") || null,
      generacion_id: parseInt(generacionId, 10) || null,
      periodo_inicio_id:
        parseInt(get("tesis-periodo-inicio") || "0", 10) || null,
      fecha_asignacion: fechaAsignacion || null,
      fecha_asignacion_jurado: fechaAsignacionJurado || null,
      estado: estado,
      participantes: participantes,
    };

    // 6. Ejecutar guardado
    const btnSave = document.getElementById("btn-guardar-tesis");
    const original = btnSave ? btnSave.innerHTML : "";
    if (btnSave) {
      btnSave.disabled = true;
      btnSave.innerHTML =
        '<i class="fa-solid fa-spinner fa-spin"></i> Guardando...';
    }

    try {
      const res = await window.electronAPI.guardarTesis(datos);
      if (res && res.success) {
        Toast.success(
          datos.id
            ? "Acta actualizada correctamente"
            : "Acta registrada correctamente",
          4000,
        );
        this._ejecutarCierre();
        await this._loadData();
        this._renderTable();
      } else {
        Toast.error((res && res.error) || "No se pudo guardar el acta", 6000);
      }
    } catch (error) {
      console.error("Error guardando acta:", error);
      Toast.error("Error de conexión con la base de datos", 6000);
    } finally {
      if (btnSave) {
        btnSave.disabled = false;
        btnSave.innerHTML = original;
      }
    }
  }

  _renderEmptyState() {
    const tbody = document.getElementById(this.tbodyId);
    if (!tbody) return;
    tbody.innerHTML =
      '<tr><td colspan="15" style="text-align:center; padding:50px; color:var(--text-muted);">' +
      '<i class="fa-solid fa-file-signature" style="font-size:2.5rem; margin:0 auto 15px auto; display:block; opacity:0.6;"></i>' +
      '<p style="margin:0;">No hay actas registradas</p>' +
      "</td></tr>";
  }

  destroy() {
    this._cleanup.forEach((fn) => fn());
    this._cleanup = [];
    (this._tooltips || []).forEach((t) => t.destroy());
    this._tooltips = [];
    if (this.unsavedGuard) this.unsavedGuard.destroy();
    this.unsavedGuard = null;
    if (this.formAutosave) this.formAutosave.clear();
    this.formAutosave = null;
    delete window[this.instanceName];
    this.table = null;
    this.modalElement = null;
    this._modalInjected = false;
    this.initialized = false;
  }
}
