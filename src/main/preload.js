//src/main/preload.js
const { contextBridge, ipcRenderer } = require("electron");

console.log("[PRELOAD] Script iniciado...");

if (!process.contextIsolated) {
  console.error("[PRELOAD] Error: contextIsolation debe estar activado.");
  throw new Error("Context Isolation fallo. Revisa main.js");
}

try {
  console.log("[PRELOAD] Exponiendo electronAPI...");

  contextBridge.exposeInMainWorld("electronAPI", {


    // ==========================================
    // 1. AUTENTICACIÓN
    // ==========================================

    loginUser: (creds) =>
      ipcRenderer.invoke('login-user', creds),

    getSession: () =>
      ipcRenderer.invoke('get-session'),

    logoutUser: () =>
      ipcRenderer.invoke('logout-user'),

    getSetupStatus: () =>
      ipcRenderer.invoke('get-setup-status'),

    createInitialUser: (data) =>
      ipcRenderer.invoke('create-initial-user', data),

    createUser: (data) =>
      ipcRenderer.invoke('create-user', data),

    getAccounts: (data) =>
      ipcRenderer.invoke('get-accounts', data),

    setAccountStatus: (data) =>
      ipcRenderer.invoke('set-account-status', data),

    // Seguridad de cuenta
    changeOwnPassword: (data) =>
      ipcRenderer.invoke('change-own-password', data),

    issueRecoveryCode: () =>
      ipcRenderer.invoke('issue-recovery-code'),

    verifyRecoveryCode: (data) =>
      ipcRenderer.invoke('verify-recovery-code', data),

    completePasswordRecovery: (data) =>
      ipcRenderer.invoke('complete-password-recovery', data),

    regenerateInitialCredentials: (data) =>
      ipcRenderer.invoke('regenerate-initial-credentials', data),

    // ==========================================
    // 2. GESTIÓN DE DOCENTES
    // ==========================================
    guardarDocente: (datos) => {
      console.log("[PRELOAD] Guardando docente:", datos.nombres);
      return ipcRenderer.invoke("guardar-docente", datos);
    },
    listarDocentes: () => {
      console.log("[PRELOAD] Obteniendo lista de docentes...");
      return ipcRenderer.invoke("obtener-docentes");
    },
    eliminarDocente: (id) => {
      console.log("[PRELOAD] Eliminando docente ID:", id);
      return ipcRenderer.invoke("eliminar-docente", id);
    },
    actualizarEstadoDocente: (data) =>
      ipcRenderer.invoke("actualizar-estado-docente", data),
    // ==========================================
    // 3. EMISIÓN DE CONSTANCIAS
    // ==========================================
    obtenerDatosConstancia: () => {
      console.log("[PRELOAD] Solicitando datos maestros para constancias...");
      return ipcRenderer.invoke("obtener-datos-constancia");
    },
    previsualizarConstancia: (payload) =>
      ipcRenderer.invoke("previsualizar-constancia", payload),
    guardarConstancia: (datos) => {
      console.log(
        "[PRELOAD] Generando constancia para docente ID:",
        datos.docente_id,
      );
      return ipcRenderer.invoke("guardar-constancia", datos);
    },
    obtenerDatosDocenteContexto: (params) =>
      ipcRenderer.invoke("obtener-datos-docente-contexto", params),
    generarConstanciaPDF: (payload) =>
      ipcRenderer.invoke("generar-constancia-pdf", payload),

    // FIRMANTES
    listarFirmantes: () => ipcRenderer.invoke("listar-firmantes"),
    guardarFirmante: (d) => ipcRenderer.invoke("guardar-firmante", d),
    eliminarFirmante: (id) => ipcRenderer.invoke("eliminar-firmante", id),

    // ==========================================
    // 4. BIBLIOTECA DE CONSTANCIAS
    // ==========================================
    obtenerBibliotecaConstancias: () => {
      console.log("[PRELOAD] Solicitando biblioteca de constancias...");
      return ipcRenderer.invoke("obtener-biblioteca-constancias");
    },

    abrirArchivoPDF: (ruta) => {
      console.log("[PRELOAD] Abriendo archivo PDF:", ruta);
      return ipcRenderer.invoke("abrir-archivo-pdf", ruta);
    },

    // ==========================================
    // 5. HISTORIAL Y AUDITORÍA
    // ==========================================
    obtenerHistorial: () => {
      console.log("[PRELOAD] Solicitando historial de auditoria...");
      return ipcRenderer.invoke("obtener-historial");
    },

    // ==========================================
    // 6. CATÁLOGOS ADICIONALES (EE, PERIODOS, PROGRAMAS)
    // ==========================================
    listarEE: () => {
      console.log("[PRELOAD] Obteniendo lista de EE...");
      return ipcRenderer.invoke("obtener-ee");
    },
    guardarEE: (datos) => {
      console.log("[PRELOAD] Guardando EE:", datos.nombre);
      return ipcRenderer.invoke("guardar-ee", datos);
    },

    actualizarEstadoEE: (data) =>
      ipcRenderer.invoke("actualizar-estado-ee", data),

    listarPeriodos: () => {
      return ipcRenderer.invoke("listar-periodos");
    },

    actualizarEstadoPeriodo: (data) =>
      ipcRenderer.invoke("actualizar-estado-periodo", data),
    guardarPeriodo: (datos) => {
      console.log("[PRELOAD] Guardando periodo:", datos.clave);
      return ipcRenderer.invoke("guardar-periodo", datos);
    },

    listarProgramas: () => {
      console.log("[PRELOAD] Obteniendo lista de programas...");
      return ipcRenderer.invoke("obtener-programas");
    },
    guardarPrograma: (datos) => {
      console.log("[PRELOAD] Guardando programa:", datos.nombre);
      return ipcRenderer.invoke("guardar-programa", datos);
    },

    // ==========================================
    // 7. TIPOS DE CONSTANCIA
    // ==========================================
    listarTiposConstancia: () => {
      console.log("[PRELOAD] Obteniendo lista de tipos de constancia...");
      return ipcRenderer.invoke("listar-tipos-constancia");
    },
    guardarTipoConstancia: (datos) => {
      console.log("[PRELOAD] Guardando tipo de constancia:", datos.nombre);
      return ipcRenderer.invoke("guardar-tipo-constancia", datos);
    },
    eliminarTipoConstancia: (id) => {
      console.log("[PRELOAD] Eliminando tipo de constancia ID:", id);
      return ipcRenderer.invoke("eliminar-tipo-constancia", id);
    },

    // ==========================================
    // 8. GESTIÓN DE ALUMNOS
    // ==========================================
    listarAlumnos: () => {
      console.log("[PRELOAD] Obteniendo lista de alumnos...");
      return ipcRenderer.invoke("obtener-alumnos");
    },

    guardarAlumno: (datos) => {
      console.log("[PRELOAD] Guardando alumno:", datos.nombres);
      return ipcRenderer.invoke("guardar-alumno", datos);
    },

    actualizarEstadoAlumno: (data) =>
      ipcRenderer.invoke("actualizar-estado-alumno", data),

    eliminarAlumno: (id) => {
      console.log("[PRELOAD] Eliminando alumno ID:", id);
      return ipcRenderer.invoke("eliminar-alumno", id);
    },

    // ==========================================
    // 9. PLANES DE ESTUDIO
    // ==========================================
    listarPlanes: () => {
      console.log("[PRELOAD] Obteniendo lista de planes de estudio...");
      return ipcRenderer.invoke("obtener-planes");
    },
    guardarPlan: (datos) => {
      console.log("[PRELOAD] Guardando plan:", datos.clave);
      return ipcRenderer.invoke("guardar-plan", datos);
    },
    cambiarEstadoPlan: (id, estado) => {
      console.log(`[PRELOAD] Cambiando estado de plan ${id} a ${estado}`);
      return ipcRenderer.invoke("cambiar-estado-plan", id, estado);
    },
    eliminarPlan: (id) => {
      console.log("[PRELOAD] Eliminando plan ID:", id);
      return ipcRenderer.invoke("eliminar-plan", id);
    },

    // ==========================================
    // 10. SEMESTRES
    // ==========================================
    listarSemestres: () => {
      console.log("[PRELOAD] Obteniendo lista de semestres...");
      return ipcRenderer.invoke("obtener-semestres");
    },
    guardarSemestre: (datos) => {
      console.log("[PRELOAD] Guardando semestre:", datos.clave);
      return ipcRenderer.invoke("guardar-semestre", datos);
    },

    // ==========================================
    // 11. GENERACIONES
    // ==========================================
    listarGeneraciones: () => {
      console.log("[PRELOAD] Obteniendo lista de generaciones...");
      return ipcRenderer.invoke("obtener-generaciones");
    },
    guardarGeneracion: (datos) => {
      console.log("[PRELOAD] Guardando generación:", datos.clave);
      return ipcRenderer.invoke("guardar-generacion", datos);
    },
    obtenerDatosSelectsGeneracion: () => {
      console.log("[PRELOAD] Obteniendo datos para selects de generación...");
      return ipcRenderer.invoke("obtener-datos-selects-generacion");
    },
    cambiarEstadoGeneracion: (d) =>
      ipcRenderer.invoke("cambiar-estado-generacion", d),

    listarPeriodosSelect: () => ipcRenderer.invoke("listarPeriodosSelect"),
    listarDocentesSelect: (params) =>
      ipcRenderer.invoke("listarDocentesSelect", params),
    listarAlumnosDisponibles: (params) =>
      ipcRenderer.invoke("listarAlumnosDisponibles", params),
    listarEEDisponibles: (params) =>
      ipcRenderer.invoke("listarEEDisponibles", params),
    obtenerPeriodosConAsignacion: (d) =>
      ipcRenderer.invoke("obtener-periodos-con-asignacion", d),
    obtenerAsignacionesMulti: (data) =>
      ipcRenderer.invoke("obtener-asignaciones-multi", data),

    // Tutoría
    asignarTutor: (data) => ipcRenderer.invoke("asignarTutor", data),
    removerTutor: (data) => ipcRenderer.invoke("removerTutor", data),
    obtenerTutorados: (params) =>
      ipcRenderer.invoke("obtenerTutorados", params),
    actualizarFechaAsignacionTutor: (data) =>
      ipcRenderer.invoke("actualizarFechaAsignacionTutor", data),

    // Docente-EE
    asignarEEAdocente: (data) => ipcRenderer.invoke("asignarEEAdocente", data),
    removerDocenteEE: (data) => ipcRenderer.invoke("removerDocenteEE", data),
    obtenerEEDelDocente: (params) =>
      ipcRenderer.invoke("obtenerEEDelDocente", params),

    // =========================================
    // GENERACIÓN ↔ ALUMNO (relación permanente)
    // =========================================
    listarGeneracionesSelect: () =>
      ipcRenderer.invoke("listarGeneracionesSelect"),
    obtenerGeneracionDeAlumno: (p) =>
      ipcRenderer.invoke("obtenerGeneracionDeAlumno", p),
    obtenerAlumnosDeGeneracion: (p) =>
      ipcRenderer.invoke("obtenerAlumnosDeGeneracion", p),
    listarAlumnosSinGeneracion: () =>
      ipcRenderer.invoke("listarAlumnosSinGeneracion"),
    asignarGeneracionAlumno: (d) =>
      ipcRenderer.invoke("asignarGeneracionAlumno", d),
    removerGeneracionDeAlumno: (d) =>
      ipcRenderer.invoke("removerGeneracionDeAlumno", d),

    //planes
    obtenerGeneracionesDePlan: (p) =>
      ipcRenderer.invoke("obtenerGeneracionesDePlan", p),

    // Gestión de Entidad-Periodo (usando tablas existentes)
    obtenerPeriodosDeEntidad: (params) =>
      ipcRenderer.invoke("obtener-periodos-de-entidad", params),
    agregarEntidadAPeriodo: (params) =>
      ipcRenderer.invoke("agregar-entidad-a-periodo", params),
    removerEntidadDePeriodo: (params) =>
      ipcRenderer.invoke("remover-entidad-de-periodo", params),

    // Contexto Alumno: Obtener su tutor
    obtenerTutorDeAlumno: (params) =>
      ipcRenderer.invoke("obtenerTutorDeAlumno", params),
    obtenerEEDeAlumno: (params) =>
      ipcRenderer.invoke("obtenerEEDeAlumno", params),

    // Contexto EE: Obtener su docente y actualizar carga
    obtenerDocenteDeEE: (params) =>
      ipcRenderer.invoke("obtenerDocenteDeEE", params),
    actualizarRelacionDocenteEE: (data) =>
      ipcRenderer.invoke("actualizarRelacionDocenteEE", data),
    obtenerEstadisticasEE: (params) =>
      ipcRenderer.invoke("obtenerEstadisticasEE", params),
    actualizarEstadisticasEE: (data) =>
      ipcRenderer.invoke("actualizarEstadisticasEE", data),

    // Alias para consistencia en el frontend
    listarDocentesDisponibles: (params) =>
      ipcRenderer.invoke("listarDocentesSelect", params),

    // Tesis
    obtenerListaTesis: () => ipcRenderer.invoke("obtener-lista-tesis"),
    guardarTesis: (d) => ipcRenderer.invoke("guardar-tesis", d),
    actualizarEstadoTesis: (d) =>
      ipcRenderer.invoke("actualizar-estado-tesis", d),
    obtenerAlumnosSelect: () => ipcRenderer.invoke("obtener-alumnos-select"),
    obtenerDetalleTesis: (d) => ipcRenderer.invoke("obtener-detalle-tesis", d),
    obtenerParticipacionesTesisDocente: (params) =>
      ipcRenderer.invoke("obtener-participaciones-tesis-docente", params),
    obtenerPeriodosTesisDocente: (data) =>
      ipcRenderer.invoke("obtener-periodos-tesis-docente", data),

    // EVENTOS ACADÉMICOS
    listarEventosAcademicos: () => {
      console.log("[PRELOAD] Obteniendo lista de eventos académicos...");
      return ipcRenderer.invoke("obtener-eventos-academicos");
    },
    guardarEventoAcademico: (datos) => {
      console.log("[PRELOAD] Guardando evento académico:", datos.nombre);
      return ipcRenderer.invoke("guardar-evento-academico", datos);
    },
    actualizarEstadoEventoAcademico: (data) =>
      ipcRenderer.invoke("actualizar-estado-evento-academico", data),
    eliminarEventoAcademico: (id) =>
      ipcRenderer.invoke("eliminar-evento-academico", id),

    // EVENTO ↔ DOCENTE
    obtenerParticipantesEvento: (eventoId) =>
      ipcRenderer.invoke("obtener-participantes-evento", eventoId),
    asignarDocenteEvento: (datos) =>
      ipcRenderer.invoke("asignar-docente-evento", datos),
    actualizarParticipacionEvento: (datos) =>
      ipcRenderer.invoke("actualizar-participacion-evento", datos),
    actualizarEstadoParticipacionEvento: (data) =>
      ipcRenderer.invoke("actualizar-estado-participacion-evento", data),
    listarTiposParticipacionEvento: () =>
      ipcRenderer.invoke("obtener-tipos-participacion-evento"),

    // CONFIGURACIÓN
    obtenerConfig: () => ipcRenderer.invoke("obtener-config"),
    guardarConfig: (data) => ipcRenderer.invoke("guardar-config", data),
    seleccionarDirectorio: () => ipcRenderer.invoke("seleccionar-directorio"),
    seleccionarArchivoImagen: () =>
      ipcRenderer.invoke("seleccionar-archivo-imagen"),

    obtenerTextosPlantilla: () =>
      ipcRenderer.invoke("obtener-textos-plantilla"),
    guardarTextoPlantilla: (data) =>
      ipcRenderer.invoke("guardar-texto-plantilla", data),
    obtenerRecursos: () => ipcRenderer.invoke("obtener-recursos"),
    subirRecurso: (rutaArchivo) =>
      ipcRenderer.invoke("subir-recurso", rutaArchivo),
    guardarLogotipo: (data) => ipcRenderer.invoke("guardar-logotipo", data),
    obtenerLogotipos: () => ipcRenderer.invoke("obtener-logotipos"),
  });

  console.log(
    "[PRELOAD] electronAPI expuesto correctamente con todos los modulos.",
  );
} catch (error) {
  console.error("[PRELOAD] Error fatal al exponer API:", error);
  throw error;
}
