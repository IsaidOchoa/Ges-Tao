// src/main/audit/AuditManager.js

const authManager = require('../auth/AuthManager');

class AuditManager {

  // =========================================
  // REGISTRAR OPERACIÓN AUDITABLE
  // =========================================

  registrar(db, {
    accion,
    tabla,
    registroId = null,
    detalles = null
  }) {

    if (!db) {
      throw new Error(
        'No se proporcionó una conexión válida para registrar la auditoría.'
      );
    }

    if (
      typeof accion !== 'string' ||
      !accion.trim() ||
      typeof tabla !== 'string' ||
      !tabla.trim()
    ) {
      throw new Error(
        'La acción y la tabla son obligatorias para registrar la auditoría.'
      );
    }

    // Obtener la sesión directamente desde el proceso principal.
    const session = authManager.getSession();

    if (
      !session.success ||
      !session.authenticated ||
      !session.user?.id
    ) {
      throw new Error(
        'No existe una sesión activa para atribuir esta operación.'
      );
    }

    const usuarioId = session.user.id;

    // Preparar detalles.
    let detallesJSON = null;

    if (detalles !== null && detalles !== undefined) {
      detallesJSON = JSON.stringify(detalles);
    }

    // Registrar operación y responsable.
    const resultado = db.prepare(`
      INSERT INTO historial_auditoria (
        usuario_id,
        accion,
        tabla_afectada,
        registro_id,
        detalles
      )
      VALUES (?, ?, ?, ?, ?)
    `).run(
      usuarioId,
      accion.trim(),
      tabla.trim(),
      registroId,
      detallesJSON
    );

    return {
      success: true,
      auditoriaId: Number(resultado.lastInsertRowid),
      usuarioId
    };
  }
}

module.exports = new AuditManager();
