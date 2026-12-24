
// src/main/handlers/authHandlers.js

const { ipcMain } = require('electron');
const AuthManager = require('../auth/AuthManager');

module.exports = () => {

  // =========================================
  // CONSULTAR CONFIGURACIÓN INICIAL
  // =========================================

  ipcMain.handle('get-setup-status', async () => {
    try {
      return AuthManager.getSetupStatus();
    } catch (error) {
      console.error('[IPC] Error en get-setup-status:', error);

      return {
        success: false,
        requiresSetup: false,
        error: 'No fue posible consultar la configuración inicial.'
      };
    }
  });

  // =========================================
  // CREAR PRIMER USUARIO
  // =========================================

  ipcMain.handle('create-initial-user', async (event, data) => {
    try {
      console.log('[IPC] Solicitud de registro inicial.');

      return await AuthManager.createInitialUser(data || {});

    } catch (error) {
      console.error('[IPC] Error en create-initial-user:', error);

      return {
        success: false,
        error: 'No fue posible crear la cuenta inicial.'
      };
    }
  });

  // =========================================
  // INICIAR SESIÓN
  // =========================================

  ipcMain.handle('login-user', async (event, credentials) => {
    try {
      const { username, password } = credentials || {};

      console.log(`[IPC] Solicitud de login: ${username || '(vacío)'}`);

      return await AuthManager.login(username, password);

    } catch (error) {
      console.error('[IPC] Error en login-user:', error);

      return {
        success: false,
        error: 'No fue posible procesar el inicio de sesión.'
      };
    }
  });

  // =========================================
  // CONSULTAR SESIÓN ACTUAL
  // =========================================

  ipcMain.handle('get-session', async () => {
    try {
      return AuthManager.getSession();

    } catch (error) {
      console.error('[IPC] Error en get-session:', error);

      return {
        success: false,
        authenticated: false,
        user: null
      };
    }
  });

  // =========================================
  // CERRAR SESIÓN
  // =========================================

  ipcMain.handle('logout-user', async () => {
    try {
      return AuthManager.logout();

    } catch (error) {
      console.error('[IPC] Error en logout-user:', error);

      return {
        success: false,
        error: 'No fue posible cerrar la sesión.'
      };
    }
  });

};
