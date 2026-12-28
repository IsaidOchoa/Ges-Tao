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

// Los tres primeros fallos no generan espera.
const LOCKOUT_DELAYS = [
  0,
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
const RECOVERY_CODE_BYTES = 24;
const RECOVERY_CHALLENGE_DURATION = 5 * 60 * 1000;

const RECOVERY_LOCKOUT_DELAYS = [
  0,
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

class AuthManager {
  constructor() {
    this.session = null;

    // Autorizaciones temporales de recuperación.
    // Se asocian al ID de la ventana, no al renderer.
    this.recoveryChallenges = new Map();
  }

  // ============================================================
  // CONFIGURACIÓN INICIAL
  // ============================================================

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
      console.error(
        '[AUTH] Error consultando configuración inicial:',
        error
      );

      return {
        success: false,
        requiresSetup: false,
        error: 'No fue posible consultar el estado de la instalación.'
      };
    }
  }

  // ============================================================
  // REGISTRAR PRIMER USUARIO
  // ============================================================

  async createInitialUser({
    username,
    password,
    nombreCompleto,
    rol
  }) {
    try {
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

      if (
        nombreNormalizado.length < 2 ||
        nombreNormalizado.length > 120
      ) {
        return {
          success: false,
          error: 'Introduce un nombre completo válido.'
        };
      }

      if (
        rolNormalizado.length < 2 ||
        rolNormalizado.length > 80
      ) {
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

      const passwordHash = await this.hashPassword(password);

      const recoveryCode = this.generateRecoveryCode();
      const recoveryCodeHash = await this.hashPassword(recoveryCode);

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

        const userId = Number(result.lastInsertRowid);

        this.saveRecoveryCode(
          db,
          userId,
          recoveryCodeHash
        );

        return userId;
      });

      const userId = createUser();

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
        },
        recoveryCode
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

      console.error(
        '[AUTH] Error creando usuario inicial:',
        error
      );

      return {
        success: false,
        error: 'No fue posible crear la cuenta inicial.'
      };
    }
  }

  // ============================================================
  // REGISTRAR NUEVA CUENTA
  // ============================================================

  async createUser(
    { username, nombreCompleto, rol },
    auditManager
  ) {
    try {
      if (
        typeof username !== 'string' ||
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
          error: 'El identificador debe tener entre 3 y 30 caracteres y solo puede contener letras, números, puntos, guiones y guiones bajos.'
        };
      }

      if (
        nombreNormalizado.length < 2 ||
        nombreNormalizado.length > 120
      ) {
        return {
          success: false,
          error: 'Introduce un nombre completo válido.'
        };
      }

      if (
        rolNormalizado.length < 2 ||
        rolNormalizado.length > 80
      ) {
        return {
          success: false,
          error: 'Introduce una función o rol válido.'
        };
      }

      if (
        !auditManager ||
        typeof auditManager.registrar !== 'function'
      ) {
        throw new Error('El servicio de auditoría no está disponible.');
      }

      const creatorId = this.getAuthenticatedUserId();

      if (!creatorId) {
        return {
          success: false,
          error: 'Necesitas una sesión activa para crear cuentas.'
        };
      }

      const db = getDB();

      const temporaryPassword = crypto
        .randomBytes(18)
        .toString('base64url');

      const recoveryCode = this.generateRecoveryCode();

      const passwordHash = await this.hashPassword(temporaryPassword);
      const recoveryCodeHash = await this.hashPassword(recoveryCode);

      const createAccount = db.transaction(() => {
        const creator = db.prepare(`
          SELECT id
          FROM usuarios
          WHERE id = ?
            AND estado = 'activo'
        `).get(creatorId);

        if (!creator) {
          throw new Error('CREATOR_ACCOUNT_UNAVAILABLE');
        }

        const result = db.prepare(`
          INSERT INTO usuarios (
            username,
            password_hash,
            nombre_completo,
            rol,
            estado,
            must_change_password,
            created_by_account_id
          )
          VALUES (?, ?, ?, ?, 'activo', 1, ?)
        `).run(
          usernameNormalizado,
          passwordHash,
          nombreNormalizado,
          rolNormalizado,
          creatorId
        );

        const newUserId = Number(result.lastInsertRowid);

        this.saveRecoveryCode(
          db,
          newUserId,
          recoveryCodeHash
        );

        auditManager.registrar(db, {
          accion: 'CREAR_USUARIO',
          tabla: 'usuarios',
          registroId: newUserId,
          detalles: {
            username: usernameNormalizado,
            nombreCompleto: nombreNormalizado,
            rol: rolNormalizado
          }
        });

        return newUserId;
      });

      const userId = createAccount();

      return {
        success: true,
        user: {
          id: userId,
          username: usernameNormalizado,
          nombre: nombreNormalizado,
          rol: rolNormalizado,
          mustChangePassword: true
        },
        temporaryPassword,
        recoveryCode
      };

    } catch (error) {
      if (error.code === 'SQLITE_CONSTRAINT_UNIQUE') {
        return {
          success: false,
          error: 'El identificador institucional ya está registrado.'
        };
      }

      if (error.message === 'CREATOR_ACCOUNT_UNAVAILABLE') {
        return {
          success: false,
          error: 'La cuenta que realiza esta operación ya no está disponible.'
        };
      }

      console.error(
        '[AUTH] Error creando nueva cuenta:',
        error
      );

      return {
        success: false,
        error: 'No fue posible crear la nueva cuenta.'
      };
    }
  }

  // ============================================================
  // HASH DE CONTRASEÑA
  // ============================================================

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

  // ============================================================
  // VERIFICACIÓN DE CONTRASEÑA
  // ============================================================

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
      console.error(
        '[AUTH] Error verificando contraseña:',
        error
      );

      return false;
    }
  }

  // ============================================================
  // GENERAR CÓDIGO DE RECUPERACIÓN
  // ============================================================

  generateRecoveryCode() {
    return crypto
      .randomBytes(RECOVERY_CODE_BYTES)
      .toString('base64url');
  }

  // ============================================================
  // GUARDAR O REEMPLAZAR CÓDIGO DE RECUPERACIÓN
  // ============================================================

  saveRecoveryCode(db, userId, codeHash) {
    db.prepare(`
      INSERT INTO codigos_recuperacion (
        usuario_id,
        codigo_hash,
        created_at,
        expires_at,
        used_at,
        invalidated_at,
        failed_attempts,
        locked_until
      )
      VALUES (?, ?, CURRENT_TIMESTAMP, NULL, NULL, NULL, 0, NULL)
      ON CONFLICT(usuario_id) DO UPDATE SET
        codigo_hash = excluded.codigo_hash,
        created_at = CURRENT_TIMESTAMP,
        expires_at = NULL,
        used_at = NULL,
        invalidated_at = NULL,
        failed_attempts = 0,
        locked_until = NULL
    `).run(userId, codeHash);
  }

  // ============================================================
  // CONSULTAR BLOQUEO DE RECUPERACIÓN
  // ============================================================

  getRecoveryRateLimit(userId) {
    const db = getDB();
    const now = Date.now();

    const record = db.prepare(`
      SELECT failed_attempts, locked_until
      FROM codigos_recuperacion
      WHERE usuario_id = ?
    `).get(userId);

    if (!record) {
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

  // ============================================================
  // REGISTRAR INTENTO FALLIDO DE RECUPERACIÓN
  // ============================================================

  registerFailedRecoveryAttempt(db, userId) {
    const now = Date.now();

    const record = db.prepare(`
      SELECT failed_attempts
      FROM codigos_recuperacion
      WHERE usuario_id = ?
    `).get(userId);

    if (!record) return null;

    const failedAttempts = record.failed_attempts + 1;

    const delayIndex = Math.min(
      failedAttempts - 1,
      RECOVERY_LOCKOUT_DELAYS.length - 1
    );

    const delay = RECOVERY_LOCKOUT_DELAYS[delayIndex];

    const lockedUntil = delay > 0
      ? now + delay
      : null;

    db.prepare(`
      UPDATE codigos_recuperacion
      SET
        failed_attempts = ?,
        locked_until = ?
      WHERE usuario_id = ?
    `).run(
      failedAttempts,
      lockedUntil,
      userId
    );

    return {
      failedAttempts,
      delaySeconds: Math.ceil(delay / 1000)
    };
  }

  // ============================================================
  // CAMBIAR CONTRASEÑA DE LA CUENTA PROPIA
  // ============================================================

  async changeOwnPassword(
    { currentPassword, newPassword },
    auditManager
  ) {
    try {
      if (
        typeof currentPassword !== 'string' ||
        typeof newPassword !== 'string' ||
        !currentPassword ||
        newPassword.length < 10 ||
        newPassword.length > 128
      ) {
        return {
          success: false,
          error: 'Verifica la contraseña actual y que la nueva tenga entre 10 y 128 caracteres.'
        };
      }

      if (
        !auditManager ||
        typeof auditManager.registrar !== 'function'
      ) {
        throw new Error('El servicio de auditoría no está disponible.');
      }

      const userId = this.getAuthenticatedUserId();

      if (!userId) {
        return {
          success: false,
          error: 'Necesitas una sesión activa para cambiar tu contraseña.'
        };
      }

      const db = getDB();

      const user = db.prepare(`
        SELECT id, username, password_hash
        FROM usuarios
        WHERE id = ?
          AND estado = 'activo'
      `).get(userId);

      if (!user) {
        this.session = null;

        return {
          success: false,
          error: 'La cuenta no está disponible.'
        };
      }

      const currentPasswordValid = await this.verifyPassword(
        currentPassword,
        user.password_hash
      );

      if (!currentPasswordValid) {
        return {
          success: false,
          error: 'La contraseña actual es incorrecta.'
        };
      }

      if (currentPassword === newPassword) {
        return {
          success: false,
          error: 'La nueva contraseña debe ser diferente de la actual.'
        };
      }

      const newPasswordHash = await this.hashPassword(newPassword);

      const updatePassword = db.transaction(() => {
        const currentUser = db.prepare(`
          SELECT password_hash
          FROM usuarios
          WHERE id = ?
            AND estado = 'activo'
        `).get(userId);

        if (
          !currentUser ||
          currentUser.password_hash !== user.password_hash
        ) {
          throw new Error('PASSWORD_CHANGED_CONCURRENTLY');
        }

        db.prepare(`
          UPDATE usuarios
          SET
            password_hash = ?,
            must_change_password = 0,
            password_changed_at = CURRENT_TIMESTAMP,
            updated_at = CURRENT_TIMESTAMP
          WHERE id = ?
        `).run(newPasswordHash, userId);

        auditManager.registrar(db, {
          accion: 'CAMBIAR_PASSWORD',
          tabla: 'usuarios',
          registroId: userId,
          detalles: {
            username: user.username
          }
        });
      });

      updatePassword();

      return {
        success: true
      };

    } catch (error) {
      if (error.message === 'PASSWORD_CHANGED_CONCURRENTLY') {
        return {
          success: false,
          error: 'Las credenciales cambiaron durante la operación. Vuelve a intentarlo.'
        };
      }

      console.error(
        '[AUTH] Error cambiando contraseña:',
        error
      );

      return {
        success: false,
        error: 'No fue posible cambiar la contraseña.'
      };
    }
  }

  // ============================================================
  // GENERAR O REEMPLAZAR CÓDIGO PROPIO
  // ============================================================

  async issueRecoveryCode(auditManager) {
    try {
      if (
        !auditManager ||
        typeof auditManager.registrar !== 'function'
      ) {
        throw new Error('El servicio de auditoría no está disponible.');
      }

      const userId = this.getAuthenticatedUserId();

      if (!userId) {
        return {
          success: false,
          error: 'Necesitas una sesión activa para generar tu código de recuperación.'
        };
      }

      const db = getDB();

      const user = db.prepare(`
        SELECT id, username
        FROM usuarios
        WHERE id = ?
          AND estado = 'activo'
      `).get(userId);

      if (!user) {
        this.session = null;

        return {
          success: false,
          error: 'La cuenta no está disponible.'
        };
      }

      const recoveryCode = this.generateRecoveryCode();
      const recoveryCodeHash = await this.hashPassword(recoveryCode);

      const saveCode = db.transaction(() => {
        const activeUser = db.prepare(`
          SELECT id
          FROM usuarios
          WHERE id = ?
            AND estado = 'activo'
        `).get(userId);

        if (!activeUser) {
          throw new Error('ACCOUNT_UNAVAILABLE');
        }

        this.saveRecoveryCode(
          db,
          userId,
          recoveryCodeHash
        );

        auditManager.registrar(db, {
          accion: 'GENERAR_CODIGO_RECUPERACION',
          tabla: 'codigos_recuperacion',
          registroId: userId,
          detalles: {
            username: user.username,
            reemplazo: true
          }
        });
      });

      saveCode();

      return {
        success: true,
        recoveryCode
      };

    } catch (error) {
      if (error.message === 'ACCOUNT_UNAVAILABLE') {
        return {
          success: false,
          error: 'La cuenta ya no está disponible.'
        };
      }

      console.error(
        '[AUTH] Error generando código de recuperación:',
        error
      );

      return {
        success: false,
        error: 'No fue posible generar el código de recuperación.'
      };
    }
  }

  // ============================================================
  // VALIDAR CÓDIGO DE RECUPERACIÓN
  // ============================================================

  async verifyRecoveryCode(
    { username, recoveryCode },
    senderId
  ) {
    try {
      if (
        !Number.isSafeInteger(senderId) ||
        senderId <= 0 ||
        typeof username !== 'string' ||
        typeof recoveryCode !== 'string' ||
        !username.trim() ||
        !recoveryCode
      ) {
        return {
          success: false,
          error: 'No fue posible validar la solicitud. Comprueba los datos e inténtalo nuevamente.'
        };
      }

      // Eliminar cualquier autorización anterior de esta ventana.
      this.recoveryChallenges.delete(senderId);

      const usernameNormalizado = username.trim();
      const db = getDB();

      const user = db.prepare(`
        SELECT id, username, password_hash
        FROM usuarios
        WHERE username = ? COLLATE NOCASE
          AND estado = 'activo'
        LIMIT 1
      `).get(usernameNormalizado);

      // No revelar si el identificador existe.
      if (!user) {
        await this.hashPassword(recoveryCode);

        return {
          success: false,
          error: 'No fue posible validar la solicitud. Comprueba los datos e inténtalo nuevamente.'
        };
      }

      const recovery = db.prepare(`
        SELECT
          codigo_hash,
          expires_at,
          used_at,
          invalidated_at
        FROM codigos_recuperacion
        WHERE usuario_id = ?
      `).get(user.id);

      if (!recovery) {
        await this.hashPassword(recoveryCode);

        return {
          success: false,
          error: 'No fue posible validar la solicitud. Comprueba los datos e inténtalo nuevamente.'
        };
      }

      const rateLimit = this.getRecoveryRateLimit(user.id);

      if (rateLimit.locked) {
        return {
          success: false,
          error: 'Se han realizado demasiados intentos. Espera antes de volver a intentarlo.',
          locked: true,
          remainingSeconds: rateLimit.remainingSeconds
        };
      }

      const codeIsAvailable =
        !recovery.used_at &&
        !recovery.invalidated_at;

      const codeIsValid = codeIsAvailable &&
        await this.verifyPassword(
          recoveryCode,
          recovery.codigo_hash
        );

      // Comprobar también que el código no haya vencido.
      const codeIsNotExpired = codeIsValid
        ? Boolean(db.prepare(`
            SELECT 1 AS valid
            FROM codigos_recuperacion
            WHERE usuario_id = ?
              AND (
                expires_at IS NULL
                OR expires_at > CURRENT_TIMESTAMP
              )
          `).get(user.id))
        : false;

      if (!codeIsValid || !codeIsNotExpired) {
        db.transaction(() => {
          this.registerFailedRecoveryAttempt(db, user.id);
        })();

        const currentLimit = this.getRecoveryRateLimit(user.id);

        return {
          success: false,
          error: currentLimit.locked
            ? 'Se han realizado demasiados intentos. Espera antes de volver a intentarlo.'
            : 'No fue posible validar la solicitud. Comprueba los datos e inténtalo nuevamente.',
          locked: currentLimit.locked,
          remainingSeconds: currentLimit.remainingSeconds
        };
      }

      // Revalidar la cuenta y el código después de la operación
      // asíncrona de verificación.
      const currentState = db.prepare(`
        SELECT
          u.password_hash,
          u.estado,
          c.codigo_hash,
          c.used_at,
          c.invalidated_at,
          CASE
            WHEN c.expires_at IS NULL
              OR c.expires_at > CURRENT_TIMESTAMP
            THEN 1
            ELSE 0
          END AS code_not_expired
        FROM usuarios u
        INNER JOIN codigos_recuperacion c
          ON c.usuario_id = u.id
        WHERE u.id = ?
      `).get(user.id);

      if (
        !currentState ||
        currentState.estado !== 'activo' ||
        currentState.password_hash !== user.password_hash ||
        currentState.codigo_hash !== recovery.codigo_hash ||
        currentState.used_at ||
        currentState.invalidated_at ||
        !currentState.code_not_expired
      ) {
        return {
          success: false,
          error: 'No fue posible validar la solicitud. Comprueba los datos e inténtalo nuevamente.'
        };
      }

      // La autorización permanece exclusivamente en Main Process.
      this.recoveryChallenges.set(senderId, {
        userId: user.id,
        username: user.username,
        passwordHash: user.password_hash,
        recoveryCodeHash: recovery.codigo_hash,
        expiresAt: Date.now() + RECOVERY_CHALLENGE_DURATION
      });

      return {
        success: true
      };

    } catch (error) {
      console.error(
        '[AUTH] Error validando código de recuperación:',
        error
      );

      return {
        success: false,
        error: 'No fue posible validar la solicitud. Inténtalo nuevamente.'
      };
    }
  }

  // ============================================================
  // COMPLETAR RECUPERACIÓN DE CONTRASEÑA
  // ============================================================

  async completePasswordRecovery(
    { newPassword },
    senderId
  ) {
    try {
      if (
        !Number.isSafeInteger(senderId) ||
        senderId <= 0 ||
        typeof newPassword !== 'string' ||
        newPassword.length < 10 ||
        newPassword.length > 128
      ) {
        return {
          success: false,
          error: 'La nueva contraseña debe tener entre 10 y 128 caracteres.'
        };
      }

      const challenge = this.recoveryChallenges.get(senderId);

      if (!challenge) {
        return {
          success: false,
          error: 'La autorización de recuperación no está disponible. Valida nuevamente tu código.'
        };
      }

      // Comprobar vencimiento.
      if (Date.now() >= challenge.expiresAt) {
        this.recoveryChallenges.delete(senderId);

        return {
          success: false,
          error: 'La autorización de recuperación ha vencido. Valida nuevamente tu código.'
        };
      }

      const db = getDB();

      // Evitar que se establezca la misma contraseña anterior.
      const samePassword = await this.verifyPassword(
        newPassword,
        challenge.passwordHash
      );

      if (samePassword) {
        return {
          success: false,
          error: 'La nueva contraseña debe ser diferente de la anterior.'
        };
      }

      // Consumir la autorización antes de iniciar el cambio.
      // Si algo falla, será necesario validar nuevamente el código.
      this.recoveryChallenges.delete(senderId);

      const newPasswordHash = await this.hashPassword(newPassword);

      const newRecoveryCode = this.generateRecoveryCode();
      const newRecoveryCodeHash = await this.hashPassword(
        newRecoveryCode
      );

      const completeRecovery = db.transaction(() => {
        const currentState = db.prepare(`
          SELECT
            u.id,
            u.username,
            u.password_hash,
            u.estado,
            c.codigo_hash,
            c.used_at,
            c.invalidated_at,
            CASE
              WHEN c.expires_at IS NULL
                OR c.expires_at > CURRENT_TIMESTAMP
              THEN 1
              ELSE 0
            END AS code_not_expired
          FROM usuarios u
          INNER JOIN codigos_recuperacion c
            ON c.usuario_id = u.id
          WHERE u.id = ?
        `).get(challenge.userId);

        if (
          !currentState ||
          currentState.estado !== 'activo' ||
          currentState.password_hash !== challenge.passwordHash ||
          currentState.codigo_hash !== challenge.recoveryCodeHash ||
          currentState.used_at ||
          currentState.invalidated_at ||
          Date.now() >= challenge.expiresAt ||
          !currentState.code_not_expired
        ) {
          throw new Error('RECOVERY_AUTHORIZATION_INVALID');
        }

        db.prepare(`
          UPDATE usuarios
          SET
            password_hash = ?,
            must_change_password = 0,
            password_changed_at = CURRENT_TIMESTAMP,
            updated_at = CURRENT_TIMESTAMP
          WHERE id = ?
            AND estado = 'activo'
        `).run(
          newPasswordHash,
          challenge.userId
        );

        // El código anterior queda invalidado y se sustituye
        // por uno nuevo que se mostrará una sola vez.
        this.saveRecoveryCode(
          db,
          challenge.userId,
          newRecoveryCodeHash
        );

        // Limpiar también los intentos fallidos del inicio de sesión.
        db.prepare(`
          DELETE FROM auth_rate_limits
          WHERE username_key = ?
        `).run(currentState.username.toLowerCase());

        // No atribuir la recuperación a otra cuenta.
        db.prepare(`
          INSERT INTO historial_auditoria (
            usuario_id,
            accion,
            tabla_afectada,
            registro_id,
            detalles
          )
          VALUES (NULL, ?, ?, ?, ?)
        `).run(
          'RECUPERAR_CUENTA',
          'usuarios',
          challenge.userId,
          JSON.stringify({
            username: currentState.username,
            metodo: 'codigo_recuperacion'
          })
        );
      });

      completeRecovery();

      return {
        success: true,
        recoveryCode: newRecoveryCode
      };

    } catch (error) {
      if (error.message === 'RECOVERY_AUTHORIZATION_INVALID') {
        return {
          success: false,
          error: 'La autorización de recuperación ya no es válida. Valida nuevamente tu código.'
        };
      }

      console.error(
        '[AUTH] Error completando recuperación de contraseña:',
        error
      );

      return {
        success: false,
        error: 'No fue posible recuperar la cuenta. Inténtalo nuevamente.'
      };
    }
  }

  // ============================================================
  // REGENERAR CREDENCIALES DE PRIMER ACCESO
  // ============================================================

  async regenerateInitialCredentials(
    { targetUserId },
    auditManager
  ) {
    try {
      if (
        !Number.isSafeInteger(Number(targetUserId)) ||
        Number(targetUserId) <= 0
      ) {
        return {
          success: false,
          error: 'La cuenta seleccionada no es válida.'
        };
      }

      if (
        !auditManager ||
        typeof auditManager.registrar !== 'function'
      ) {
        throw new Error('El servicio de auditoría no está disponible.');
      }

      const creatorId = this.getAuthenticatedUserId();

      if (!creatorId) {
        return {
          success: false,
          error: 'Necesitas una sesión activa para regenerar credenciales.'
        };
      }

      const db = getDB();
      const targetId = Number(targetUserId);

      const temporaryPassword = crypto
        .randomBytes(18)
        .toString('base64url');

      const recoveryCode = this.generateRecoveryCode();

      const temporaryPasswordHash = await this.hashPassword(
        temporaryPassword
      );

      const recoveryCodeHash = await this.hashPassword(
        recoveryCode
      );

      const regenerate = db.transaction(() => {
        const creator = db.prepare(`
          SELECT id
          FROM usuarios
          WHERE id = ?
            AND estado = 'activo'
        `).get(creatorId);

        if (!creator) {
          throw new Error('CREATOR_ACCOUNT_UNAVAILABLE');
        }

        const target = db.prepare(`
          SELECT id, username, nombre_completo, rol
          FROM usuarios
          WHERE id = ?
            AND estado = 'activo'
            AND must_change_password = 1
        `).get(targetId);

        if (!target) {
          throw new Error('TARGET_NOT_ELIGIBLE');
        }

        db.prepare(`
          UPDATE usuarios
          SET
            password_hash = ?,
            must_change_password = 1,
            password_changed_at = NULL,
            updated_at = CURRENT_TIMESTAMP
          WHERE id = ?
            AND estado = 'activo'
            AND must_change_password = 1
        `).run(
          temporaryPasswordHash,
          targetId
        );

        this.saveRecoveryCode(
          db,
          targetId,
          recoveryCodeHash
        );

        db.prepare(`
          DELETE FROM auth_rate_limits
          WHERE username_key = ?
        `).run(target.username.toLowerCase());

        auditManager.registrar(db, {
          accion: 'REGENERAR_CREDENCIALES_INICIALES',
          tabla: 'usuarios',
          registroId: targetId,
          detalles: {
            username: target.username
          }
        });

        return {
          id: target.id,
          username: target.username,
          nombre: target.nombre_completo,
          rol: target.rol
        };
      });

      const user = regenerate();

      return {
        success: true,
        user: {
          ...user,
          mustChangePassword: true
        },
        temporaryPassword,
        recoveryCode
      };

    } catch (error) {
      if (error.message === 'CREATOR_ACCOUNT_UNAVAILABLE') {
        return {
          success: false,
          error: 'La cuenta que realiza esta operación ya no está disponible.'
        };
      }

      if (error.message === 'TARGET_NOT_ELIGIBLE') {
        return {
          success: false,
          error: 'Solo se pueden regenerar credenciales de cuentas activas que todavía no han completado su primer acceso.'
        };
      }

      console.error(
        '[AUTH] Error regenerando credenciales iniciales:',
        error
      );

      return {
        success: false,
        error: 'No fue posible regenerar las credenciales.'
      };
    }
  }

  // ============================================================
  // CONSULTAR CUENTAS REGISTRADAS
  // ============================================================

  getAccounts({ page = 1 } = {}) {
    try {
      const accountId = this.getAuthenticatedUserId();

      if (!accountId) {
        return {
          success: false,
          error: 'Necesitas una sesión activa para consultar las cuentas.'
        };
      }

      const parsedPage = Number(page);

      if (
        !Number.isSafeInteger(parsedPage) ||
        parsedPage < 1
      ) {
        return {
          success: false,
          error: 'La página solicitada no es válida.'
        };
      }

      const db = getDB();
      const pageSize = 4;

      // Excluir únicamente la cuenta de la sesión actual.
      const total = db.prepare(`
      SELECT COUNT(*) AS total
      FROM usuarios
      WHERE id <> ?
    `).get(accountId).total;

      const totalPages = Math.max(
        1,
        Math.ceil(total / pageSize)
      );

      const currentPage = Math.min(parsedPage, totalPages);
      const offset = (currentPage - 1) * pageSize;

      const accounts = db.prepare(`
      SELECT
        id,
        username,
        nombre_completo,
        rol,
        estado,
        must_change_password,
        created_at
      FROM usuarios
      WHERE id <> ?
      ORDER BY
        CASE WHEN estado = 'activo' THEN 0 ELSE 1 END,
        nombre_completo COLLATE NOCASE ASC
      LIMIT ?
      OFFSET ?
    `).all(accountId, pageSize, offset);

      return {
        success: true,

        accounts: accounts.map(account => ({
          id: account.id,
          username: account.username,
          nombre: account.nombre_completo,
          rol: account.rol,
          estado: account.estado,
          mustChangePassword: Boolean(
            account.must_change_password
          ),
          createdAt: account.created_at
        })),

        pagination: {
          page: currentPage,
          pageSize,
          total,
          totalPages
        }
      };

    } catch (error) {
      console.error(
        '[AUTH] Error consultando cuentas:',
        error
      );

      return {
        success: false,
        error: 'No fue posible consultar las cuentas registradas.'
      };
    }
  }

  // ============================================================
  // ACTIVAR / DESACTIVAR UNA CUENTA
  // ============================================================

  setAccountStatus(
    { targetUserId, estado },
    auditManager
  ) {
    try {
      const targetId = Number(targetUserId);

      if (
        !Number.isSafeInteger(targetId) ||
        targetId <= 0 ||
        !['activo', 'inactivo'].includes(estado)
      ) {
        return {
          success: false,
          error: 'La cuenta o el estado seleccionado no son válidos.'
        };
      }

      if (
        !auditManager ||
        typeof auditManager.registrar !== 'function'
      ) {
        throw new Error('El servicio de auditoría no está disponible.');
      }

      const actorId = this.getAuthenticatedUserId();

      if (!actorId) {
        return {
          success: false,
          error: 'Necesitas una sesión activa para administrar cuentas.'
        };
      }

      const db = getDB();

      const updateStatus = db.transaction(() => {
        const actor = db.prepare(`
          SELECT id
          FROM usuarios
          WHERE id = ?
            AND estado = 'activo'
        `).get(actorId);

        if (!actor) {
          throw new Error('ACTOR_ACCOUNT_UNAVAILABLE');
        }

        const target = db.prepare(`
          SELECT id, username, nombre_completo, estado
          FROM usuarios
          WHERE id = ?
        `).get(targetId);

        if (!target) {
          throw new Error('TARGET_NOT_FOUND');
        }

        if (target.estado === estado) {
          throw new Error('STATUS_UNCHANGED');
        }

        if (estado === 'inactivo') {
          const activeCount = db.prepare(`
            SELECT COUNT(*) AS total
            FROM usuarios
            WHERE estado = 'activo'
          `).get().total;

          if (activeCount <= 1) {
            throw new Error('LAST_ACTIVE_ACCOUNT');
          }
        }

        db.prepare(`
          UPDATE usuarios
          SET
            estado = ?,
            deactivated_at = CASE
              WHEN ? = 'inactivo' THEN CURRENT_TIMESTAMP
              ELSE NULL
            END,
            deactivated_by_account_id = CASE
              WHEN ? = 'inactivo' THEN ?
              ELSE NULL
            END,
            updated_at = CURRENT_TIMESTAMP
          WHERE id = ?
        `).run(
          estado,
          estado,
          estado,
          actorId,
          targetId
        );

        auditManager.registrar(db, {
          accion: estado === 'activo'
            ? 'ACTIVAR_USUARIO'
            : 'DESACTIVAR_USUARIO',
          tabla: 'usuarios',
          registroId: targetId,
          detalles: {
            username: target.username,
            nombreCompleto: target.nombre_completo,
            estadoAnterior: target.estado,
            estadoNuevo: estado
          }
        });

        return {
          id: target.id,
          username: target.username,
          estado
        };
      });

      const updatedAccount = updateStatus();

      const sessionEnded =
        updatedAccount.id === actorId &&
        estado === 'inactivo';

      if (sessionEnded) {
        this.session = null;
      }

      return {
        success: true,
        account: updatedAccount,
        sessionEnded
      };

    } catch (error) {
      const errors = {
        ACTOR_ACCOUNT_UNAVAILABLE:
          'La cuenta que realiza esta operación ya no está disponible.',

        TARGET_NOT_FOUND:
          'La cuenta seleccionada ya no existe.',

        STATUS_UNCHANGED:
          'La cuenta ya tiene ese estado.',

        LAST_ACTIVE_ACCOUNT:
          'No puedes desactivar la última cuenta activa de Ges-TAO.'
      };

      if (errors[error.message]) {
        if (error.message === 'ACTOR_ACCOUNT_UNAVAILABLE') {
          this.session = null;
        }

        return {
          success: false,
          error: errors[error.message]
        };
      }

      console.error(
        '[AUTH] Error actualizando estado de cuenta:',
        error
      );

      return {
        success: false,
        error: 'No fue posible actualizar el estado de la cuenta.'
      };
    }
  }

  // ============================================================
  // CONSULTAR ESTADO DE INTENTOS DE INICIO DE SESIÓN
  // ============================================================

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

  // ============================================================
  // REGISTRAR INTENTO FALLIDO DE INICIO DE SESIÓN
  // ============================================================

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

  // ============================================================
  // REINICIAR INTENTOS FALLIDOS
  // ============================================================

  clearFailedAttempts(usernameKey) {
    const db = getDB();

    db.prepare(`
      DELETE FROM auth_rate_limits
      WHERE username_key = ?
    `).run(usernameKey);
  }

  // ============================================================
  // INICIAR SESIÓN
  // ============================================================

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

      // Confirmar que la cuenta continúa activa.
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

      this.clearFailedAttempts(usernameKey);

      // Una autenticación nueva invalida las recuperaciones pendientes.
      this.recoveryChallenges.clear();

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
          mustChangePassword: Boolean(
            user.must_change_password
          )
        }
      };

    } catch (error) {
      console.error(
        '[AUTH] Error durante el inicio de sesión:',
        error
      );

      return {
        success: false,
        error: 'No fue posible iniciar sesión. Inténtalo nuevamente.'
      };
    }
  }

  // ============================================================
  // CONSULTAR SESIÓN
  // ============================================================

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
          mustChangePassword: Boolean(
            user.must_change_password
          )
        }
      };

    } catch (error) {
      console.error(
        '[AUTH] Error consultando sesión:',
        error
      );

      this.session = null;

      return {
        success: false,
        authenticated: false,
        user: null,
        error: 'No fue posible consultar la sesión.'
      };
    }
  }

  // ============================================================
  // CERRAR SESIÓN
  // ============================================================

  logout() {
    this.session = null;
    this.recoveryChallenges.clear();

    return {
      success: true
    };
  }

  // ============================================================
  // OBTENER ID DEL USUARIO AUTENTICADO
  // ============================================================

  getAuthenticatedUserId() {
    const result = this.getSession();

    if (!result.success || !result.authenticated) {
      return null;
    }

    return result.user.id;
  }
}

module.exports = new AuthManager();