/* src/main/auth/sessionManager.js*/
const sessions = new Map();

/**
 * Crea una sesión vinculada al WebContents que inició sesión.
 */
function createSession(webContents, user) {
  if (!webContents || webContents.isDestroyed()) {
    throw new Error("No se puede crear una sesión para una ventana inexistente.");
  }

  const session = {
    userId: user.id,
    username: user.username,
    nombre: user.nombre_completo,
    rol: user.rol,
    createdAt: Date.now(),
  };

  sessions.set(webContents.id, session);

  return { ...session };
}

/**
 * Devuelve la sesión asociada al proceso renderer que realiza la petición.
 * También comprueba que la cuenta continúe activa en SQLite.
 */
function getActiveSession(event, db) {
  const webContents = event?.sender;

  if (!webContents || webContents.isDestroyed()) {
    return null;
  }

  const session = sessions.get(webContents.id);

  if (!session) {
    return null;
  }

  const user = db.prepare(`
    SELECT id, username, nombre_completo, rol, estado
    FROM usuarios
    WHERE id = ?
  `).get(session.userId);

  if (!user || user.estado !== "activo") {
    sessions.delete(webContents.id);
    return null;
  }

  return {
    userId: user.id,
    username: user.username,
    nombre: user.nombre_completo,
    rol: user.rol,
    createdAt: session.createdAt,
  };
}

/**
 * Invalida la sesión de la ventana que realiza la petición.
 */
function destroySession(event) {
  const webContents = event?.sender;

  if (!webContents) return false;

  return sessions.delete(webContents.id);
}

/**
 * Invalida todas las sesiones asociadas a una cuenta.
 * Útil cuando una cuenta es desactivada.
 */
function destroyUserSessions(userId) {
  let invalidated = 0;

  for (const [webContentsId, session] of sessions.entries()) {
    if (session.userId === userId) {
      sessions.delete(webContentsId);
      invalidated++;
    }
  }

  return invalidated;
}

/**
 * Comprueba que una petición provenga de una sesión activa.
 */
function requireSession(event, db) {
  const session = getActiveSession(event, db);

  if (!session) {
    throw new Error("Sesión no válida o expirada. Inicia sesión nuevamente.");
  }

  return session;
}

module.exports = {
  createSession,
  getActiveSession,
  destroySession,
  destroyUserSessions,
  requireSession,
};
