
// src/main/handlers/authHandlers.js

const { ipcMain } = require('electron');
const AuthManager = require('../auth/AuthManager');

module.exports = (auditManager) => {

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
  // CREAR NUEVA CUENTA
  // =========================================

  ipcMain.handle('create-user', async (event, data) => {
    try {
      console.log('[IPC] Solicitud de creación de cuenta.');

      return await AuthManager.createUser(
        data || {},
        auditManager
      );

    } catch (error) {
      console.error('[IPC] Error en create-user:', error);

      return {
        success: false,
        error: 'No fue posible crear la nueva cuenta.'
      };
    }
  });

  // =========================================
  // CAMBIAR CONTRASEÑA PROPIA
  // =========================================

  ipcMain.handle('change-own-password', async (event, data) => {
    try {
      console.log('[IPC] Solicitud de cambio de contraseña.');

      return await AuthManager.changeOwnPassword(
        data || {},
        auditManager
      );

    } catch (error) {
      console.error('[IPC] Error en change-own-password:', error);

      return {
        success: false,
        error: 'No fue posible cambiar la contraseña.'
      };
    }
  });

  // =========================================
  // GENERAR CÓDIGO DE RECUPERACIÓN PROPIO
  // =========================================

  ipcMain.handle('issue-recovery-code', async () => {
    try {
      console.log('[IPC] Solicitud de generación de código de recuperación.');

      return await AuthManager.issueRecoveryCode(auditManager);

    } catch (error) {
      console.error('[IPC] Error en issue-recovery-code:', error);

      return {
        success: false,
        error: 'No fue posible generar el código de recuperación.'
      };
    }
  });

  // =========================================
  // VALIDAR CÓDIGO DE RECUPERACIÓN
  // =========================================

  ipcMain.handle('verify-recovery-code', async (event, data) => {
    try {
      console.log('[IPC] Solicitud de validación de código de recuperación.');

      return await AuthManager.verifyRecoveryCode(
        data || {},
        event.sender.id
      );

    } catch (error) {
      console.error('[IPC] Error en verify-recovery-code:', error);

      return {
        success: false,
        error: 'No fue posible validar el código de recuperación.'
      };
    }
  });

  // =========================================
  // COMPLETAR RECUPERACIÓN DE CONTRASEÑA
  // =========================================

  ipcMain.handle('complete-password-recovery', async (event, data) => {
    try {
      console.log('[IPC] Solicitud para completar la recuperación de contraseña.');

      return await AuthManager.completePasswordRecovery(
        data || {},
        event.sender.id
      );

    } catch (error) {
      console.error('[IPC] Error en complete-password-recovery:', error);

      return {
        success: false,
        error: 'No fue posible completar la recuperación de la cuenta.'
      };
    }
  });

  // =========================================
  // REGENERAR CREDENCIALES DE PRIMER ACCESO
  // =========================================

  ipcMain.handle('regenerate-initial-credentials', async (event, data) => {
    try {
      console.log('[IPC] Solicitud de regeneración de credenciales iniciales.');

      return await AuthManager.regenerateInitialCredentials(
        data || {},
        auditManager
      );

    } catch (error) {
      console.error('[IPC] Error en regenerate-initial-credentials:', error);

      return {
        success: false,
        error: 'No fue posible regenerar las credenciales.'
      };
    }
  });

  // =========================================
  // CONSULTAR CUENTAS REGISTRADAS
  // =========================================

  ipcMain.handle('get-accounts', async (event, data) => {
    try {
      return AuthManager.getAccounts(data || {});
    } catch (error) {
      console.error('[IPC] Error en get-users:', error);

      return {
        success: false,
        error: 'No fue posible consultar las cuentas registradas.'
      };
    }
  });

  // =========================================
  // ACTIVAR / DESACTIVAR CUENTA
  // =========================================

  ipcMain.handle('set-account-status', async (event, data) => {
    try {
      return AuthManager.setAccountStatus(
        data || {},
        auditManager
      );
    } catch (error) {
      console.error('[IPC] Error en set-user-status:', error);

      return {
        success: false,
        error: 'No fue posible modificar el estado de la cuenta.'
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
