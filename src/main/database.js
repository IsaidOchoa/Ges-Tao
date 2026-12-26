//src/main/database.js
const { app } = require("electron");
const path = require("node:path");
const crypto = require("node:crypto");
const Database = require("better-sqlite3");

let dbInstance = null;

// ============================================================
// VERSIONADO (punto 12: identificadores que no deben confundirse)
// ============================================================
const SCHEMA_VERSION = 2; // versión de la estructura de la BD
const SYNC_PROTOCOL_VERSION = 1; // versión del protocolo de sincronización

// ============================================================
// UTILIDADES
// ============================================================

/**
 * Genera un ID global único compuesto:
 * prefijo (8 chars del hash SHA-256 de installation_id) + UUID v4
 */
function generarIdGlobal(installationId) {
  const prefijo = crypto
    .createHash("sha256")
    .update(installationId)
    .digest("hex")
    .slice(0, 8);
  return `${prefijo}-${crypto.randomUUID()}`;
}

/**
 * Obtiene o crea la identidad única de esta instalación.
 * IMPORTANTE: actualizar Gestao NO regenera el installation_id.
 */
function obtenerOCrearInstallation(db) {
  const row = db
    .prepare("SELECT installation_id FROM installation WHERE id = 1")
    .get();
  if (row) return row.installation_id;

  const newId = crypto.randomUUID();
  db.prepare(
    `INSERT INTO installation
    (id, installation_id, nombre, app_version, schema_version, sync_protocol_version)
    VALUES (1, ?, ?, ?, ?, ?)`,
  ).run(
    newId,
    "Instalación Ges-TAO",
    app.getVersion(),
    SCHEMA_VERSION,
    SYNC_PROTOCOL_VERSION,
  );

  console.log(`[DB] Installation creada: ${newId}`);
  return newId;
}

/**
 * Actualiza versiones sin tocar installation_id (identidad permanente).
 */
function actualizarVersionesInstallation(db) {
  db.prepare(
    `UPDATE installation
    SET app_version = ?, schema_version = ?, sync_protocol_version = ?
    WHERE id = 1`,
  ).run(app.getVersion(), SCHEMA_VERSION, SYNC_PROTOCOL_VERSION);
}

// ============================================================
// INICIALIZACIÓN
// ============================================================

function getDB() {
  if (dbInstance) return dbInstance;
  try {
    const dbPath = path.join(app.getPath("userData"), "ges-tao.db");
    console.log(`[DB] Ruta: ${dbPath}`);
    dbInstance = new Database(dbPath);
    dbInstance.pragma("journal_mode = WAL");
    dbInstance.pragma("foreign_keys = ON");

    initSchema(dbInstance);
    obtenerOCrearInstallation(dbInstance);
    actualizarVersionesInstallation(dbInstance);
    instalarTriggersCaptura(dbInstance);
    seedData(dbInstance);

    console.log("[DB] Sistema listo.");
    return dbInstance;
  } catch (error) {
    console.error("[DB] Error crítico:", error);
    throw error;
  }
}

// ============================================================
// ESQUEMA - CAPA FUNCIONAL
// ============================================================

function initSchema(db) {
  console.log("[DB] Verificando esquema...");

  // 1. USUARIOS (cuentas locales, NO sincronizables)
  db.exec(`CREATE TABLE IF NOT EXISTS usuarios (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT NOT NULL UNIQUE COLLATE NOCASE,
    password_hash TEXT NOT NULL,
    nombre_completo TEXT NOT NULL,
    rol TEXT NOT NULL CHECK(length(trim(rol)) > 0),
    estado TEXT NOT NULL DEFAULT 'activo'
      CHECK(estado IN ('activo', 'inactivo')),
    must_change_password INTEGER NOT NULL DEFAULT 1
      CHECK(must_change_password IN (0, 1)),
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    created_by_account_id INTEGER,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    password_changed_at DATETIME,
    last_login_at DATETIME,
    deactivated_at DATETIME,
    deactivated_by_account_id INTEGER,
    FOREIGN KEY (created_by_account_id)
      REFERENCES usuarios(id) ON DELETE RESTRICT,
    FOREIGN KEY (deactivated_by_account_id)
      REFERENCES usuarios(id) ON DELETE RESTRICT
    )
  `);
  db.exec(`CREATE INDEX IF NOT EXISTS idx_usuarios_estado
    ON usuarios(estado)
  `);
  db.exec(`CREATE INDEX IF NOT EXISTS idx_usuarios_created_by
    ON usuarios(created_by_account_id)
  `);

  // 1.1. CÓDIGOS DE RECUPERACIÓN (locales, NO sincronizables)
  db.exec(`CREATE TABLE IF NOT EXISTS codigos_recuperacion (
    usuario_id INTEGER PRIMARY KEY,
    codigo_hash TEXT NOT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    expires_at DATETIME,
    used_at DATETIME,
    invalidated_at DATETIME,
    failed_attempts INTEGER NOT NULL DEFAULT 0
      CHECK(failed_attempts >= 0),
    locked_until INTEGER,
    FOREIGN KEY (usuario_id)
      REFERENCES usuarios(id) ON DELETE RESTRICT
  )`);
  // 1.2. PROTECCIÓN DE LA ÚLTIMA CUENTA ACTIVA
  db.exec(`
    DROP TRIGGER IF EXISTS trg_usuarios_ultima_cuenta_activa;
  `);

  db.exec(`
    CREATE TRIGGER trg_usuarios_ultima_cuenta_activa
    BEFORE UPDATE OF estado ON usuarios
    FOR EACH ROW
    WHEN OLD.estado = 'activo'
      AND NEW.estado = 'inactivo'
      AND (
        SELECT COUNT(*)
        FROM usuarios
        WHERE estado = 'activo'
      ) <= 1
    BEGIN
      SELECT RAISE(
        ABORT,
        'No se puede desactivar la última cuenta activa.'
      );
    END;
  `);

  db.exec(`
  DROP TRIGGER IF EXISTS trg_usuarios_no_eliminar;
`);
  // 1.3. Proteccion contra eliminaciones
  db.exec(`
    CREATE TRIGGER trg_usuarios_no_eliminar
    BEFORE DELETE ON usuarios
    FOR EACH ROW
    BEGIN
      SELECT RAISE(
        ABORT,
        'Las cuentas de usuario no pueden eliminarse físicamente.'
      );
    END;
  `);

  // 1.4. CONTROL DE INTENTOS DE AUTENTICACIÓN
  db.exec(`
    CREATE TABLE IF NOT EXISTS auth_rate_limits (
      username_key TEXT PRIMARY KEY COLLATE NOCASE,
      failed_attempts INTEGER NOT NULL DEFAULT 0
        CHECK(failed_attempts >= 0),
      locked_until INTEGER,
      last_attempt_at INTEGER NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_auth_rate_limits_last_attempt
    ON auth_rate_limits(last_attempt_at);
  `);

  // 2. DOCENTES (sincronizable + soft delete)
  db.exec(`CREATE TABLE IF NOT EXISTS docentes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    id_global TEXT NOT NULL UNIQUE,
    codigo TEXT UNIQUE NOT NULL,
    apellido_paterno TEXT NOT NULL,
    apellido_materno TEXT,
    nombres TEXT NOT NULL,
    correo_contacto TEXT,
    telefono_contacto TEXT,
    tratamiento TEXT NOT NULL,
    articulo TEXT NOT NULL,
    nivel_academico TEXT,
    estado TEXT DEFAULT 'activo' CHECK(estado IN ('activo','inactivo','archivado')),
    version INTEGER NOT NULL DEFAULT 1,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    deleted_at DATETIME
  )`);
  db.exec(
    `CREATE INDEX IF NOT EXISTS idx_docentes_id_global ON docentes(id_global)`,
  );
  db.exec(`CREATE INDEX IF NOT EXISTS idx_docentes_codigo ON docentes(codigo)`);

  // 3. PERIODOS (sincronizable + soft delete)
  db.exec(`CREATE TABLE IF NOT EXISTS periodos (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    id_global TEXT NOT NULL UNIQUE,
    clave TEXT UNIQUE NOT NULL,
    descripcion TEXT NOT NULL,
    fecha_inicio DATE NOT NULL,
    fecha_fin DATE NOT NULL,
    estado TEXT DEFAULT 'activo' CHECK(estado IN ('activo','inactivo')),
    es_vigente_forzado INTEGER DEFAULT 0 CHECK(es_vigente_forzado IN (0,1)),
    ano_inicio INTEGER GENERATED ALWAYS AS (CAST(strftime('%Y',fecha_inicio) AS INTEGER)) VIRTUAL,
    version INTEGER NOT NULL DEFAULT 1,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    deleted_at DATETIME
  )`);
  db.exec(
    `CREATE INDEX IF NOT EXISTS idx_periodos_id_global ON periodos(id_global)`,
  );

  // 4. SEMESTRES (sincronizable + soft delete)
  db.exec(`CREATE TABLE IF NOT EXISTS semestres (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    id_global TEXT NOT NULL UNIQUE,
    clave TEXT UNIQUE NOT NULL,
    nombre TEXT NOT NULL,
    orden INTEGER UNIQUE CHECK(orden BETWEEN 1 AND 14),
    estado TEXT DEFAULT 'activo',
    version INTEGER NOT NULL DEFAULT 1,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    deleted_at DATETIME
  )`);
  db.exec(
    `CREATE INDEX IF NOT EXISTS idx_semestres_id_global ON semestres(id_global)`,
  );

  // 5. PLANES DE ESTUDIO (sincronizable + soft delete)
  db.exec(`CREATE TABLE IF NOT EXISTS planes_estudio (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    id_global TEXT NOT NULL UNIQUE,
    clave TEXT UNIQUE NOT NULL,
    nombre TEXT NOT NULL,
    nivel TEXT CHECK(nivel IN ('licenciatura','maestria','doctorado','especialidad')),
    estado TEXT DEFAULT 'activo',
    version INTEGER NOT NULL DEFAULT 1,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    deleted_at DATETIME
  )`);
  db.exec(
    `CREATE INDEX IF NOT EXISTS idx_planes_id_global ON planes_estudio(id_global)`,
  );

  // 6. EXPERIENCIAS EDUCATIVAS (sincronizable + soft delete)
  db.exec(`CREATE TABLE IF NOT EXISTS experiencias_educativas (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    id_global TEXT NOT NULL UNIQUE,
    clave_ee TEXT UNIQUE NOT NULL,
    nombre TEXT NOT NULL,
    tipo TEXT,
    creditos INTEGER DEFAULT 0,
    creditos_teoria INTEGER DEFAULT 0,
    creditos_practica INTEGER DEFAULT 0,
    creditos_otros INTEGER DEFAULT 0,
    horas_teoria INTEGER DEFAULT 0,
    horas_practica INTEGER DEFAULT 0,
    area TEXT,
    linea_investigacion TEXT,
    programa_academico TEXT,
    nrc TEXT UNIQUE,
    estado TEXT DEFAULT 'activa',
    version INTEGER NOT NULL DEFAULT 1,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    deleted_at DATETIME
  )`);
  db.exec(
    `CREATE INDEX IF NOT EXISTS idx_ee_id_global ON experiencias_educativas(id_global)`,
  );

  // 7. MALLA CURRICULAR (sincronizable como relación)
  db.exec(`CREATE TABLE IF NOT EXISTS malla_curricular (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    id_global TEXT NOT NULL UNIQUE,
    plan_id INTEGER,
    ee_id INTEGER NOT NULL,
    semestre_id INTEGER,
    creditos_asignados INTEGER DEFAULT 0,
    estado TEXT DEFAULT 'activo',
    version INTEGER NOT NULL DEFAULT 1,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (plan_id) REFERENCES planes_estudio(id) ON DELETE RESTRICT,
    FOREIGN KEY (ee_id) REFERENCES experiencias_educativas(id) ON DELETE RESTRICT,
    FOREIGN KEY (semestre_id) REFERENCES semestres(id) ON DELETE RESTRICT,
    UNIQUE(ee_id, plan_id)
  )`);
  db.exec(
    `CREATE INDEX IF NOT EXISTS idx_malla_id_global ON malla_curricular(id_global)`,
  );

  // 8. PROGRAMAS INSTITUCIONALES (sincronizable + soft delete)
  db.exec(`CREATE TABLE IF NOT EXISTS programas_institucionales (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    id_global TEXT NOT NULL UNIQUE,
    nombre TEXT NOT NULL,
    descripcion TEXT,
    responsable TEXT,
    estado TEXT DEFAULT 'vigente',
    version INTEGER NOT NULL DEFAULT 1,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    deleted_at DATETIME
  )`);
  db.exec(
    `CREATE INDEX IF NOT EXISTS idx_programas_id_global ON programas_institucionales(id_global)`,
  );

  // 9. TIPOS CONSTANCIA (sincronizable + soft delete)
  db.exec(`CREATE TABLE IF NOT EXISTS tipos_constancia (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    id_global TEXT NOT NULL UNIQUE,
    clave TEXT UNIQUE NOT NULL,
    nombre TEXT NOT NULL,
    descripcion TEXT,
    requiere_periodo INTEGER DEFAULT 0,
    requiere_tesis INTEGER DEFAULT 0,
    estado TEXT DEFAULT 'activo',
    version INTEGER NOT NULL DEFAULT 1,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    deleted_at DATETIME
  )`);
  db.exec(
    `CREATE INDEX IF NOT EXISTS idx_tipos_id_global ON tipos_constancia(id_global)`,
  );

  // 10. FORMATOS CONSTANCIA (configuración; el HTML vive en archivos)
  db.exec(`CREATE TABLE IF NOT EXISTS formatos_constancia (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    id_global TEXT NOT NULL UNIQUE,
    tipo_constancia_id INTEGER NOT NULL,
    version_formato INTEGER NOT NULL DEFAULT 1,
    nombre_version TEXT NOT NULL,
    plantilla_archivo TEXT NOT NULL,
    logotipo_recurso_id INTEGER,
    fecha_vigencia_desde DATE DEFAULT (date('now')),
    fecha_vigencia_hasta DATE,
    es_actual INTEGER DEFAULT 1,
    version INTEGER NOT NULL DEFAULT 1,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    deleted_at DATETIME,
    FOREIGN KEY (tipo_constancia_id) REFERENCES tipos_constancia(id) ON DELETE CASCADE,
    UNIQUE(tipo_constancia_id, version_formato)
  )`);
  db.exec(
    `CREATE INDEX IF NOT EXISTS idx_formatos_id_global ON formatos_constancia(id_global)`,
  );

  // 11. CONSTANCIAS (sincronizable + soft delete)
  db.exec(`CREATE TABLE IF NOT EXISTS constancias (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    id_global TEXT NOT NULL UNIQUE,
    folio TEXT NOT NULL,
    space_gid TEXT,
    docente_id INTEGER NOT NULL,
    periodo_id INTEGER,
    ee_id INTEGER,
    programa_id INTEGER,
    tipo_constancia_id INTEGER NOT NULL,
    formato_version INTEGER DEFAULT 1,
    fecha_emision DATE DEFAULT (date('now')),
    ruta_archivo TEXT,
    config_emision TEXT,
    estado TEXT DEFAULT 'emitida',
    version INTEGER NOT NULL DEFAULT 1,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    deleted_at DATETIME,
    FOREIGN KEY (docente_id) REFERENCES docentes(id) ON DELETE RESTRICT,
    FOREIGN KEY (periodo_id) REFERENCES periodos(id) ON DELETE RESTRICT,
    FOREIGN KEY (ee_id) REFERENCES experiencias_educativas(id) ON DELETE RESTRICT,
    FOREIGN KEY (programa_id) REFERENCES programas_institucionales(id) ON DELETE RESTRICT,
    FOREIGN KEY (tipo_constancia_id) REFERENCES tipos_constancia(id) ON DELETE RESTRICT,
    UNIQUE(folio, space_gid)
  )`);
  db.exec(
    `CREATE INDEX IF NOT EXISTS idx_constancias_id_global ON constancias(id_global)`,
  );
  db.exec(
    `CREATE INDEX IF NOT EXISTS idx_constancias_folio ON constancias(folio)`,
  );

  // 12. FIRMANTES (catálogo reutilizable, texto plano, sincronizable)
  db.exec(`CREATE TABLE IF NOT EXISTS firmantes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    id_global TEXT NOT NULL UNIQUE,
    texto TEXT UNIQUE NOT NULL,
    version INTEGER NOT NULL DEFAULT 1,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    deleted_at DATETIME
  )`);
  db.exec(
    `CREATE INDEX IF NOT EXISTS idx_firmantes_id_global ON firmantes(id_global)`,
  );

  // 13. RECURSOS COMPARTIBLES (identidad por id_global/hash; ruta_local solo ubicación)
  db.exec(`CREATE TABLE IF NOT EXISTS recursos_compartibles (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    id_global TEXT NOT NULL UNIQUE,
    nombre TEXT NOT NULL,
    categoria TEXT NOT NULL DEFAULT 'logotipo',
    mime_type TEXT NOT NULL,
    size_bytes INTEGER NOT NULL,
    hash_sha256 TEXT NOT NULL,
    ruta_local TEXT NOT NULL,
    version INTEGER NOT NULL DEFAULT 1,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    deleted_at DATETIME
  )`);
  db.exec(
    `CREATE INDEX IF NOT EXISTS idx_recursos_id_global ON recursos_compartibles(id_global)`,
  );
  db.exec(
    `CREATE INDEX IF NOT EXISTS idx_recursos_hash ON recursos_compartibles(hash_sha256)`,
  );

  // 14. FORMATO FIRMAS (relación formato ↔ firmantes, sincronizable)
  db.exec(`CREATE TABLE IF NOT EXISTS formato_firmas (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    id_global TEXT NOT NULL UNIQUE,
    formato_id INTEGER NOT NULL REFERENCES formatos_constancia(id) ON DELETE CASCADE,
    firmante_id INTEGER NOT NULL REFERENCES firmantes(id) ON DELETE RESTRICT,
    orden INTEGER NOT NULL,
    version INTEGER NOT NULL DEFAULT 1,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(formato_id, orden)
  )`);
  db.exec(
    `CREATE INDEX IF NOT EXISTS idx_formato_firmas_id_global ON formato_firmas(id_global)`,
  );

  // 15. TEXTOS PLANTILLA (defaults globales, sincronizable)
  db.exec(`CREATE TABLE IF NOT EXISTS textos_plantilla (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    id_global TEXT NOT NULL UNIQUE,
    clave TEXT UNIQUE NOT NULL,
    texto TEXT NOT NULL,
    version INTEGER NOT NULL DEFAULT 1,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )`);
  db.exec(
    `CREATE INDEX IF NOT EXISTS idx_textos_id_global ON textos_plantilla(id_global)`,
  );

  // 16. CONSTANCIA FIRMAS (histórico, snapshot, sincronizable)
  db.exec(`CREATE TABLE IF NOT EXISTS constancia_firmas (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    id_global TEXT NOT NULL UNIQUE,
    constancia_id INTEGER NOT NULL REFERENCES constancias(id) ON DELETE CASCADE,
    orden INTEGER NOT NULL,
    firmante_id INTEGER REFERENCES firmantes(id) ON DELETE SET NULL,
    texto_firma TEXT NOT NULL,
    version INTEGER NOT NULL DEFAULT 1,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )`);
  db.exec(
    `CREATE INDEX IF NOT EXISTS idx_constancia_firmas_id_global ON constancia_firmas(id_global)`,
  );

  // 17. HISTORIAL (local, NO sincronizable)
  db.exec(`CREATE TABLE IF NOT EXISTS historial_auditoria (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    usuario_id INTEGER,
    accion TEXT NOT NULL,
    tabla_afectada TEXT,
    registro_id INTEGER,
    detalles TEXT,
    fecha_sistema DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (usuario_id) REFERENCES usuarios(id) ON DELETE RESTRICT
  )`);

  // 18. ALUMNOS (sincronizable + soft delete)
  db.exec(`CREATE TABLE IF NOT EXISTS alumnos (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    id_global TEXT NOT NULL UNIQUE,
    matricula TEXT UNIQUE NOT NULL,
    apellido_paterno TEXT NOT NULL,
    apellido_materno TEXT,
    nombres TEXT NOT NULL,
    telefono_contacto TEXT,
    correo_contacto TEXT,
    programa_academico TEXT,
    periodo_ingreso TEXT,
    generacion_id INTEGER,
    tratamiento TEXT DEFAULT 'Est.',
    articulo TEXT DEFAULT 'El',
    estado TEXT DEFAULT 'activo',
    version INTEGER NOT NULL DEFAULT 1,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    deleted_at DATETIME,
    FOREIGN KEY (generacion_id) REFERENCES generaciones(id) ON DELETE RESTRICT
  )`);
  db.exec(
    `CREATE INDEX IF NOT EXISTS idx_alumnos_id_global ON alumnos(id_global)`,
  );

  // 19. GENERACIONES (sincronizable + soft delete)
  db.exec(`CREATE TABLE IF NOT EXISTS generaciones (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    id_global TEXT NOT NULL UNIQUE,
    plan_id INTEGER,
    periodo_ingreso_id INTEGER,
    clave TEXT UNIQUE NOT NULL,
    nombre TEXT NOT NULL,
    estado TEXT DEFAULT 'activa',
    version INTEGER NOT NULL DEFAULT 1,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    deleted_at DATETIME,
    FOREIGN KEY (plan_id) REFERENCES planes_estudio(id) ON DELETE RESTRICT,
    FOREIGN KEY (periodo_ingreso_id) REFERENCES periodos(id) ON DELETE RESTRICT
  )`);
  db.exec(
    `CREATE INDEX IF NOT EXISTS idx_generaciones_id_global ON generaciones(id_global)`,
  );

  // 20. TUTOR_ALUMNO (relación sincronizable)
  db.exec(`CREATE TABLE IF NOT EXISTS tutor_alumno (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    id_global TEXT NOT NULL UNIQUE,
    docente_id INTEGER NOT NULL,
    alumno_id INTEGER NOT NULL,
    periodo_id INTEGER,
    fecha_asignacion DATE NOT NULL,
    fecha_baja DATE,
    estado TEXT DEFAULT 'activo' CHECK(estado IN ('activo','inactivo')),
    version INTEGER NOT NULL DEFAULT 1,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (docente_id) REFERENCES docentes(id) ON DELETE RESTRICT,
    FOREIGN KEY (alumno_id) REFERENCES alumnos(id) ON DELETE RESTRICT,
    FOREIGN KEY (periodo_id) REFERENCES periodos(id) ON DELETE SET NULL
  )`);
  db.exec(
    `CREATE INDEX IF NOT EXISTS idx_tutor_id_global ON tutor_alumno(id_global)`,
  );
  db.exec(
    `CREATE UNIQUE INDEX IF NOT EXISTS idx_tutor_unique ON tutor_alumno(docente_id, alumno_id) WHERE estado='activo'`,
  );

  // 21. DOCENTE_EE_ASIGNACION (relación sincronizable)
  db.exec(`CREATE TABLE IF NOT EXISTS docente_ee_asignacion (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    id_global TEXT NOT NULL UNIQUE,
    docente_id INTEGER NOT NULL,
    ee_id INTEGER NOT NULL,
    periodo_id INTEGER NOT NULL,
    carga_horaria INTEGER DEFAULT 0,
    fecha_asignacion DATE DEFAULT (date('now')),
    fecha_desasignacion DATE,
    estado TEXT DEFAULT 'activo' CHECK(estado IN ('activo','inactivo')),
    version INTEGER NOT NULL DEFAULT 1,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (docente_id) REFERENCES docentes(id) ON DELETE RESTRICT,
    FOREIGN KEY (ee_id) REFERENCES experiencias_educativas(id) ON DELETE RESTRICT,
    FOREIGN KEY (periodo_id) REFERENCES periodos(id) ON DELETE RESTRICT,
    UNIQUE(docente_id, ee_id, periodo_id)
  )`);
  db.exec(
    `CREATE INDEX IF NOT EXISTS idx_docente_ee_id_global ON docente_ee_asignacion(id_global)`,
  );

  // 22. INSCRIPCIONES (relación sincronizable)
  db.exec(`CREATE TABLE IF NOT EXISTS inscripciones (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    id_global TEXT NOT NULL UNIQUE,
    alumno_id INTEGER NOT NULL,
    ee_id INTEGER NOT NULL,
    periodo_id INTEGER NOT NULL,
    fecha_asignacion DATE DEFAULT (date('now')),
    fecha_baja DATE,
    activo INTEGER DEFAULT 1,
    asignado_por INTEGER,
    version INTEGER NOT NULL DEFAULT 1,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (alumno_id) REFERENCES alumnos(id) ON DELETE RESTRICT,
    FOREIGN KEY (ee_id) REFERENCES experiencias_educativas(id) ON DELETE RESTRICT,
    FOREIGN KEY (periodo_id) REFERENCES periodos(id) ON DELETE RESTRICT,
    FOREIGN KEY (asignado_por) REFERENCES usuarios(id) ON DELETE SET NULL,
    UNIQUE(alumno_id, ee_id, periodo_id)
  )`);
  db.exec(
    `CREATE INDEX IF NOT EXISTS idx_inscripciones_id_global ON inscripciones(id_global)`,
  );

  // 23. ESTADISTICAS (sincronizable, sin triggers de negocio)
  db.exec(`CREATE TABLE IF NOT EXISTS estadisticas_ee_periodo (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    id_global TEXT NOT NULL UNIQUE,
    ee_id INTEGER NOT NULL,
    periodo_id INTEGER NOT NULL,
    total_alumnos INTEGER DEFAULT 0,
    version INTEGER NOT NULL DEFAULT 1,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (ee_id) REFERENCES experiencias_educativas(id) ON DELETE CASCADE,
    FOREIGN KEY (periodo_id) REFERENCES periodos(id) ON DELETE CASCADE,
    UNIQUE(ee_id, periodo_id)
  )`);
  db.exec(
    `CREATE INDEX IF NOT EXISTS idx_estadisticas_id_global ON estadisticas_ee_periodo(id_global)`,
  );

  // 24. PLAN PERIODO (relación sincronizable)
  db.exec(`CREATE TABLE IF NOT EXISTS plan_periodo (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    id_global TEXT NOT NULL UNIQUE,
    plan_id INTEGER NOT NULL,
    periodo_id INTEGER NOT NULL,
    estado TEXT DEFAULT 'activo',
    version INTEGER NOT NULL DEFAULT 1,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (plan_id) REFERENCES planes_estudio(id) ON DELETE RESTRICT,
    FOREIGN KEY (periodo_id) REFERENCES periodos(id) ON DELETE RESTRICT,
    UNIQUE(plan_id, periodo_id)
  )`);
  db.exec(
    `CREATE INDEX IF NOT EXISTS idx_plan_periodo_id_global ON plan_periodo(id_global)`,
  );

  // 25. AUDITORIA RELACIONES (local, NO sincronizable)
  db.exec(`CREATE TABLE IF NOT EXISTS auditoria_relaciones (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    usuario_id INTEGER,
    accion TEXT NOT NULL CHECK(accion IN ('crear','actualizar','eliminar')),
    tipo_relacion TEXT NOT NULL,
    entidad_a_id INTEGER,
    entidad_b_id INTEGER,
    periodo_id INTEGER,
    motivo TEXT,
    fecha_sistema DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (usuario_id) REFERENCES usuarios(id) ON DELETE SET NULL
  )`);

  // 26. HORARIOS (local, NO sincronizable por ahora)
  db.exec(`CREATE TABLE IF NOT EXISTS horarios_ee (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    ee_id INTEGER NOT NULL,
    dia TEXT NOT NULL,
    hora_inicio TEXT NOT NULL,
    hora_fin TEXT NOT NULL,
    aula TEXT,
    FOREIGN KEY (ee_id) REFERENCES experiencias_educativas(id) ON DELETE RESTRICT,
    UNIQUE(ee_id, dia, hora_inicio)
  )`);

  // 27. ENTITY PERIOD (relación sincronizable)
  db.exec(`CREATE TABLE IF NOT EXISTS entity_period (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    id_global TEXT NOT NULL UNIQUE,
    entity_type TEXT NOT NULL CHECK(entity_type IN ('docente', 'alumno', 'ee')),
    entity_id INTEGER NOT NULL,
    period_id INTEGER NOT NULL,
    fecha_vinculacion DATETIME DEFAULT CURRENT_TIMESTAMP,
    version INTEGER NOT NULL DEFAULT 1,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (period_id) REFERENCES periodos(id) ON DELETE CASCADE,
    UNIQUE(entity_type, entity_id, period_id)
  )`);
  db.exec(
    `CREATE INDEX IF NOT EXISTS idx_entity_period_id_global ON entity_period(id_global)`,
  );

  // 28. CONTADORES FOLIO (folio continuo por espacio)
  db.exec(`CREATE TABLE IF NOT EXISTS contadores_folio (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    id_global TEXT NOT NULL UNIQUE,
    space_gid TEXT,
    ano INTEGER NOT NULL,
    siguiente INTEGER NOT NULL DEFAULT 1,
    version INTEGER NOT NULL DEFAULT 1,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(space_gid, ano)
  )`);
  db.exec(
    `CREATE INDEX IF NOT EXISTS idx_contadores_id_global ON contadores_folio(id_global)`,
  );

  //  TESIS (actas de examen de grado)
  db.exec(`CREATE TABLE IF NOT EXISTS tesis (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    id_global TEXT NOT NULL UNIQUE,
    folio INTEGER NOT NULL UNIQUE,
    fecha DATE,
    hora TEXT,
    alumno_id INTEGER NOT NULL,
    alumno_nombre TEXT NOT NULL,
    alumno_matricula TEXT,
    modalidad TEXT NOT NULL DEFAULT 'tesis',
    titulo TEXT,
    resultado TEXT,
    generacion TEXT,
    fecha_asignacion DATE,
    fecha_asignacion_jurado DATE,
    periodo_inicio_id INTEGER,
    estado TEXT NOT NULL DEFAULT 'en_curso',
    version INTEGER NOT NULL DEFAULT 1,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    deleted_at DATETIME,
    FOREIGN KEY (alumno_id) REFERENCES alumnos(id),
    FOREIGN KEY (periodo_inicio_id) REFERENCES periodos(id)
  )`);
  db.exec(`CREATE INDEX IF NOT EXISTS idx_tesis_id_global ON tesis(id_global)`);
  db.exec(`CREATE INDEX IF NOT EXISTS idx_tesis_alumno ON tesis(alumno_id)`);
  db.exec(`CREATE INDEX IF NOT EXISTS idx_tesis_periodo_inicio ON tesis(periodo_inicio_id)`);

  //  PARTICIPANTES DE TESIS (por rol)
  db.exec(`CREATE TABLE IF NOT EXISTS tesis_participante (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    id_global TEXT NOT NULL UNIQUE,
    tesis_id INTEGER NOT NULL,
    docente_id INTEGER,
    nombre TEXT NOT NULL,
    rol TEXT NOT NULL,
    version INTEGER NOT NULL DEFAULT 1,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    deleted_at DATETIME,
    FOREIGN KEY (tesis_id) REFERENCES tesis(id),
    FOREIGN KEY (docente_id) REFERENCES docentes(id)
  )`);
  db.exec(
    `CREATE INDEX IF NOT EXISTS idx_tesis_participante_id_global ON tesis_participante(id_global)`,
  );
  db.exec(
    `CREATE INDEX IF NOT EXISTS idx_tesis_participante_tesis ON tesis_participante(tesis_id)`,
  );
  db.exec(
    `CREATE INDEX IF NOT EXISTS idx_tesis_participante_docente ON tesis_participante(docente_id)`,
  );
  db.exec(`CREATE UNIQUE INDEX IF NOT EXISTS idx_tesis_participante_activos
    ON tesis_participante(tesis_id, rol, nombre)
    WHERE deleted_at IS NULL`);

  //30. EVENTOS ACADÉMICOS (sincronizable + soft delete)
  db.exec(`CREATE TABLE IF NOT EXISTS eventos_academicos (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    id_global TEXT NOT NULL UNIQUE,
    nombre TEXT NOT NULL,
    fecha_inicio DATE NOT NULL,
    fecha_fin DATE NOT NULL,
    estado TEXT NOT NULL DEFAULT 'activo'
      CHECK(estado IN ('activo','inactivo')),
    version INTEGER NOT NULL DEFAULT 1,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    deleted_at DATETIME,
    CHECK(fecha_fin >= fecha_inicio)
  )`);

  db.exec(
    `CREATE INDEX IF NOT EXISTS idx_eventos_academicos_id_global
     ON eventos_academicos(id_global)`
  );

  db.exec(
    `CREATE INDEX IF NOT EXISTS idx_eventos_academicos_nombre
     ON eventos_academicos(nombre)`
  );
  // 30. CATÁLOGO DE TIPOS DE PARTICIPACIÓN EN EVENTOS
  db.exec(`
  CREATE TABLE IF NOT EXISTS tipos_participacion_evento (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    id_global TEXT NOT NULL UNIQUE,
    nombre TEXT NOT NULL UNIQUE,
    estado TEXT NOT NULL DEFAULT 'activo'
      CHECK(estado IN ('activo', 'inactivo')),
    version INTEGER NOT NULL DEFAULT 1,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    deleted_at DATETIME
  );

  CREATE INDEX IF NOT EXISTS idx_tipos_participacion_evento_id_global
    ON tipos_participacion_evento(id_global);

  CREATE INDEX IF NOT EXISTS idx_tipos_participacion_evento_nombre
    ON tipos_participacion_evento(nombre);
`);
  // 31. EVENTO DOCENTE (relación entre evento y docente)
  db.exec(`CREATE TABLE IF NOT EXISTS evento_docente (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    id_global TEXT NOT NULL UNIQUE,
    evento_id INTEGER NOT NULL,
    docente_id INTEGER NOT NULL,
    tipo_participacion_id INTEGER NOT NULL,
    horas REAL NOT NULL DEFAULT 0 CHECK(horas >= 0),
    estado TEXT NOT NULL DEFAULT 'activo'
      CHECK(estado IN ('activo','inactivo')),
    version INTEGER NOT NULL DEFAULT 1,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (evento_id)
      REFERENCES eventos_academicos(id) ON DELETE RESTRICT,
    FOREIGN KEY (docente_id)
      REFERENCES docentes(id) ON DELETE RESTRICT,
    FOREIGN KEY (tipo_participacion_id)
      REFERENCES tipos_participacion_evento(id) ON DELETE RESTRICT
  )`);

  db.exec(
    `CREATE INDEX IF NOT EXISTS idx_evento_docente_id_global
     ON evento_docente(id_global)`
  );

  db.exec(
    `CREATE INDEX IF NOT EXISTS idx_evento_docente_evento
     ON evento_docente(evento_id)`
  );

  db.exec(
    `CREATE INDEX IF NOT EXISTS idx_evento_docente_docente
     ON evento_docente(docente_id)`
  );

  db.exec(
    `CREATE UNIQUE INDEX IF NOT EXISTS idx_evento_docente_unico_activo
     ON evento_docente(evento_id, docente_id)
     WHERE estado = 'activo'`
  );

  // ============================================================
  // CAPA DE SINCRONIZACIÓN
  // ============================================================

  // S1. INSTALLATION (identidad permanente + versionado)
  db.exec(`CREATE TABLE IF NOT EXISTS installation (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    installation_id TEXT NOT NULL UNIQUE,
    nombre TEXT,
    app_version TEXT,
    schema_version INTEGER NOT NULL DEFAULT 1,
    sync_protocol_version INTEGER NOT NULL DEFAULT 1,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    metadata TEXT
  )`);

  // S2. CHANGE LOG (registro general de cambios)
  db.exec(`CREATE TABLE IF NOT EXISTS change_log (
    change_id INTEGER PRIMARY KEY AUTOINCREMENT,
    change_uuid TEXT NOT NULL UNIQUE,
    installation_id TEXT NOT NULL,
    actor_name TEXT,
    space_gid TEXT,
    timestamp DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    entity_type TEXT NOT NULL,
    entity_id_global TEXT NOT NULL,
    operation TEXT NOT NULL CHECK(operation IN ('CREATE','UPDATE','DELETE')),
    data TEXT,
    version INTEGER,
    origen TEXT NOT NULL DEFAULT 'local' CHECK(origen IN ('local','recibido')),
    status TEXT DEFAULT 'pendiente'
      CHECK(status IN ('pendiente','sincronizado','rechazado','conflicto','incompatible')),
    recibido_en DATETIME,
    synced_at DATETIME
  )`);
  db.exec(
    `CREATE INDEX IF NOT EXISTS idx_change_pending ON change_log(status, timestamp)`,
  );
  db.exec(
    `CREATE INDEX IF NOT EXISTS idx_change_entity ON change_log(entity_type, entity_id_global)`,
  );

  // S3. SYNC CONTROL (anti-bucles, espacio activo, actor activo)
  db.exec(`CREATE TABLE IF NOT EXISTS sync_control (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    suprimir_captura INTEGER NOT NULL DEFAULT 0 CHECK(suprimir_captura IN (0,1)),
    space_gid_activo TEXT,
    actor_name_activo TEXT
  )`);
  db.exec(
    `INSERT OR IGNORE INTO sync_control (id, suprimir_captura) VALUES (1, 0)`,
  );

  // S4. SYNC INBOX (paquetes recibidos no aplicables aún; conservar sin destruir)
  db.exec(`CREATE TABLE IF NOT EXISTS sync_inbox (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    space_gid TEXT,
    origen_installation_id TEXT NOT NULL,
    origen_app_version TEXT,
    origen_schema_version INTEGER,
    protocol_version INTEGER NOT NULL,
    ruta_paquete TEXT NOT NULL,
    estado TEXT NOT NULL DEFAULT 'incompatible'
      CHECK(estado IN ('pendiente','incompatible','aplicado','descartado')),
    recibido_en DATETIME DEFAULT CURRENT_TIMESTAMP,
    procesado_en DATETIME
  )`);

  // S5. COLLAB SPACES (espacios de colaboración + snapshot inicial)
  db.exec(`CREATE TABLE IF NOT EXISTS collab_spaces (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    space_gid TEXT NOT NULL UNIQUE,
    nombre TEXT NOT NULL,
    creado_por_installation TEXT NOT NULL,
    invitacion_codigo TEXT,
    invitacion_expira DATETIME,
    config TEXT,
    snapshot_ruta TEXT,
    snapshot_generado_en DATETIME,
    estado TEXT DEFAULT 'activo',
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )`);

  // S6. SPACE MEMBERS (miembros de espacios)
  db.exec(`CREATE TABLE IF NOT EXISTS space_members (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    space_gid TEXT NOT NULL,
    installation_id TEXT NOT NULL,
    rol TEXT DEFAULT 'miembro' CHECK(rol IN ('propietario','miembro')),
    estado TEXT DEFAULT 'activo' CHECK(estado IN ('activo','salido','expulsado')),
    unido_en DATETIME DEFAULT CURRENT_TIMESTAMP,
    salido_en DATETIME,
    UNIQUE(space_gid, installation_id)
  )`);

  // S7. SYNC PEERS (instalaciones conocidas)
  db.exec(`CREATE TABLE IF NOT EXISTS sync_peers (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    peer_installation_id TEXT NOT NULL UNIQUE,
    peer_name TEXT,
    endpoint TEXT,
    trusted INTEGER DEFAULT 0 CHECK(trusted IN (0,1)),
    shared_spaces TEXT,
    last_seen DATETIME,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
  )`);

  // S8. SYNC STATE (estado de sincronización)
  db.exec(`CREATE TABLE IF NOT EXISTS sync_state (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    space_gid TEXT NOT NULL,
    peer_installation_id TEXT NOT NULL,
    direccion TEXT NOT NULL CHECK(direccion IN ('enviado','recibido')),
    last_change_id INTEGER,
    last_change_uuid TEXT,
    last_sync_at DATETIME,
    UNIQUE(space_gid, peer_installation_id, direccion)
  )`);

  console.log("[DB] Esquema verificado");
}

// ============================================================
// GENERADOR AUTOMÁTICO DE TRIGGERS DE CAPTURA
// - DROP + CREATE en cada arranque (esquema siempre vigente)
// - suprimir_captura evita bucles de sincronización
// ============================================================

function instalarTriggersCaptura(db) {
  console.log("[DB] Instalando triggers de captura...");

  const TABLAS_SINCRONIZABLES = [
    {
      nombre: "docentes",
      softDelete: true,
      columnas: [
        "codigo",
        "nombres",
        "apellido_paterno",
        "apellido_materno",
        "tratamiento",
        "articulo",
        "nivel_academico",
        "correo_contacto",
        "estado",
      ],
    },
    {
      nombre: "alumnos",
      softDelete: true,
      columnas: [
        "matricula",
        "apellido_paterno",
        "apellido_materno",
        "nombres",
        "telefono_contacto",
        "correo_contacto",
        "programa_academico",
        "periodo_ingreso",
        "generacion_id",
        "tratamiento",
        "articulo",
        "estado",
      ],
    },
    {
      nombre: "generaciones",
      softDelete: true,
      columnas: ["plan_id", "periodo_ingreso_id", "clave", "nombre", "estado"],
    },
    {
      nombre: "planes_estudio",
      softDelete: true,
      columnas: ["clave", "nombre", "nivel", "estado"],
    },
    {
      nombre: "semestres",
      softDelete: true,
      columnas: ["clave", "nombre", "orden", "estado"],
    },
    {
      nombre: "malla_curricular",
      softDelete: false,
      columnas: [
        "plan_id",
        "ee_id",
        "semestre_id",
        "creditos_asignados",
        "estado",
      ],
    },
    {
      nombre: "inscripciones",
      softDelete: false,
      columnas: [
        "alumno_id",
        "ee_id",
        "periodo_id",
        "fecha_asignacion",
        "fecha_baja",
        "activo",
        "asignado_por",
      ],
    },
    {
      nombre: "entity_period",
      softDelete: false,
      columnas: ["entity_type", "entity_id", "period_id", "fecha_vinculacion"],
    },
    {
      nombre: "plan_periodo",
      softDelete: false,
      columnas: ["plan_id", "periodo_id", "estado"],
    },
    {
      nombre: "periodos",
      softDelete: true,
      columnas: ["clave", "descripcion", "fecha_inicio", "fecha_fin", "estado"],
    },
    {
      nombre: "experiencias_educativas",
      softDelete: true,
      columnas: [
        "clave_ee",
        "nombre",
        "tipo",
        "creditos",
        "horas_teoria",
        "horas_practica",
        "nrc",
        "estado",
      ],
    },
    {
      nombre: "programas_institucionales",
      softDelete: true,
      columnas: ["nombre", "descripcion", "responsable", "estado"],
    },
    {
      nombre: "tipos_constancia",
      softDelete: true,
      columnas: [
        "clave",
        "nombre",
        "descripcion",
        "requiere_tesis",
        "requiere_periodo",
        "estado",
      ],
    },
    { nombre: "firmantes", softDelete: true, columnas: ["texto"] },
    {
      nombre: "recursos_compartibles",
      softDelete: true,
      columnas: [
        "nombre",
        "categoria",
        "mime_type",
        "size_bytes",
        "hash_sha256",
        "ruta_local",
      ],
    },
    {
      nombre: "formatos_constancia",
      softDelete: true,
      columnas: [
        "tipo_constancia_id",
        "version_formato",
        "nombre_version",
        "plantilla_archivo",
        "logotipo_recurso_id",
        "es_actual",
      ],
    },
    {
      nombre: "constancias",
      softDelete: true,
      columnas: [
        "folio",
        "space_gid",
        "docente_id",
        "periodo_id",
        "ee_id",
        "programa_id",
        "tipo_constancia_id",
        "fecha_emision",
        "estado",
      ],
    },
    {
      nombre: "constancia_firmas",
      softDelete: false,
      columnas: ["constancia_id", "orden", "firmante_id", "texto_firma"],
    },
    {
      nombre: "docente_ee_asignacion",
      softDelete: false,
      columnas: [
        "docente_id",
        "ee_id",
        "periodo_id",
        "carga_horaria",
        "estado",
      ],
    },
    {
      nombre: "tutor_alumno",
      softDelete: false,
      columnas: ["docente_id", "alumno_id", "periodo_id", "estado"],
    },
    {
      nombre: "estadisticas_ee_periodo",
      softDelete: false,
      columnas: ["ee_id", "periodo_id", "total_alumnos"],
    },
    {
      nombre: "contadores_folio",
      softDelete: false,
      columnas: ["space_gid", "ano", "siguiente"],
    },
    {
      nombre: "tesis",
      softDelete: true,
      columnas: [
        "folio",
        "fecha",
        "hora",
        "alumno_id",
        "alumno_nombre",
        "alumno_matricula",
        "modalidad",
        "titulo",
        "resultado",
        "generacion",
        "fecha_asignacion",
        "estado",
      ],
    },
    {
      nombre: "tesis_participante",
      softDelete: true,
      columnas: ["tesis_id", "docente_id", "nombre", "rol"],
    },
  ];

  const installationId = obtenerOCrearInstallation(db);
  const SUP = `(SELECT suprimir_captura FROM sync_control WHERE id = 1)`;
  const SPACE = `(SELECT space_gid_activo FROM sync_control WHERE id = 1)`;
  const ACTOR = `(SELECT actor_name_activo FROM sync_control WHERE id = 1)`;

  TABLAS_SINCRONIZABLES.forEach(({ nombre, columnas, softDelete }) => {
    const jsonCols = columnas.map((c) => `'${c}', NEW.${c}`).join(", ");

    db.exec(`DROP TRIGGER IF EXISTS trg_${nombre}_insert_log`);
    db.exec(`
      CREATE TRIGGER trg_${nombre}_insert_log
      AFTER INSERT ON ${nombre}
      FOR EACH ROW
      WHEN ${SUP} = 0
      BEGIN
        INSERT INTO change_log (change_uuid, installation_id, actor_name, space_gid,
                                entity_type, entity_id_global, operation, data, version, origen)
        VALUES (lower(hex(randomblob(16))), '${installationId}', ${ACTOR}, ${SPACE},
                '${nombre}', NEW.id_global, 'CREATE', json_object(${jsonCols}), 1, 'local');
      END;
    `);

    db.exec(`DROP TRIGGER IF EXISTS trg_${nombre}_update_log`);
    db.exec(`
      CREATE TRIGGER trg_${nombre}_update_log
      AFTER UPDATE ON ${nombre}
      FOR EACH ROW
      WHEN ${SUP} = 0 AND NEW.updated_at != OLD.updated_at
      BEGIN
        INSERT INTO change_log (change_uuid, installation_id, actor_name, space_gid,
                                entity_type, entity_id_global, operation, data, version, origen)
        VALUES (lower(hex(randomblob(16))), '${installationId}', ${ACTOR}, ${SPACE},
                '${nombre}', NEW.id_global, 'UPDATE', json_object(${jsonCols}), NEW.version, 'local');
      END;
    `);

    db.exec(`DROP TRIGGER IF EXISTS trg_${nombre}_delete_log`);
    if (softDelete) {
      db.exec(`
        CREATE TRIGGER trg_${nombre}_delete_log
        AFTER UPDATE OF deleted_at ON ${nombre}
        FOR EACH ROW
        WHEN ${SUP} = 0 AND NEW.deleted_at IS NOT NULL AND OLD.deleted_at IS NULL
        BEGIN
          INSERT INTO change_log (change_uuid, installation_id, actor_name, space_gid,
                                  entity_type, entity_id_global, operation, data, version, origen)
          VALUES (lower(hex(randomblob(16))), '${installationId}', ${ACTOR}, ${SPACE},
                  '${nombre}', NEW.id_global, 'DELETE', null, NEW.version, 'local');
        END;
      `);
    } else {
      db.exec(`
        CREATE TRIGGER trg_${nombre}_delete_log
        AFTER DELETE ON ${nombre}
        FOR EACH ROW
        WHEN ${SUP} = 0
        BEGIN
          INSERT INTO change_log (change_uuid, installation_id, actor_name, space_gid,
                                  entity_type, entity_id_global, operation, data, version, origen)
          VALUES (lower(hex(randomblob(16))), '${installationId}', ${ACTOR}, ${SPACE},
                  '${nombre}', OLD.id_global, 'DELETE', null, OLD.version, 'local');
        END;
      `);
    }
  });

  console.log(
    `[DB] Triggers instalados para ${TABLAS_SINCRONIZABLES.length} tablas ✅`,
  );
}

// ============================================================
// SEEDS
// ============================================================

function seedData(db) {
  const installationId = obtenerOCrearInstallation(db);
  console.log("[DB] Cargando seeds...");

  // 1. DOCENTES
  if (db.prepare("SELECT count(*) as c FROM docentes").get().c === 0) {
    const s = db.prepare(
      "INSERT INTO docentes(id_global,codigo,apellido_paterno,nombres,tratamiento,articulo,estado)VALUES(?,?,?,?,?,?,?)",
    );
    s.run(
      generarIdGlobal(installationId),
      "34562",
      "Perez",
      "Juan",
      "Dr.",
      "El",
      "activo",
    );
    s.run(
      generarIdGlobal(installationId),
      "34512",
      "Lopez",
      "Maria",
      "Dra.",
      "La",
      "activo",
    );
  }

  // 3. PERIODOS
  if (db.prepare("SELECT count(*) as c FROM periodos").get().c === 0) {
    const s = db.prepare(
      "INSERT INTO periodos(id_global,clave,descripcion,fecha_inicio,fecha_fin,estado)VALUES(?,?,?,?,?,?)",
    );
    s.run(
      generarIdGlobal(installationId),
      "FEB-JUL24",
      "Febrero-Julio 2024",
      "2024-02-15",
      "2024-07-31",
      "activo",
    );
    s.run(
      generarIdGlobal(installationId),
      "AGO-ENE24",
      "Agosto-Enero 2024",
      "2024-08-01",
      "2024-01-15",
      "activo",
    );
    s.run(
      generarIdGlobal(installationId),
      "FEB-JUL25",
      "Febrero-Julio 2025",
      "2025-02-15",
      "2025-07-30",
      "activo",
    );
  }

  // 4. PROGRAMAS INSTITUCIONALES
  if (
    db.prepare("SELECT count(*) as c FROM programas_institucionales").get()
      .c === 0
  ) {
    const s = db.prepare(
      "INSERT INTO programas_institucionales(id_global,nombre,descripcion,responsable,estado)VALUES(?,?,?,?,?)",
    );
    s.run(
      generarIdGlobal(installationId),
      "PRODEV",
      "Programa de Desarrollo Profesional Docente",
      "Coordinación de formación",
      "vigente",
    );
    s.run(
      generarIdGlobal(installationId),
      "SNII",
      "Sistema Nacional de Investigadores",
      "Gestión de reconocimientos",
      "vigente",
    );
  }
  // 5. TIPOS DE CONSTANCIA
  if (db.prepare("SELECT count(*) as c FROM tipos_constancia").get().c === 0) {
    const s = db.prepare(`
      INSERT INTO tipos_constancia (
        id_global, clave, nombre, descripcion,
        requiere_periodo, requiere_tesis, estado
      ) VALUES (?, ?, ?, ?, ?, ?, ?)
    `);

    // EE
    s.run(generarIdGlobal(installationId), "EE",
      "Constancia de impartición de Experiencia Educativa",
      "Acredita impartición de materia", 1, 0, "activo");

    // DTE
    s.run(generarIdGlobal(installationId), "DTE",
      "Constancia de dirección/codirección de tesis/trabajo recepcional",
      "Acredita dirección de trabajos", 1, 1, "activo");

    // PSINO
    s.run(generarIdGlobal(installationId), "PSINO",
      "Constancia participación Sinodal/jurado de examen profesional",
      "Acredita jurados de examen", 0, 1, "activo");

    // SNP
    s.run(generarIdGlobal(installationId), "SNP",
      "Constancia de evaluación SNP",
      "Evaluación Sistema Nacional de Posgrados", 0, 0, "activo");

    // EVENA
    s.run(generarIdGlobal(installationId), "EVENA",
      "Constancia de eventos académicos",
      "Congresos, seminarios, talleres", 0, 0, "activo");

    // TUTO
    s.run(generarIdGlobal(installationId), "TUTO",
      "Constancia de tutorías académica",
      "Función como tutor de alumnos", 0, 0, "activo");

    // CAP
    s.run(generarIdGlobal(installationId), "CAP",
      "Constancia de comité de admisión al posgrado",
      "Procesos de selección", 0, 0, "activo");

    // DDTE
    s.run(generarIdGlobal(installationId), "DDTE",
      "Constancia de designación de directora o codirectora de tesis",
      "Asignación administrativa", 0, 1, "activo");

    // DTUTO
    s.run(generarIdGlobal(installationId), "DTUTO",
      "Constancia de designación de tutor académico",
      "Asignación formal", 0, 0, "activo");

    // DJURA
    s.run(generarIdGlobal(installationId), "DJURA",
      "Constancia de designación de jurado de examen de grado",
      "Nombramiento para jurados", 0, 1, "activo");

    // PE
    s.run(generarIdGlobal(installationId), "PE",
      "Constancia de elaboración, participación y/o actualización de planes de estudios",
      "Diseño curricular", 0, 0, "activo");

    // NAB
    s.run(generarIdGlobal(installationId), "NAB",
      "Constancia que acredita ser miembro del Núcleo Académico Básico (NAB)",
      "Membresía posgrado", 0, 0, "activo");

    // CA
    s.run(generarIdGlobal(installationId), "CA",
      "Constancia que acredita ser miembro del Comité Académico (CA)",
      "Membresía comité", 0, 0, "activo");
  }

  // 6. EXPERIENCIAS EDUCATIVAS
  if (
    db.prepare("SELECT count(*) as c FROM experiencias_educativas").get().c ===
    0
  ) {
    const s = db.prepare(
      "INSERT INTO experiencias_educativas(id_global,clave_ee,nombre,tipo,creditos,estado)VALUES(?,?,?,?,?,?)",
    );
    s.run(
      generarIdGlobal(installationId),
      "34563",
      "Programación I",
      "Obligatoria",
      8,
      "activa",
    );
    s.run(
      generarIdGlobal(installationId),
      "09384",
      "Base de Datos",
      "Obligatoria",
      8,
      "activa",
    );
    s.run(
      generarIdGlobal(installationId),
      "12345",
      "Estadística Avanzada",
      "Especialidad",
      10,
      "activa",
    );
  }
  // 6. TIPOS DE PARTICIPACIÓN EN EVENTOS ACADÉMICOS
  if (
    db.prepare("SELECT COUNT(*) AS c FROM tipos_participacion_evento").get().c === 0
  ) {
    const tipos = [
      "Organizador",
      "Evaluador",
      "Ponente",
      "Conferencista",
      "Tallerista",
      "Moderador",
      "Participante"
    ];

    const insertar = db.prepare(`
    INSERT INTO tipos_participacion_evento (
      id_global,
      nombre
    ) VALUES (?, ?)
  `);

    for (const nombre of tipos) {
      insertar.run(
        generarIdGlobal(installationId),
        nombre
      );
    }
  }

  // 7. ALUMNOS
  if (db.prepare("SELECT count(*) as c FROM alumnos").get().c === 0) {
    const s = db.prepare(
      "INSERT INTO alumnos(id_global,matricula,apellido_paterno,nombres,estado)VALUES(?,?,?,?,?)",
    );
    s.run(
      generarIdGlobal(installationId),
      "s22017635",
      "Garcia",
      "Carlos",
      "activo",
    );
    s.run(
      generarIdGlobal(installationId),
      "s18013840",
      "Ruiz",
      "Laura",
      "activo",
    );
  }

  // 8. FIRMANTES (catálogo de texto plano)
  if (db.prepare("SELECT count(*) as c FROM firmantes").get().c === 0) {
    const s = db.prepare("INSERT INTO firmantes(id_global,texto)VALUES(?,?)");
    s.run(
      generarIdGlobal(installationId),
      "Dr. Juan Pérez — Director de la Facultad",
    );
    s.run(
      generarIdGlobal(installationId),
      "Mtra. María López — Secretaria Académica",
    );
    s.run(
      generarIdGlobal(installationId),
      "Dr. Carlos Ruiz — Coordinador de Posgrado",
    );
    s.run(generarIdGlobal(installationId), "Lic. Ana García — Administradora");
  }

  // 9. TEXTOS PLANTILLA (defaults globales)
  if (db.prepare("SELECT count(*) as c FROM textos_plantilla").get().c === 0) {
    const s = db.prepare(
      "INSERT INTO textos_plantilla(id_global,clave,texto)VALUES(?,?,?)",
    );
    s.run(generarIdGlobal(installationId), "saludo", "A quien corresponda,");
    s.run(
      generarIdGlobal(installationId),
      "mencion_final",
      "Para los fines que al interesado convenga se extiende la presente",
    );
    s.run(
      generarIdGlobal(installationId),
      "dependencia",
      "Facultad de Estadística e Informática",
    );
    s.run(
      generarIdGlobal(installationId),
      "direccion",
      "Av. Xalapa esq. Manuel Ávila Camacho S/N, Col. Obrero Campesina, C.P. 91020, Xalapa-Enríquez, Veracruz, México",
    );
    s.run(
      generarIdGlobal(installationId),
      "contacto",
      "http://www.uv.mx/msicu · msicu@uv.mx",
    );
  }


  // 10. FORMATOS CONSTANCIA (configuración; el HTML vive en archivos)
  {
    const insertarFormato = db.prepare(`
    INSERT INTO formatos_constancia
      (id_global, tipo_constancia_id, version_formato, nombre_version, plantilla_archivo, es_actual)
    VALUES (?, ?, ?, ?, ?, 1)
  `);

    const registrar = (clave, archivo, nombreVersion) => {
      const tipo = db.prepare(`
      SELECT id FROM tipos_constancia WHERE clave = ?
    `).get(clave);

      if (!tipo) {
        console.warn(`[seed] Tipo "${clave}" no existe, se omite formato`);
        return null;
      }

      const existente = db.prepare(`
      SELECT id FROM formatos_constancia
      WHERE tipo_constancia_id = ? AND es_actual = 1
      ORDER BY version_formato DESC
      LIMIT 1
    `).get(tipo.id);

      if (existente) return existente.id;

      const info = insertarFormato.run(
        generarIdGlobal(installationId),
        tipo.id,
        1,
        nombreVersion,
        archivo
      );

      return info.lastInsertRowid;
    };

    // Registro de formatos por clave vigente
    const formatos = {
      EE: registrar("EE", "constancia-ee.html", "v1.0 Impartición de EE"),
      EVENA: registrar("EVENA", "constancia-eventosAcademicos.html", "v1.0 Eventos Académicos"),
      TUTO: registrar("TUTO", "constancia-tutoriaAcademica.html", "v1.0 Tutoría Académica"),
      DTUTO: registrar("DTUTO", "constancia-designacionTutorado.html", "v1.0 Designación de Tutorado"),
      DTE: registrar("DTE", "constancia-direccionTesis.html", "v1.0 Dirección de Tesis"),
      DDTE: registrar("DDTE", "constancia-designacionDirectoraTesis.html", "v1.0 Designación Directora"),
      PSINO: registrar("PSINO", "constancia-participacionSinodal.html", "v1.0 Participación Sinodal"),
      DJURA: registrar("DJURA", "constancia-designacionJuradoExamenGrado.html", "v1.0 Designación Jurado")
    };

    // Firmas por defecto: los índices corresponden al orden de firmantes
    const firmasPorFormato = {
      EE: [2, 0],
      EVENA: [1, 0],
      TUTO: [2],
      DTUTO: [2],
      DTE: [2, 0],
      DDTE: [2, 0],
      PSINO: [2, 1],
      DJURA: [2]
    };

    const firmantes = db.prepare("SELECT id FROM firmantes ORDER BY id").all();

    const contarFirmas = db.prepare(`
    SELECT COUNT(*) AS total
    FROM formato_firmas
    WHERE formato_id = ?
  `);

    const insertarFirma = db.prepare(`
    INSERT INTO formato_firmas
      (id_global, formato_id, firmante_id, orden)
    VALUES (?, ?, ?, ?)
  `);

    for (const [clave, indices] of Object.entries(firmasPorFormato)) {
      const formatoId = formatos[clave];
      if (!formatoId) continue;

      // No duplicar firmas si el formato ya tiene configuración
      if (contarFirmas.get(formatoId).total > 0) continue;

      indices.forEach((indice, posicion) => {
        const firmante = firmantes[indice];

        if (!firmante) {
          console.warn(`[seed] No existe el firmante en posición ${indice} para ${clave}`);
          return;
        }

        insertarFirma.run(
          generarIdGlobal(installationId),
          formatoId,
          firmante.id,
          posicion + 1
        );
      });
    }
  }


  console.log("[DB] Seeds cargados ");
}

module.exports = { getDB, generarIdGlobal };
