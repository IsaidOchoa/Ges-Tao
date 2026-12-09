
export class HistorialModule {
  constructor() {
    this.historialData = [];
  }

  // =========================================
  // INICIALIZACIÓN
  // =========================================

  async init() {
    console.log('[HistorialModule] Iniciando...');

    await this.cargarHistorial();
    this.configurarBuscador();
  }

  // =========================================
  // CARGAR HISTORIAL
  // =========================================

  async cargarHistorial() {
    const tbody = document.getElementById('tabla-historial-body');

    if (!tbody) return;

    tbody.innerHTML = `
      <tr>
        <td colspan="5" style="text-align:center;">
          Cargando bitácora...
        </td>
      </tr>
    `;

    try {
      const resp = await window.electronAPI.obtenerHistorial();

      if (!resp.success) {
        throw new Error(resp.error || 'No se pudo cargar la bitácora.');
      }

      this.historialData = resp.data || resp.rows || [];

      this.renderizarTabla(this.historialData);

    } catch (error) {
      console.error('[HistorialModule]', error);

      tbody.innerHTML = `
        <tr>
          <td colspan="5"
              style="text-align:center;color:var(--danger-color);">
            Error: ${this.escapeHTML(error.message)}
          </td>
        </tr>
      `;
    }
  }

  // =========================================
  // INTERPRETAR DETALLES
  // =========================================

  obtenerDetalles(row) {
    if (!row.detalles) return {};

    if (typeof row.detalles === 'object') {
      return row.detalles;
    }

    try {
      return JSON.parse(row.detalles);
    } catch {
      return { descripcion: row.detalles };
    }
  }

  // =========================================
  // CLASIFICAR ACCIONES
  // =========================================

  obtenerTipoAccion(row) {
  const accion = String(row.accion || '').toUpperCase();

  // Eliminaciones y desactivaciones.
  if (/ELIMINAR|BORRAR|DELETE|DESACTIVAR/.test(accion)) {
    return {
      clase: 'audit-delete',
      etiqueta: 'Eliminación de Registro'
    };
  }

  // Emisión de constancias.
  if (/EMITIR|GENERAR_CONSTANCIA/.test(accion)) {
    return {
      clase: 'audit-emission',
      etiqueta: 'Emisión de Constancia'
    };
  }

  // Inicio de sesión.
  if (/LOGIN|INICIAR_SESION/.test(accion)) {
    return {
      clase: 'audit-login',
      etiqueta: 'Inicio de Sesión'
    };
  }

  // Nuevos registros.
  if (/CREAR|REGISTRAR|INSERTAR/.test(accion)) {
    return {
      clase: 'audit-create',
      etiqueta: 'Nuevo Registro'
    };
  }

  // Reactivaciones.
  if (/ACTIVAR/.test(accion)) {
    return {
      clase: 'audit-other',
      etiqueta: 'Reactivación de Registro'
    };
  }

  // Ediciones.
  if (/EDITAR|ACTUALIZAR|MODIFICAR|UPDATE|GUARDAR/.test(accion)) {
    return {
      clase: 'audit-edit',
      etiqueta: 'Edición de Datos'
    };
  }

  return {
    clase: 'audit-other',
    etiqueta: accion.replace(/_/g, ' ') || 'Operación'
  };
}

  // =========================================
  // IDENTIFICAR ELEMENTO AFECTADO
  // =========================================

  obtenerNombreElemento(detalles) {
    const nombreDirecto =
      detalles.nombre_completo ||
      detalles.nombre ||
      detalles.titulo ||
      detalles.descripcion ||
      detalles.clave ||
      detalles.codigo;

    if (nombreDirecto) return String(nombreDirecto);

    if (detalles.nombres) {
      return [
        detalles.nombres,
        detalles.apellido_paterno,
        detalles.apellido_materno
      ]
        .filter(Boolean)
        .join(' ');
    }

    return '';
  }

  // =========================================
  // RENDERIZAR DETALLES
  // =========================================

  renderizarDetalles(row) {
    const detalles = this.obtenerDetalles(row);

    const tabla = row.tabla_afectada || 'Sistema';
    const nombre = this.obtenerNombreElemento(detalles);

    const tipo = detalles.tipo
      ? this.quitarPrefijoConstancia(detalles.tipo)
      : '';

    let html = `
      <span class="audit-details">
        ${this.escapeHTML(tabla)}
      </span>
    `;

    if (nombre) {
      html += `
        <span class="audit-meta">
          Elemento:
          <strong>${this.escapeHTML(nombre)}</strong>
        </span>
      `;
    }

    if (tipo) {
      html += `
        <span class="audit-meta">
          Tipo: ${this.escapeHTML(tipo)}
        </span>
      `;
    }

    return html;
  }

  // =========================================
  // FOLIO O REFERENCIA
  // =========================================

  obtenerReferencia(row) {
    const detalles = this.obtenerDetalles(row);

    return (
      detalles.folio ||
      row.folio ||
      (row.registro_id ? `ID ${row.registro_id}` : '-')
    );
  }

  // =========================================
  // FORMATO DE FECHA
  // =========================================

  formatearFecha(valor) {
    if (!valor) return '-';

    const fecha = new Date(valor);

    if (Number.isNaN(fecha.getTime())) return '-';

    return fecha.toLocaleString('es-MX', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });
  }

  quitarPrefijoConstancia(nombre) {
    return String(nombre || '')
      .replace(/^constancia\s+de\s+/i, '')
      .trim();
  }

  // =========================================
  // ESCAPAR HTML
  // =========================================

  escapeHTML(valor) {
    return String(valor ?? '').replace(
      /[&<>"']/g,
      caracter => ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;'
      })[caracter]
    );
  }

  // =========================================
  // RENDERIZAR TABLA
  // =========================================

  renderizarTabla(datos) {
    const tbody = document.getElementById('tabla-historial-body');
    const noResults = document.getElementById('no-results');

    if (!tbody) return;

    tbody.innerHTML = '';

    if (!datos.length) {
      if (noResults) noResults.style.display = 'block';
      return;
    }

    if (noResults) noResults.style.display = 'none';

    datos.forEach(row => {
      const accion = this.obtenerTipoAccion(row);

      const usuario = row.usuario_nombre || 'Sistema';

      const fecha = this.formatearFecha(row.fecha_sistema);

      const detallesHtml = this.renderizarDetalles(row);

      const referencia = this.obtenerReferencia(row);

      const tr = document.createElement('tr');

      tr.innerHTML = `
        <td style="font-size:0.85rem;color:var(--text-muted);">
          ${this.escapeHTML(fecha)}
        </td>

        <td>
          <span class="audit-user">
            ${this.escapeHTML(usuario)}
          </span>

          <span class="badge-audit ${accion.clase}">
            ${this.escapeHTML(accion.etiqueta)}
          </span>
        </td>

        <td>
          ${detallesHtml}
        </td>

        <td style="font-family:monospace;font-weight:bold;color:var(--primary-color);">
          ${this.escapeHTML(referencia)}
        </td>

        <td style="text-align:right;">
          <i
            class="fa-solid fa-check-circle"
            style="color:var(--success-color);"
            title="Operación registrada"
          ></i>
        </td>
      `;

      tbody.appendChild(tr);
    });
  }

  // =========================================
  // BUSCADOR
  // =========================================

  configurarBuscador() {
    const buscador = document.getElementById('buscador-historial');

    if (!buscador) return;

    const nuevoBuscador = buscador.cloneNode(true);

    buscador.parentNode.replaceChild(
      nuevoBuscador,
      buscador
    );

    nuevoBuscador.addEventListener('input', event => {
      const texto = event.target.value.trim().toLowerCase();

      const filtrados = this.historialData.filter(row => {
        const detalles = this.obtenerDetalles(row);

        const valores = [
          row.accion,
          row.tabla_afectada,
          row.folio,
          row.usuario_nombre,
          row.nombres,
          row.apellido_paterno,
          row.apellido_materno,
          row.detalles,
          this.obtenerNombreElemento(detalles),
          this.obtenerReferencia(row)
        ];

        return valores.some(valor =>
          String(valor || '').toLowerCase().includes(texto)
        );
      });

      this.renderizarTabla(filtrados);
    });
  }
}
