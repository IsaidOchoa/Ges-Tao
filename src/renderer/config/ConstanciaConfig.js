// src/renderer/config/ConstanciaConfig.js
export const TIPOS_CONFIG = {
  // ─── SOLO PERIODOS ─────────────────────────────────────────────
  EE: {
    nombre: "Impartición de Experiencia Educativa",
    campos: [
      {
        id: "periodos",
        tipo: "multi-select",
        label: "Periodos incluidos",
        dependencia: "docente",
        endpoint: "obtenerPeriodosConAsignacion",
        payloadKey: "periodoIds",
        obligatorio: true,
        ayuda: "Solo se muestran periodos con asignaciones del docente."
      }
    ],
    validar: (ctx, datos) => {
      if (!ctx.docente) return "Seleccione un docente.";
      if (!datos.ee || datos.ee.length === 0)
        return "El docente no tiene experiencias educativas en los periodos seleccionados.";
      return null;
    }
  },

  TUT: {
    nombre: "Tutoría Académica",
    campos: [
      {
        id: "periodos",
        tipo: "multi-select",
        label: "Periodos incluidos",
        dependencia: "docente",
        endpoint: "obtenerPeriodosConAsignacion",
        payloadKey: "periodoIds",
        obligatorio: true,
        ayuda: "Periodos donde el docente tuvo tutorados."
      }
    ],
    validar: (ctx, datos) => {
      if (!ctx.docente) return "Seleccione un docente.";
      // Aquí habría que validar que existan tutorados en esos periodos
      return null;
    }
  },

  EV: {
    nombre: "Eventos Académicos",
    campos: [
      {
        id: "periodos",
        tipo: "multi-select",
        label: "Periodos incluidos",
        dependencia: "docente",
        endpoint: "obtenerPeriodosConAsignacion",
        payloadKey: "periodoIds",
        obligatorio: true,
        ayuda: "Periodos en que participó en eventos."
      }
    ],
    validar: (ctx, datos) => {
      if (!ctx.docente) return "Seleccione un docente.";
      if (!datos.periodoIds || datos.periodoIds.length === 0)
        return "Seleccione al menos un periodo.";
      return null;
    }
  },

  // ─── SOLO TESIS ────────────────────────────────────────────────
  DDT: {
    nombre: "Designación de Directora de Tesis",
    campos: [
      {
        id: "tesis",
        tipo: "multi-select",
        label: "Tesis asignadas",
        dependencia: "docente",
        endpoint: "obtenerTesisDireccionDocente",
        payloadKey: "tesis",
        obligatorio: true,
        ayuda: "Tesis donde el docente fue designado como director."
      }
    ],
    validar: (ctx, datos) => {
      if (!ctx.docente) return "Seleccione un docente.";
      if (!datos.tesis || datos.tesis.length === 0)
        return "El docente no tiene tesis de dirección asignadas.";
      return null;
    }
  },

  DJG: {
    nombre: "Designación de Jurado de Examen de Grado",
    campos: [
      {
        id: "tesis",
        tipo: "multi-select",
        label: "Tesis asignadas",
        dependencia: "docente",
        endpoint: "obtenerTesisJuradoDocente",
        payloadKey: "tesis",
        obligatorio: true,
        ayuda: "Tesis donde el docente fue designado como jurado."
      }
    ],
    validar: (ctx, datos) => {
      if (!ctx.docente) return "Seleccione un docente.";
      if (!datos.tesis || datos.tesis.length === 0)
        return "El docente no tiene tesis como jurado asignadas.";
      return null;
    }
  },

  JE: {
    nombre: "Participación Sinodal",
    campos: [
      {
        id: "tesis",
        tipo: "multi-select",
        label: "Tesis asignadas",
        dependencia: "docente",
        endpoint: "obtenerTesisJuradoDocente", // Mismo endpoint que DJG
        payloadKey: "tesis",
        obligatorio: true,
        ayuda: "Tesis donde el docente participó como sinodal."
      }
    ],
    validar: (ctx, datos) => {
      if (!ctx.docente) return "Seleccione un docente.";
      if (!datos.tesis || datos.tesis.length === 0)
        return "El docente no tiene tesis como jurado asignadas.";
      return null;
    }
  },

  // ─── PERIODOS + TESIS ──────────────────────────────────────────
  DT: {
    nombre: "Dirección de Tesis",
    campos: [
      {
        id: "periodos",
        tipo: "multi-select",
        label: "Periodos incluidos",
        dependencia: "docente",
        endpoint: "obtenerPeriodosConAsignacion",
        payloadKey: "periodoIds",
        obligatorio: true,
        ayuda: "Periodos de contexto académico."
      },
      {
        id: "tesis",
        tipo: "multi-select",
        label: "Tesis dirigidas",
        dependencia: "docente",
        endpoint: "obtenerTesisDireccionDocente",
        payloadKey: "tesis",
        obligatorio: true,
        ayuda: "Tesis donde el docente fue director."
      }
    ],
    validar: (ctx, datos) => {
      if (!ctx.docente) return "Seleccione un docente.";
      if (!datos.periodoIds || datos.periodoIds.length === 0)
        return "Seleccione al menos un periodo.";
      if (!datos.tesis || datos.tesis.length === 0)
        return "Seleccione al menos una tesis dirigida.";
      return null;
    }
  }
};