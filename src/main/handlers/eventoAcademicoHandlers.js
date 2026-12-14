
const { ipcMain } = require('electron');
const { getDB, generarIdGlobal } = require('../database');

const getInstallationId = (db) => {
  const installation = db
    .prepare('SELECT installation_id FROM installation WHERE id = 1')
    .get();

  if (!installation) {
    throw new Error('No se encontró la instalación local.');
  }

  return installation.installation_id;
};

module.exports = () => {

  // LISTAR EVENTOS ACADÉMICOS
  ipcMain.handle('obtener-eventos-academicos', async () => {
    try {
      const db = getDB();

      const rows = db.prepare(`
        SELECT
          e.*,
          COUNT(
            CASE WHEN ed.estado = 'activo' THEN 1 END
          ) AS total_participantes
        FROM eventos_academicos e
        LEFT JOIN evento_docente ed ON ed.evento_id = e.id
        GROUP BY e.id
        ORDER BY e.fecha_inicio DESC, e.nombre ASC
      `).all();

      return { success: true, rows };

    } catch (error) {
      console.error('[IPC] Error obteniendo eventos:', error);
      return { success: false, error: error.message };
    }
  });


  // GUARDAR EVENTO (INSERTAR O ACTUALIZAR)
  ipcMain.handle('guardar-evento-academico', async (event, datos) => {
    try {
      const db = getDB();

      const nombre = datos.nombre?.trim();
      const fechaInicio = datos.fecha_inicio;
      const fechaFin = datos.fecha_fin;
      const estado = datos.estado || 'activo';

      if (!nombre || !fechaInicio || !fechaFin) {
        return {
          success: false,
          error: 'Nombre y fechas del evento son obligatorios.'
        };
      }

      if (!['activo', 'inactivo'].includes(estado)) {
        return {
          success: false,
          error: 'Estado no válido.'
        };
      }

      const fechaValida = (fecha) =>
        /^\d{4}-\d{2}-\d{2}$/.test(fecha) &&
        !Number.isNaN(Date.parse(`${fecha}T00:00:00`));

      if (!fechaValida(fechaInicio) || !fechaValida(fechaFin)) {
        return {
          success: false,
          error: 'Las fechas deben tener un formato válido.'
        };
      }

      if (fechaFin < fechaInicio) {
        return {
          success: false,
          error: 'La fecha de finalización no puede ser anterior a la fecha de inicio.'
        };
      }

      if (datos.id) {
        const resultado = db.prepare(`
          UPDATE eventos_academicos
          SET
            nombre = ?,
            fecha_inicio = ?,
            fecha_fin = ?,
            estado = ?,
            updated_at = CURRENT_TIMESTAMP
          WHERE id = ?
        `).run(
          nombre,
          fechaInicio,
          fechaFin,
          estado,
          datos.id
        );

        if (!resultado.changes) {
          return {
            success: false,
            error: 'Evento académico no encontrado.'
          };
        }

      } else {
        const installationId = getInstallationId(db);
        const idGlobal = generarIdGlobal(installationId);

        db.prepare(`
          INSERT INTO eventos_academicos (
            id_global,
            nombre,
            fecha_inicio,
            fecha_fin,
            estado
          ) VALUES (?, ?, ?, ?, ?)
        `).run(
          idGlobal,
          nombre,
          fechaInicio,
          fechaFin,
          estado
        );
      }

      return {
        success: true,
        message: 'Evento académico guardado correctamente.'
      };

    } catch (error) {
      console.error('[IPC] Error guardando evento:', error);
      return { success: false, error: error.message };
    }
  });


  // ACTUALIZAR ESTADO
  ipcMain.handle(
    'actualizar-estado-evento-academico',
    async (event, { id, nuevoEstado }) => {
      try {
        const db = getDB();

        if (!['activo', 'inactivo'].includes(nuevoEstado)) {
          return {
            success: false,
            error: 'Estado inválido.'
          };
        }

        const resultado = db.prepare(`
          UPDATE eventos_academicos
          SET estado = ?, updated_at = CURRENT_TIMESTAMP
          WHERE id = ?
        `).run(nuevoEstado, id);

        if (!resultado.changes) {
          return {
            success: false,
            error: 'Evento académico no encontrado.'
          };
        }

        return { success: true };

      } catch (error) {
        console.error('[IPC] Error actualizando estado:', error);
        return { success: false, error: error.message };
      }
    }
  );


  // ELIMINAR EVENTO
  ipcMain.handle('eliminar-evento-academico', async (event, id) => {
    try {
      const db = getDB();

      const resultado = db.prepare(`
        DELETE FROM eventos_academicos
        WHERE id = ?
      `).run(id);

      if (!resultado.changes) {
        return {
          success: false,
          error: 'Evento académico no encontrado.'
        };
      }

      return {
        success: true,
        message: 'Evento académico eliminado correctamente.'
      };

    } catch (error) {
      console.error('[IPC] Error eliminando evento:', error);

      if (error.message.includes('FOREIGN KEY constraint failed')) {
        return {
          success: false,
          error: 'No se puede eliminar el evento porque tiene docentes participantes registrados. Retira primero sus participaciones.'
        };
      }

      return { success: false, error: error.message };
    }
  });

};
