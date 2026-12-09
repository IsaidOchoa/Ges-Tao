
export class BibliotecaModule {
  constructor() {
    this.constanciasData = [];
  }

  // =========================================
  // INICIALIZACIÓN
  // =========================================

  async init() {
    console.log('[BibliotecaModule] Iniciando...');

    await this.cargarConstancias();
    this.configurarBuscador();
  }

  // =========================================
  // CARGAR CONSTANCIAS
  // =========================================

  async cargarConstancias() {
    const tbody = document.getElementById('tabla-biblioteca-body');

    if (!tbody) return;

    tbody.innerHTML = `
      <tr>
        <td colspan="6" style="text-align:center;">
          Cargando biblioteca...
        </td>
      </tr>
    `;

    try {
      const resp =
        await window.electronAPI.obtenerBibliotecaConstancias();

      if (!resp.success) {
        throw new Error(resp.error || 'No se pudo cargar la biblioteca.');
      }

      this.constanciasData = resp.rows || [];

      this.renderizarTabla(this.constanciasData);

    } catch (error) {
      console.error('[BibliotecaModule]', error);

      const noResults = document.getElementById('no-results');

      if (noResults) noResults.style.display = 'none';

      tbody.innerHTML = `
        <tr>
          <td colspan="6"
              style="text-align:center; color:var(--danger-color);">
            Error al cargar la biblioteca: ${this.escapeHTML(error.message)}
          </td>
        </tr>
      `;
    }
  }

  // =========================================
  // NOMBRE COMPLETO DEL DOCENTE
  // =========================================

  obtenerNombreDocente(row) {
    return [
      row.docente_nombre,
      row.apellido_paterno,
      row.apellido_materno
    ]
      .filter(valor => valor && String(valor).trim())
      .join(' ');
  }

  // =========================================
  // NOMBRE DEL TIPO DE CONSTANCIA
  // =========================================

  quitarPrefijoConstancia(nombre) {
    return String(nombre || '')
      .replace(/^constancia\s+de\s+/i, '')
      .trim();
  }

  // =========================================
  // ESCAPAR TEXTO HTML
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
    const tbody = document.getElementById('tabla-biblioteca-body');
    const noResults = document.getElementById('no-results');

    if (!tbody) return;

    tbody.innerHTML = '';

    if (datos.length === 0) {
      if (noResults) noResults.style.display = 'block';
      return;
    }

    if (noResults) noResults.style.display = 'none';

    datos.forEach(row => {

      const nombreCompleto =
        this.obtenerNombreDocente(row);

      const tipoNombre =
        this.quitarPrefijoConstancia(row.tipo_nombre);

      const fechaFmt = row.fecha_emision
        ? new Date(row.fecha_emision).toLocaleDateString('es-MX')
        : '-';

      const tr = document.createElement('tr');

      tr.innerHTML = `
        <td style="font-family:monospace; font-weight:bold; color:var(--primary-color);">
          ${this.escapeHTML(row.folio || '-')}
        </td>

        <td>
          ${this.escapeHTML(nombreCompleto || 'Sin asignar')}
        </td>

        <td>
          ${this.escapeHTML(tipoNombre || '-')}
        </td>

        <td>
          ${this.escapeHTML(row.periodo_clave || '-')}
        </td>

        <td>
          ${this.escapeHTML(fechaFmt)}
        </td>

        <td style="text-align:right;">
          <button
            type="button"
            class="btn-action btn-view"
            title="Ver / Abrir PDF"
          >
            <i class="fa-solid fa-eye"></i>
            Ver
          </button>
        </td>
      `;

      const btnVer = tr.querySelector('.btn-view');

      btnVer.addEventListener('click', () => {
        this.abrirConstancia(row, btnVer);
      });

      tbody.appendChild(tr);
    });
  }

  // =========================================
  // ABRIR CONSTANCIA
  // =========================================

  async abrirConstancia(row, boton) {
    if (boton.disabled) return;

    if (!row.ruta_archivo) {
      alert(
        'Esta constancia no tiene un archivo PDF asociado.\n\n' +
        'El registro existe en la biblioteca, pero no dispone de un documento físico.'
      );

      return;
    }

    const contenidoOriginal = boton.innerHTML;
    const tiempoInicio = Date.now();
    const tiempoMinimoCarga = 4000;

    try {
      boton.disabled = true;
      boton.setAttribute('aria-busy', 'true');

      boton.innerHTML = `
        <i class="fa-solid fa-spinner fa-spin"></i>
        <span>Abriendo...</span>
      `;

      const resultado =
        await window.electronAPI.abrirArchivoPDF(
          row.ruta_archivo
        );

      if (!resultado?.success) {
        throw new Error(
          resultado?.error || 'No se pudo abrir el documento.'
        );
      }

    } catch (error) {
      console.error(
        '[Biblioteca] Error al abrir PDF:',
        error
      );

      alert(
        `No se pudo abrir la constancia.\n\n${error.message}`
      );

    } finally {
      const tiempoTranscurrido = Date.now() - tiempoInicio;

      const tiempoRestante = Math.max(
        0,
        tiempoMinimoCarga - tiempoTranscurrido
      );

      if (tiempoRestante > 0) {
        await new Promise(resolve =>
          setTimeout(resolve, tiempoRestante)
        );
      }

      boton.disabled = false;
      boton.innerHTML = contenidoOriginal;
      boton.removeAttribute('aria-busy');
    }
  }

  // =========================================
  // BUSCADOR
  // =========================================

  configurarBuscador() {
    const buscador = document.getElementById('buscador-biblioteca');

    if (!buscador) return;

    const nuevoBuscador = buscador.cloneNode(true);

    buscador.parentNode.replaceChild(
      nuevoBuscador,
      buscador
    );

    nuevoBuscador.addEventListener('input', event => {
      const texto = event.target.value.trim().toLowerCase();

      const filtrados = this.constanciasData.filter(row => {

        const nombre = this.obtenerNombreDocente(row).toLowerCase();

        const folio = (row.folio || '').toLowerCase();

        const tipo = this.quitarPrefijoConstancia(
          row.tipo_nombre
        ).toLowerCase();

        return (
          nombre.includes(texto) ||
          folio.includes(texto) ||
          tipo.includes(texto)
        );
      });

      this.renderizarTabla(filtrados);
    });
  }
}
