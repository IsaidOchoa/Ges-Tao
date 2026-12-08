// src/main/handlers/tesisHandlers.js
const { ipcMain } = require("electron");
const { getDB, generarIdGlobal } = require("../database");

const getInstallationId = (db) =>
  db.prepare("SELECT installation_id FROM installation WHERE id = 1").get()
    .installation_id;

module.exports = () => {
  ipcMain.handle("obtener-lista-tesis", async () => {
    try {
      const db = getDB();
      const rows = db
        .prepare(
          `
        SELECT t.*,
          a.nombres AS alumno_nombres,
          a.apellido_paterno AS alumno_ap,
          a.apellido_materno AS alumno_am,
          (SELECT nombre FROM tesis_participante WHERE tesis_id=t.id AND rol='director'    AND deleted_at IS NULL LIMIT 1) AS director,
          (SELECT nombre FROM tesis_participante WHERE tesis_id=t.id AND rol='codirector'  AND deleted_at IS NULL LIMIT 1) AS codirector,
          (SELECT nombre FROM tesis_participante WHERE tesis_id=t.id AND rol='presidente'  AND deleted_at IS NULL LIMIT 1) AS presidente,
          (SELECT nombre FROM tesis_participante WHERE tesis_id=t.id AND rol='secretario'  AND deleted_at IS NULL LIMIT 1) AS secretario,
          (SELECT nombre FROM tesis_participante WHERE tesis_id=t.id AND rol='vocal'       AND deleted_at IS NULL LIMIT 1) AS vocal
        FROM tesis t
        LEFT JOIN alumnos a ON t.alumno_id = a.id
        WHERE t.deleted_at IS NULL
        ORDER BY t.folio DESC
      `,
        )
        .all();
      return { success: true, rows };
    } catch (error) {
      console.error("Error listando tesis:", error);
      return { success: false, error: error.message };
    }
  });

  // ==========================================================
  // DETALLE (para editar: tesis + participantes por rol)
  // ==========================================================
  ipcMain.handle("obtener-detalle-tesis", async (event, { id }) => {
    try {
      const db = getDB();
      const tesis = db
        .prepare("SELECT * FROM tesis WHERE id = ? AND deleted_at IS NULL")
        .get(id);
      if (!tesis) return { success: false, error: "Acta no encontrada" };

      const participantes = db
        .prepare(
          "SELECT rol, docente_id, nombre FROM tesis_participante WHERE tesis_id = ? AND deleted_at IS NULL",
        )
        .all(id);

      const map = {};
      participantes.forEach((p) => {
        map[p.rol] = { docente_id: p.docente_id, nombre: p.nombre };
      });

      return { success: true, data: { ...tesis, participantes: map } };
    } catch (error) {
      console.error("Error obteniendo detalle de tesis:", error);
      return { success: false, error: error.message };
    }
  });

  ipcMain.handle("obtener-alumnos-select", async () => {
    try {
      const db = getDB();
      const rows = db
        .prepare(
          "SELECT id, matricula, nombres, apellido_paterno, apellido_materno FROM alumnos WHERE estado = 'activo' ORDER BY apellido_paterno, nombres",
        )
        .all();
      return { success: true, data: rows };
    } catch (error) {
      console.error("Error obteniendo alumnos:", error);
      return { success: false, error: error.message };
    }
  });

  ipcMain.handle("guardar-tesis", (event, datos) => {
    try {
      const db = getDB();

      const resultado = db.transaction(() => {
        const instId = getInstallationId(db);

        // Validación mínima: alumno obligatorio
        if (!datos.alumno_id) throw new Error("Debe seleccionar un alumno.");

        let tesisId = datos.id ? parseInt(datos.id, 10) : null;

        if (tesisId) {
          db.prepare(
            `
            UPDATE tesis SET
              fecha = ?, hora = ?, alumno_id = ?, alumno_nombre = ?, alumno_matricula = ?,
              modalidad = ?, titulo = ?, resultado = ?, generacion = ?,
              fecha_asignacion = ?, fecha_asignacion_jurado = ?, estado = ?,
              periodo_inicio_id = ?,
              updated_at = CURRENT_TIMESTAMP
            WHERE id = ? AND deleted_at IS NULL
          `,
          ).run(
            datos.fecha || null,
            datos.hora || null,
            datos.alumno_id,
            datos.alumno_nombre,
            datos.alumno_matricula || null,
            datos.modalidad || "tesis",
            datos.titulo || null,
            datos.resultado || null,
            datos.generacion || null,
            datos.fecha_asignacion || null,
            datos.fecha_asignacion_jurado || null,
            datos.estado || "en_curso",
            datos.periodo_inicio_id || null,
            tesisId,
          );
        } else {
          // -------- INSERT con folio MAX+1 (respeta canceladas) --------
          const maxRow = db.prepare("SELECT MAX(folio) AS m FROM tesis").get();
          const folio = (maxRow?.m || 0) + 1;

          const stmt = db.prepare(`
            INSERT INTO tesis
              (id_global, folio, fecha, hora, alumno_id, alumno_nombre, alumno_matricula,
               modalidad, titulo, resultado, generacion, fecha_asignacion, fecha_asignacion_jurado, estado, periodo_inicio_id)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
          `);

          const info = stmt.run(
            generarIdGlobal(instId),
            folio,
            datos.fecha || null,
            datos.hora || null,
            datos.alumno_id,
            datos.alumno_nombre,
            datos.alumno_matricula || null,
            datos.modalidad || "tesis",
            datos.titulo || null,
            datos.resultado || null,
            datos.generacion || null,
            datos.fecha_asignacion || null,
            datos.fecha_asignacion_jurado || null,
            datos.estado || "en_curso",
            datos.periodo_inicio_id || null, // ← VALOR AGREGADO
          );
          tesisId = info.lastInsertRowid;
        }

        // -------- PARTICIPANTES: soft-delete de los anteriores + insertar los nuevos --------
        db.prepare(
          "UPDATE tesis_participante SET deleted_at = CURRENT_TIMESTAMP WHERE tesis_id = ? AND deleted_at IS NULL",
        ).run(tesisId);

        const insPart = db.prepare(`
          INSERT INTO tesis_participante
            (id_global, tesis_id, docente_id, nombre, rol)
          VALUES (?, ?, ?, ?, ?)
        `);
        (datos.participantes || []).forEach((p) => {
          if (!p.nombre || !p.rol) return;
          insPart.run(
            generarIdGlobal(instId),
            tesisId,
            p.docente_id || null,
            p.nombre,
            p.rol,
          );
        });

        return {
          success: true,
          id: tesisId,
          message: "Acta guardada correctamente",
        };
      })();

      return resultado;
    } catch (error) {
      console.error("Error guardando tesis:", error.message);
      return { success: false, error: error.message };
    }
  });

  ipcMain.handle("actualizar-estado-tesis", (event, { id, nuevoEstado }) => {
    try {
      const db = getDB();
      if (!["en_curso", "aprobada", "cancelada"].includes(nuevoEstado)) {
        return { success: false, error: "Estado inválido" };
      }
      const r = db
        .prepare(
          "UPDATE tesis SET estado = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ? AND deleted_at IS NULL",
        )
        .run(nuevoEstado, id);
      if (r.changes === 0)
        return { success: false, error: "Acta no encontrada" };
      return { success: true };
    } catch (error) {
      console.error("Error actualizando estado de tesis:", error);
      return { success: false, error: error.message };
    }
  });

  ipcMain.handle(
    "obtener-tesis-direccion-docente",
    async (event, { docente_id }) => {
      try {
        const db = getDB();

        const rows = db
          .prepare(
            `
        SELECT t.id, t.folio, t.generacion, t.fecha_asignacion, 
               t.alumno_nombre, t.alumno_matricula, t.titulo, t.modalidad,
               tp.rol
        FROM tesis_participante tp
        JOIN tesis t ON t.id = tp.tesis_id
        WHERE tp.docente_id = ?
          AND tp.rol = 'director'
          AND tp.deleted_at IS NULL
          AND t.deleted_at IS NULL
          AND t.estado IN ('en_curso', 'en_defensa', 'aprobada')
        ORDER BY t.fecha_asignacion DESC
      `,
          )
          .all(docente_id);

        return { success: true, data: rows };
      } catch (error) {
        console.error("❌ Error obteniendo tesis de dirección:", error);
        return { success: false, error: error.message };
      }
    },
  );
  // ==========================================================
  // PARTICIPACIONES DEL DOCENTE EN TESIS (para emisión)
  // ==========================================================
  ipcMain.handle(
    "obtener-participaciones-tesis-docente",
    async (event, { docenteId, periodoId = null, roles = [] }) => {
      try {
        const db = getDB();

        if (!docenteId) {
          throw new Error("Debe seleccionar un docente.");
        }

        // Evitar roles inválidos y duplicados.
        const rolesValidos = [
          "director",
          "codirector",
          "presidente",
          "secretario",
          "vocal",
        ];

        if (
          !Array.isArray(roles) ||
          roles.length === 0 ||
          roles.some((rol) => !rolesValidos.includes(rol))
        ) {
          throw new Error("Debe especificar roles válidos.");
        }

        const rolesUnicos = [...new Set(roles)];

        // El periodo pertenece a la tesis, no al alumno.
        const filtros = [
          "tp.docente_id = ?",
          "tp.deleted_at IS NULL",
          "t.deleted_at IS NULL",
          "COALESCE(t.estado, '') <> 'cancelada'",
          `tp.rol IN (${rolesUnicos.map(() => "?").join(", ")})`,
        ];

        const parametros = [docenteId, ...rolesUnicos];

        if (periodoId !== null && periodoId !== undefined && periodoId !== "") {
          filtros.push("t.periodo_inicio_id = ?");
          parametros.push(periodoId);
        }

        const rows = db
          .prepare(
            `
          SELECT
            t.*,
            a.nombres AS alumno_nombres,
            a.apellido_paterno AS alumno_ap,
            a.apellido_materno AS alumno_am,
            a.matricula AS alumno_matricula_actual,
            p.clave AS periodo_clave,
            p.descripcion AS periodo_descripcion,
            g.id AS generacion_id,
            g.clave AS generacion_clave,
            g.nombre AS generacion,
            GROUP_CONCAT(DISTINCT tp.rol) AS roles_docente
          FROM tesis_participante tp
          INNER JOIN tesis t
            ON t.id = tp.tesis_id
          INNER JOIN alumnos a
            ON a.id = t.alumno_id
          LEFT JOIN generaciones g
            ON g.id = a.generacion_id
          LEFT JOIN periodos p
            ON p.id = t.periodo_inicio_id
          WHERE ${filtros.join("\n AND ")}
          GROUP BY t.id
          ORDER BY t.fecha_asignacion DESC, t.folio DESC
          `,
          )
          .all(...parametros);

        return { success: true, data: rows };
      } catch (error) {
        console.error(
          "Error obteniendo participaciones del docente en tesis:",
          error,
        );
        return { success: false, error: error.message };
      }
    },
  );

  // ==========================================================
  // PERIODOS EN LOS QUE EL DOCENTE HA PARTICIPADO EN TESIS
  // ==========================================================
  ipcMain.handle(
    "obtener-periodos-tesis-docente",
    async (event, { docenteId, roles = [] }) => {
      try {
        const db = getDB();

        if (!docenteId) {
          throw new Error("Debe seleccionar un docente.");
        }

        const rolesValidos = [
          "director",
          "codirector",
          "presidente",
          "secretario",
          "vocal",
        ];

        if (
          !Array.isArray(roles) ||
          roles.length === 0 ||
          roles.some((rol) => !rolesValidos.includes(rol))
        ) {
          throw new Error("Debe especificar roles válidos.");
        }

        const rolesUnicos = [...new Set(roles)];
        const marcas = rolesUnicos.map(() => "?").join(", ");

        const rows = db
          .prepare(
            `
          SELECT DISTINCT
            p.id,
            p.clave,
            p.descripcion,
            p.fecha_inicio,
            p.fecha_fin
          FROM tesis_participante tp
          INNER JOIN tesis t
            ON t.id = tp.tesis_id
          INNER JOIN periodos p
            ON p.id = t.periodo_inicio_id
          WHERE tp.docente_id = ?
            AND tp.deleted_at IS NULL
            AND tp.rol IN (${marcas})
            AND t.deleted_at IS NULL
            AND COALESCE(t.estado, '') <> 'cancelada'
          ORDER BY p.fecha_inicio DESC
          `
          )
          .all(Number(docenteId), ...rolesUnicos);

        return { success: true, data: rows };
      } catch (error) {
        console.error(
          "Error obteniendo periodos del trabajo recepcional del docente:",
          error
        );

        return { success: false, error: error.message };
      }
    }
  );


  console.log("[tesisHandlers] Handlers de tesis registrados");
};
