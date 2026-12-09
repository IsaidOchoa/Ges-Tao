// src/main/handlers/docenteHandlers.js

const { ipcMain } = require('electron');
const { getDB, generarIdGlobal } = require('../database.js');

// ==========================================
// UTILIDAD: REGISTRAR AUDITORÍA
// ==========================================

function registrarAuditoria(db, accion, registroId, detalles) {
  db.prepare(`
    INSERT INTO historial_auditoria
      (accion, tabla_afectada, registro_id, detalles, fecha_sistema)
    VALUES (?, ?, ?, ?, datetime('now'))
  `).run(
    accion,
    'docentes',
    registroId,
    JSON.stringify(detalles)
  );
}

// ==========================================
// UTILIDAD: NOMBRE COMPLETO
// ==========================================

function obtenerNombreCompleto(docente) {
  return [
    docente.nombres,
    docente.apellido_paterno,
    docente.apellido_materno
  ]
    .filter(Boolean)
    .join(' ');
}

module.exports = () => {

  // ==========================================
  // 1. LISTAR DOCENTES
  // ==========================================

  ipcMain.handle('obtener-docentes', async () => {
    try {
      const db = getDB();

      const rows = db.prepare(`
        SELECT *
        FROM docentes
        ORDER BY apellido_paterno ASC
      `).all();

      return { success: true, data: rows };

    } catch (error) {
      return { success: false, error: error.message };
    }
  });


  // ==========================================
  // 2. GUARDAR DOCENTE (INSERT / UPDATE)
  // ==========================================

  ipcMain.handle('guardar-docente', async (event, datos) => {
    console.log('[IPC] Guardando docente:', datos.nombres);
    console.log('[AUDITORÍA DOCENTE] Solicitud recibida:', {
      id: datos.id,
      codigo: datos.codigo
    });
    try {
      const db = getDB();

      const resultado = db.transaction(() => {

        // --------------------------------------
        // ACTUALIZAR DOCENTE EXISTENTE
        // --------------------------------------

        if (datos.id) {

          const docenteAnterior = db.prepare(`
            SELECT *
            FROM docentes
            WHERE id = ?
          `).get(datos.id);

          if (!docenteAnterior) {
            throw new Error('El docente que intenta actualizar no existe.');
          }

          const info = db.prepare(`
            UPDATE docentes SET
              codigo = ?,
              apellido_paterno = ?,
              apellido_materno = ?,
              nombres = ?,
              correo_contacto = ?,
              telefono_contacto = ?,
              nivel_academico = ?,
              tratamiento = ?,
              articulo = ?,
              estado = ?
            WHERE id = ?
          `).run(
            datos.codigo,
            datos.apellido_paterno,
            datos.apellido_materno || '',
            datos.nombres,
            datos.correo_contacto || '',
            datos.telefono_contacto || '',
            datos.nivel_academico || '',
            datos.tratamiento || 'Dr.',
            datos.articulo || 'El',
            datos.estado || 'activo',
            datos.id
          );

          if (info.changes > 0) {
            const docenteActualizado = db.prepare(`
              SELECT *
              FROM docentes
              WHERE id = ?
            `).get(datos.id);

            registrarAuditoria(
              db,
              'EDITAR_DOCENTE',
              datos.id,
              {
                nombre_completo: obtenerNombreCompleto(docenteActualizado),
                codigo: docenteActualizado.codigo
              }
            );
          }

          return {
            success: true,
            message: 'Docente actualizado correctamente'
          };
        }

        // --------------------------------------
        // REGISTRAR NUEVO DOCENTE
        // --------------------------------------

        const installation = db.prepare(`
          SELECT installation_id
          FROM installation
          WHERE id = 1
        `).get();

        if (!installation?.installation_id) {
          throw new Error(
            'No se pudo recuperar el identificador de instalación.'
          );
        }

        const idGlobal = generarIdGlobal(
          installation.installation_id
        );

        const info = db.prepare(`
          INSERT INTO docentes (
            id_global,
            codigo,
            apellido_paterno,
            apellido_materno,
            nombres,
            correo_contacto,
            telefono_contacto,
            nivel_academico,
            tratamiento,
            articulo,
            estado
          )
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `).run(
          idGlobal,
          datos.codigo,
          datos.apellido_paterno,
          datos.apellido_materno || '',
          datos.nombres,
          datos.correo_contacto || '',
          datos.telefono_contacto || '',
          datos.nivel_academico || '',
          datos.tratamiento || 'Dr.',
          datos.articulo || 'El',
          datos.estado || 'activo'
        );

        const docenteId = Number(info.lastInsertRowid);

        const docente = db.prepare(`
          SELECT *
          FROM docentes
          WHERE id = ?
        `).get(docenteId);

        registrarAuditoria(
          db,
          'CREAR_DOCENTE',
          docenteId,
          {
            nombre_completo: obtenerNombreCompleto(docente),
            codigo: docente.codigo
          }
        );

        return {
          success: true,
          message: 'Docente registrado correctamente'
        };

      })();

      return resultado;

    } catch (error) {
      console.error('[IPC] Error guardando docente:', error);

      if (
        error.message.includes(
          'UNIQUE constraint failed: docentes.codigo'
        )
      ) {
        return {
          success: false,
          error: 'El código de docente ya existe.'
        };
      }

      return {
        success: false,
        error: error.message
      };
    }
  });


  // ==========================================
  // 3. ACTUALIZAR ESTADO (ACTIVO / INACTIVO)
  // ==========================================

  ipcMain.handle(
    'actualizar-estado-docente',
    async (event, { id, nuevoEstado }) => {

      try {
        const db = getDB();

        if (!['activo', 'inactivo'].includes(nuevoEstado)) {
          return {
            success: false,
            error: 'Estado inválido'
          };
        }

        const resultado = db.transaction(() => {

          const docente = db.prepare(`
            SELECT *
            FROM docentes
            WHERE id = ?
          `).get(id);

          if (!docente) {
            throw new Error('El docente no existe.');
          }

          // No registrar operaciones redundantes.
          if (docente.estado === nuevoEstado) {
            return {
              success: true,
              unchanged: true
            };
          }

          db.prepare(`
            UPDATE docentes
            SET estado = ?
            WHERE id = ?
          `).run(nuevoEstado, id);

          const accion = nuevoEstado === 'inactivo'
            ? 'DESACTIVAR_DOCENTE'
            : 'ACTIVAR_DOCENTE';

          registrarAuditoria(
            db,
            accion,
            id,
            {
              nombre_completo: obtenerNombreCompleto(docente),
              codigo: docente.codigo,
              estado_anterior: docente.estado,
              estado_nuevo: nuevoEstado
            }
          );

          return { success: true };

        })();

        return resultado;

      } catch (error) {
        console.error('Error actualizando estado docente:', error);

        return {
          success: false,
          error: error.message
        };
      }
    }
  );


  // ==========================================
  // 4. ELIMINAR DOCENTE (HARD DELETE)
  // ==========================================

  ipcMain.handle('eliminar-docente', async (event, id) => {

    try {
      const db = getDB();

      const resultado = db.transaction(() => {

        // Recuperar información antes de eliminar.
        const docente = db.prepare(`
          SELECT *
          FROM docentes
          WHERE id = ?
        `).get(id);

        if (!docente) {
          throw new Error('El docente no existe.');
        }

        const info = db.prepare(`
          DELETE FROM docentes
          WHERE id = ?
        `).run(id);

        if (info.changes === 0) {
          throw new Error('No se pudo eliminar el docente.');
        }

        // Registrar después de confirmar el DELETE.
        registrarAuditoria(
          db,
          'ELIMINAR_DOCENTE',
          id,
          {
            nombre_completo: obtenerNombreCompleto(docente),
            codigo: docente.codigo
          }
        );

        return { success: true };

      })();

      return resultado;

    } catch (error) {
      console.error('[IPC] Error eliminando docente:', error);

      return {
        success: false,
        error: error.message
      };
    }
  });


  console.log('[docenteHandlers] Handlers de docentes registrados');
};
