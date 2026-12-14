
const { ipcMain } = require('electron');
const { getDB, generarIdGlobal } = require('../../database');

const getInstallationId = (db) => {
  const installation = db.prepare(`
    SELECT installation_id
    FROM installation
    WHERE id = 1
  `).get();

  if (!installation) {
    throw new Error('No se encontró la instalación local.');
  }

  return installation.installation_id;
};

module.exports = () => {

  // ============================================
  // OBTENER TIPOS DE PARTICIPACIÓN
  // ============================================
  ipcMain.handle('obtener-tipos-participacion-evento', async () => {
    try {
      const db = getDB();

      const rows = db.prepare(`
        SELECT id, nombre
        FROM tipos_participacion_evento
        WHERE estado = 'activo'
        ORDER BY nombre ASC
      `).all();

      return { success: true, data: rows };

    } catch (error) {
      console.error('[IPC] Error obteniendo tipos de participación:', error);
      return { success: false, error: error.message };
    }
  });


  // ============================================
  // OBTENER PARTICIPANTES DE UN EVENTO
  // ============================================
  ipcMain.handle('obtener-participantes-evento', async (event, eventoId) => {
    try {
      const db = getDB();

      const rows = db.prepare(`
        SELECT
          ed.id,
          ed.id_global,
          ed.evento_id,
          ed.docente_id,
          ed.tipo_participacion_id,
          tp.nombre AS tipo_participacion,
          ed.horas,
          ed.estado,
          ed.created_at,
          ed.updated_at,
          d.nombres,
          d.apellido_paterno,
          d.apellido_materno,
          TRIM(
            COALESCE(d.tratamiento || ' ', '') ||
            d.nombres || ' ' ||
            COALESCE(d.apellido_paterno || ' ', '') ||
            COALESCE(d.apellido_materno, '')
          ) AS nombre_completo
        FROM evento_docente ed
        INNER JOIN docentes d
          ON d.id = ed.docente_id
        INNER JOIN tipos_participacion_evento tp
          ON tp.id = ed.tipo_participacion_id
        WHERE ed.evento_id = ?
        ORDER BY
          CASE WHEN ed.estado = 'activo' THEN 0 ELSE 1 END,
          d.apellido_paterno ASC,
          d.apellido_materno ASC,
          d.nombres ASC
      `).all(eventoId);

      return { success: true, data: rows };

    } catch (error) {
      console.error('[IPC] Error obteniendo participantes:', error);
      return { success: false, error: error.message };
    }
  });


  // ============================================
  // ASIGNAR DOCENTE A EVENTO
  // ============================================
  ipcMain.handle('asignar-docente-evento', async (event, datos) => {
    try {
      const db = getDB();

      const eventoId = Number(datos.evento_id);
      const docenteId = Number(datos.docente_id);
      const tipoParticipacionId = Number(datos.tipo_participacion_id);
      const horas = Number(datos.horas ?? 0);

      if (!Number.isInteger(eventoId) || eventoId <= 0) {
        return { success: false, error: 'El evento seleccionado no es válido.' };
      }

      if (!Number.isInteger(docenteId) || docenteId <= 0) {
        return { success: false, error: 'El docente seleccionado no es válido.' };
      }

      if (!Number.isInteger(tipoParticipacionId) || tipoParticipacionId <= 0) {
        return { success: false, error: 'Seleccione un tipo de participación.' };
      }

      if (!Number.isFinite(horas) || horas < 0) {
        return {
          success: false,
          error: 'Las horas deben ser un número válido igual o mayor que cero.'
        };
      }

      const evento = db.prepare(`
        SELECT id
        FROM eventos_academicos
        WHERE id = ? AND estado = 'activo'
      `).get(eventoId);

      if (!evento) {
        return {
          success: false,
          error: 'El evento no existe o se encuentra inactivo.'
        };
      }

      const docente = db.prepare(`
        SELECT id
        FROM docentes
        WHERE id = ? AND estado = 'activo'
      `).get(docenteId);

      if (!docente) {
        return { success: false, error: 'El docente no existe o está inactivo.' };
      }

      const tipo = db.prepare(`
        SELECT id
        FROM tipos_participacion_evento
        WHERE id = ? AND estado = 'activo'
      `).get(tipoParticipacionId);

      if (!tipo) {
        return {
          success: false,
          error: 'El tipo de participación no existe o está inactivo.'
        };
      }

      const existente = db.prepare(`
        SELECT id
        FROM evento_docente
        WHERE evento_id = ?
          AND docente_id = ?
          AND estado = 'activo'
      `).get(eventoId, docenteId);

      if (existente) {
        return {
          success: false,
          error: 'Este docente ya tiene una participación activa en el evento.'
        };
      }

      const installationId = getInstallationId(db);

      db.prepare(`
        INSERT INTO evento_docente (
          id_global,
          evento_id,
          docente_id,
          tipo_participacion_id,
          horas
        ) VALUES (?, ?, ?, ?, ?)
      `).run(
        generarIdGlobal(installationId),
        eventoId,
        docenteId,
        tipoParticipacionId,
        horas
      );

      return {
        success: true,
        message: 'Docente asignado al evento correctamente.'
      };

    } catch (error) {
      console.error('[IPC] Error asignando docente al evento:', error);

      if (error.message.includes('UNIQUE constraint failed')) {
        return {
          success: false,
          error: 'Este docente ya tiene una participación activa en el evento.'
        };
      }

      if (error.message.includes('FOREIGN KEY constraint failed')) {
        return {
          success: false,
          error: 'El evento, docente o tipo de participación seleccionado ya no existe.'
        };
      }

      return { success: false, error: error.message };
    }
  });


  // ============================================
  // MODIFICAR PARTICIPACIÓN
  // ============================================
  ipcMain.handle('actualizar-participacion-evento', async (event, datos) => {
    try {
      const db = getDB();

      const id = Number(datos.id);
      const tipoParticipacionId = Number(datos.tipo_participacion_id);
      const horas = Number(datos.horas);

      if (!Number.isInteger(id) || id <= 0) {
        return { success: false, error: 'La participación seleccionada no es válida.' };
      }

      if (!Number.isInteger(tipoParticipacionId) || tipoParticipacionId <= 0) {
        return { success: false, error: 'Seleccione un tipo de participación.' };
      }

      if (!Number.isFinite(horas) || horas < 0) {
        return {
          success: false,
          error: 'Las horas deben ser un número válido igual o mayor que cero.'
        };
      }

      const tipo = db.prepare(`
        SELECT id
        FROM tipos_participacion_evento
        WHERE id = ? AND estado = 'activo'
      `).get(tipoParticipacionId);

      if (!tipo) {
        return {
          success: false,
          error: 'El tipo de participación no existe o está inactivo.'
        };
      }

      const resultado = db.prepare(`
        UPDATE evento_docente
        SET
          tipo_participacion_id = ?,
          horas = ?,
          updated_at = CURRENT_TIMESTAMP
        WHERE id = ?
          AND estado = 'activo'
      `).run(tipoParticipacionId, horas, id);

      if (!resultado.changes) {
        return {
          success: false,
          error: 'La participación no existe o se encuentra inactiva.'
        };
      }

      return {
        success: true,
        message: 'Participación actualizada correctamente.'
      };

    } catch (error) {
      console.error('[IPC] Error actualizando participación:', error);
      return { success: false, error: error.message };
    }
  });


  // ============================================
  // CAMBIAR ESTADO DE PARTICIPACIÓN
  // ============================================
  ipcMain.handle(
    'actualizar-estado-participacion-evento',
    async (event, { id, nuevoEstado }) => {
      try {
        const db = getDB();

        if (!['activo', 'inactivo'].includes(nuevoEstado)) {
          return { success: false, error: 'Estado de participación inválido.' };
        }

        const resultado = db.prepare(`
          UPDATE evento_docente
          SET
            estado = ?,
            updated_at = CURRENT_TIMESTAMP
          WHERE id = ?
        `).run(nuevoEstado, Number(id));

        if (!resultado.changes) {
          return {
            success: false,
            error: 'La participación no fue encontrada.'
          };
        }

        return {
          success: true,
          message: nuevoEstado === 'activo'
            ? 'Participación reactivada correctamente.'
            : 'Participación retirada correctamente.'
        };

      } catch (error) {
        console.error('[IPC] Error cambiando estado de participación:', error);

        if (error.message.includes('UNIQUE constraint failed')) {
          return {
            success: false,
            error: 'No se puede reactivar la participación porque el docente ya tiene una participación activa en este evento.'
          };
        }

        return { success: false, error: error.message };
      }
    }
  );

};
