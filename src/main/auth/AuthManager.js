// src/main/auth/AuthManager.js

const crypto = require('node:crypto');
const { promisify } = require('node:util');
const { getDB } = require('../database');

const scryptAsync = promisify(crypto.scrypt);

const SCRYPT_CONFIG = {
  N: 16384,
  r: 8,
  p: 1,
  keyLength: 64,
  maxmem: 64 * 1024 * 1024
};

// Retardos progresivos en milisegundos.
// Los dos primeros fallos no generan espera.
const LOCKOUT_DELAYS = [
  0,
  0,
  15_000,
  30_000,
  60_000,
  120_000,
  300_000,
  600_000,
  900_000
];

const RESET_WINDOW = 24 * 60 * 60 * 1000;

class AuthManager {
  constructor() {
    this.session = null;
  }


  // =========================================
  // CONSULTAR SI SE REQUIERE EL REGISTRO INICIAL
  // =========================================

  getSetupStatus() {
    try {
      const db = getDB();

      const total = db.prepare(`
        SELECT COUNT(*) AS total
        FROM usuarios
      `).get().total;

      return {
        success: true,
        requiresSetup: total === 0
      };

    } catch (error) {
      console.error('[AUTH] Error consultando configuración inicial:', error);

      return {
        success: false,
        requiresSetup: false,
        error: 'No fue posible consultar el estado de la instalación.'
      };
    }
  }

  // =========================================
  // REGISTRAR PRIMER USUARIO
  // =========================================

  async createInitialUser({ username, password, nombreCompleto, rol }) {
    try {
      // Validaciones básicas.
      if (
        typeof username !== 'string' ||
        typeof password !== 'string' ||
        typeof nombreCompleto !== 'string' ||
        typeof rol !== 'string'
      ) {
        return {
          success: false,
          error: 'Los datos proporcionados no son válidos.'
        };
      }

      const usernameNormalizado = username.trim();
      const nombreNormalizado = nombreCompleto.trim();
      const rolNormalizado = rol.trim();

      if (!/^[a-zA-Z0-9._-]{3,30}$/.test(usernameNormalizado)) {
        return {
          success: false,
          error: 'El usuario debe tener entre 3 y 30 caracteres y solo puede contener letras, números, puntos, guiones y guiones bajos.'
        };
      }

      if (nombreNormalizado.length < 2 || nombreNormalizado.length > 120) {
        return {
          success: false,
          error: 'Introduce un nombre completo válido.'
        };
      }

      if (rolNormalizado.length < 2 || rolNormalizado.length > 80) {
        return {
          success: false,
          error: 'Introduce una función o rol válido.'
        };
      }

      if (password.length < 10 || password.length > 128) {
        return {
          success: false,
          error: 'La contraseña debe tener entre 10 y 128 caracteres.'
        };
      }

      const db = getDB();

      // Comprobación preliminar para evitar calcular un hash innecesario.
      const existingUsers = db.prepare(`
        SELECT COUNT(*) AS total
        FROM usuarios
      `).get().total;

      if (existingUsers > 0) {
        return {
          success: false,
          error: 'La configuración inicial ya fue completada.'
        };
      }

      // El hash se calcula antes de abrir la transacción.
      const passwordHash = await this.hashPassword(password);

      // La comprobación definitiva y la inserción son atómicas.
      const createUser = db.transaction(() => {
        const total = db.prepare(`
          SELECT COUNT(*) AS total
          FROM usuarios
        `).get().total;

        if (total > 0) {
          throw new Error('INITIAL_SETUP_ALREADY_COMPLETED');
        }

        const result = db.prepare(`
          INSERT INTO usuarios (
            username,
            password_hash,
            nombre_completo,
            rol,
            estado,
            must_change_password,
            password_changed_at
          )
          VALUES (?, ?, ?, ?, 'activo', 0, CURRENT_TIMESTAMP)
        `).run(
          usernameNormalizado,
          passwordHash,
          nombreNormalizado,
          rolNormalizado
        );

        return Number(result.lastInsertRowid);
      });

      const userId = createUser();

      // Crear sesión después de confirmar la transacción.
      this.session = {
        userId,
        createdAt: Date.now()
      };

      return {
        success: true,
        user: {
          id: userId,
          username: usernameNormalizado,
          nombre: nombreNormalizado,
          rol: rolNormalizado,
          mustChangePassword: false
        }
      };

    } catch (error) {
      if (error.message === 'INITIAL_SETUP_ALREADY_COMPLETED') {
        return {
          success: false,
          error: 'La configuración inicial ya fue completada.'
        };
      }

      if (error.code === 'SQLITE_CONSTRAINT_UNIQUE') {
        return {
          success: false,
          error: 'El nombre de usuario ya está registrado.'
        };
      }

      console.error('[AUTH] Error creando usuario inicial:', error);

      return {
        success: false,
        error: 'No fue posible crear la cuenta inicial.'
      };
    }
  }

  // =========================================
  // 1. HASH DE CONTRASEÑA
  // =========================================

  async hashPassword(password) {
    if (typeof password !== 'string' || password.length === 0) {
      throw new Error('La contraseña no es válida.');
    }

    const salt = crypto.randomBytes(16);

    const derivedKey = await scryptAsync(
      password,
      salt,
      SCRYPT_CONFIG.keyLength,
      {
        N: SCRYPT_CONFIG.N,
        r: SCRYPT_CONFIG.r,
        p: SCRYPT_CONFIG.p,
        maxmem: SCRYPT_CONFIG.maxmem
      }
    );

    return [
      'scrypt',
      SCRYPT_CONFIG.N,
      SCRYPT_CONFIG.r,
      SCRYPT_CONFIG.p,
      salt.toString('hex'),
      derivedKey.toString('hex')
    ].join('$');
  }

  // =========================================
  // 2. VERIFICACIÓN DE CONTRASEÑA
  // =========================================

  async verifyPassword(password, storedHash) {
    try {
      if (
        typeof password !== 'string' ||
        typeof storedHash !== 'string'
      ) {
        return false;
      }

      const parts = storedHash.split('$');

      if (parts.length !== 6 || parts[0] !== 'scrypt') {
        return false;
      }

      const N = Number(parts[1]);
      const r = Number(parts[2]);
      const p = Number(parts[3]);
      const saltHex = parts[4];
      const hashHex = parts[5];

      if (
        N !== SCRYPT_CONFIG.N ||
        r !== SCRYPT_CONFIG.r ||
        p !== SCRYPT_CONFIG.p ||
        !/^[0-9a-f]{32}$/i.test(saltHex) ||
        !/^[0-9a-f]{128}$/i.test(hashHex)
      ) {
        return false;
      }

      const salt = Buffer.from(saltHex, 'hex');
      const originalHash = Buffer.from(hashHex, 'hex');

      const derivedKey = await scryptAsync(
        password,
        salt,
        originalHash.length,
        {
          N,
          r,
          p,
          maxmem: SCRYPT_CONFIG.maxmem
        }
      );

      return crypto.timingSafeEqual(
        derivedKey,
        originalHash
      );

    } catch (error) {
      console.error('[AUTH] Error verificando contraseña:', error);
      return false;
    }
  }

  // =========================================
  // 3. CONSULTAR ESTADO DE INTENTOS
  // =========================================

  getRateLimit(usernameKey) {
    const db = getDB();
    const now = Date.now();

    const record = db.prepare(`
      SELECT failed_attempts, locked_until, last_attempt_at
      FROM auth_rate_limits
      WHERE username_key = ?
    `).get(usernameKey);

    if (!record) {
      return {
        locked: false,
        failedAttempts: 0,
        remainingSeconds: 0
      };
    }

    // Reiniciar después de 24 horas sin actividad.
    if (now - record.last_attempt_at >= RESET_WINDOW) {
      db.prepare(`
        DELETE FROM auth_rate_limits
        WHERE username_key = ?
      `).run(usernameKey);

      return {
        locked: false,
        failedAttempts: 0,
        remainingSeconds: 0
      };
    }

    const remainingMs = record.locked_until
      ? Math.max(0, record.locked_until - now)
      : 0;

    return {
      locked: remainingMs > 0,
      failedAttempts: record.failed_attempts,
      remainingSeconds: Math.ceil(remainingMs / 1000)
    };
  }

  // =========================================
  // 4. REGISTRAR INTENTO FALLIDO
  // =========================================

  registerFailedAttempt(usernameKey) {
    const db = getDB();
    const now = Date.now();

    const previous = this.getRateLimit(usernameKey);

    const failedAttempts = previous.failedAttempts + 1;

    const delayIndex = Math.min(
      failedAttempts - 1,
      LOCKOUT_DELAYS.length - 1
    );

    const delay = LOCKOUT_DELAYS[delayIndex];

    const lockedUntil = delay > 0
      ? now + delay
      : null;

    db.prepare(`
      INSERT INTO auth_rate_limits (
        username_key,
        failed_attempts,
        locked_until,
        last_attempt_at
      )
      VALUES (?, ?, ?, ?)
      ON CONFLICT(username_key) DO UPDATE SET
        failed_attempts = excluded.failed_attempts,
        locked_until = excluded.locked_until,
        last_attempt_at = excluded.last_attempt_at
    `).run(
      usernameKey,
      failedAttempts,
      lockedUntil,
      now
    );

    return {
      failedAttempts,
      delaySeconds: Math.ceil(delay / 1000)
    };
  }

  // =========================================
  // 5. REINICIAR INTENTOS
  // =========================================

  clearFailedAttempts(usernameKey) {
    const db = getDB();

    db.prepare(`
      DELETE FROM auth_rate_limits
      WHERE username_key = ?
    `).run(usernameKey);
  }

  // =========================================
  // 6. INICIAR SESIÓN
  // =========================================

  async login(username, password) {
    try {
      if (
        typeof username !== 'string' ||
        typeof password !== 'string' ||
        !username.trim() ||
        !password
      ) {
        return {
          success: false,
          error: 'Introduce tu usuario y contraseña.'
        };
      }

      const usernameNormalizado = username.trim();
      const usernameKey = usernameNormalizado.toLowerCase();

      const db = getDB();

      // Comprobar primero si existe una espera activa.
      const rateLimit = this.getRateLimit(usernameKey);

      if (rateLimit.locked) {
        return {
          success: false,
          error: 'Credenciales incorrectas. Espera un momento para volver a intentar.',
          locked: true,
          remainingSeconds: rateLimit.remainingSeconds
        };
      }

      const user = db.prepare(`
        SELECT
          id,
          username,
          password_hash,
          nombre_completo,
          rol,
          estado,
          must_change_password
        FROM usuarios
        WHERE username = ? COLLATE NOCASE
        LIMIT 1
      `).get(usernameNormalizado);

      // Cuenta inexistente o inactiva.
      if (!user || user.estado !== 'activo') {
        const attempt = this.registerFailedAttempt(usernameKey);

        return {
          success: false,
          error: 'Credenciales incorrectas.',
          locked: attempt.delaySeconds > 0,
          remainingSeconds: attempt.delaySeconds
        };
      }

      const passwordValida = await this.verifyPassword(
        password,
        user.password_hash
      );

      if (!passwordValida) {
        const attempt = this.registerFailedAttempt(usernameKey);

        return {
          success: false,
          error: 'Credenciales incorrectas. Espera un momento para volver a intentar.',
          locked: attempt.delaySeconds > 0,
          remainingSeconds: attempt.delaySeconds
        };
      }

      // Confirmar nuevamente que la cuenta continúa activa.
      const result = db.prepare(`
        UPDATE usuarios
        SET last_login_at = CURRENT_TIMESTAMP
        WHERE id = ?
          AND estado = 'activo'
      `).run(user.id);

      if (result.changes !== 1) {
        this.clearFailedAttempts(usernameKey);

        return {
          success: false,
          error: 'La cuenta no está disponible.'
        };
      }

      // Reiniciar contador después de una autenticación correcta.
      this.clearFailedAttempts(usernameKey);

      // Crear sesión en memoria.
      this.session = {
        userId: user.id,
        createdAt: Date.now()
      };

      return {
        success: true,
        user: {
          id: user.id,
          username: user.username,
          nombre: user.nombre_completo,
          rol: user.rol,
          mustChangePassword: Boolean(user.must_change_password)
        }
      };

    } catch (error) {
      console.error('[AUTH] Error durante el inicio de sesión:', error);

      return {
        success: false,
        error: 'No fue posible iniciar sesión. Inténtalo nuevamente.'
      };
    }
  }

  // =========================================
  // 7. CONSULTAR SESIÓN
  // =========================================

  getSession() {
    try {
      if (!this.session) {
        return {
          success: true,
          authenticated: false,
          user: null
        };
      }

      const db = getDB();

      const user = db.prepare(`
        SELECT
          id,
          username,
          nombre_completo,
          rol,
          estado,
          must_change_password
        FROM usuarios
        WHERE id = ?
        LIMIT 1
      `).get(this.session.userId);

      if (!user || user.estado !== 'activo') {
        this.session = null;

        return {
          success: true,
          authenticated: false,
          user: null
        };
      }

      return {
        success: true,
        authenticated: true,
        user: {
          id: user.id,
          username: user.username,
          nombre: user.nombre_completo,
          rol: user.rol,
          mustChangePassword: Boolean(user.must_change_password)
        }
      };

    } catch (error) {
      console.error('[AUTH] Error consultando sesión:', error);

      this.session = null;

      return {
        success: false,
        authenticated: false,
        user: null,
        error: 'No fue posible consultar la sesión.'
      };
    }
  }

  // =========================================
  // 8. CERRAR SESIÓN
  // =========================================

  logout() {
    this.session = null;

    return {
      success: true
    };
  }

  // =========================================
  // 9. OBTENER ID DE USUARIO AUTENTICADO
  // =========================================

  getAuthenticatedUserId() {
    const result = this.getSession();

    if (!result.success || !result.authenticated) {
      return null;
    }

    return result.user.id;
  }
}

module.exports = new AuthManager();
