
import { DataTable } from '../components/DataTable/DataTable.js';
import { Toast } from '../components/common/Toast.js';
import { globalConfirm } from '../utils/confirmationModal.js';
import modalEventoHtml from '../views/partials/modals/modal-evento-academico.html';
import '../styles/modals/modal-evento-academico.css';

export class EventoAcademicoModule {
  constructor() {
    this.data = [];
    this.initialized = false;
    this.table = null;
    this.modalElement = null;
    this._modalInjected = false;
    this._tableActionsBound = false;
    this.tbodyId = 'tabla-eventos-body';
    this.instanceName = 'eventosAcademicosModuleInstance';
  }

  // INICIALIZACIÓN PRINCIPAL
  async init() {
    console.log('[EventosAcademicosModule] Iniciando...');

    // Esperar a que exista la tabla
    const encontrado = await this._waitForDOM(this.tbodyId);

    if (!encontrado) {
      Toast.error('No se encontró la tabla de eventos académicos', 5000);
      return;
    }
    // Inyectar modal
    this._injectModal();
    // Configurar eventos del modal
    this._setupModalEvents();
    this._setupTableActions();
    // Cargar eventos
    await this._loadData();

    // Crear DataTable
    this.table = new DataTable({
      tbodyId: this.tbodyId,
      columns: this._getColumns(),
      expandable: true,
      actions: true,
      onRowClick: `${this.instanceName}.handleRowClick(event)`,
      onExpandAction: `${this.instanceName}.openAssignmentModal(this)`
    });

    // Renderizar
    if (this.data.length) {
      this.table.setData(this.data);
    } else {
      this._renderEmptyState();
    }

    // Configurar buscador
    this._setupSearch();

    // Exponer instancia
    window[this.instanceName] = this;

    this.initialized = true;

    console.log('[EventosAcademicosModule] Inicialización completa');
  }

  // ESPERAR ELEMENTO EN DOM
  async _waitForDOM(elementId, timeout = 2000) {
    const start = Date.now();

    while (Date.now() - start < timeout) {
      if (document.getElementById(elementId)) return true;
      await new Promise(resolve => setTimeout(resolve, 50));
    }

    console.error(`[EventosAcademicosModule] Elemento no encontrado: ${elementId}`);
    return false;
  }
  // INYECCIÓN DEL MODAL
  _injectModal() {
    if (this._modalInjected) return;

    if (!document.getElementById('modal-evento-academico')) {
      document.body.insertAdjacentHTML('beforeend', modalEventoHtml);
    }

    this.modalElement = document.getElementById('modal-evento-academico');
    this._modalInjected = true;
  }

  // EVENTOS DEL MODAL
  _setupModalEvents() {
    const btnNuevo = document.getElementById('btn-nuevo-evento');
    const btnEmpty = document.getElementById('btn-empty-evento');
    const btnCerrar = document.getElementById('btn-cerrar-modal-evento');
    const btnCancelar = document.getElementById('btn-cancelar-evento');
    const btnGuardar = document.getElementById('btn-guardar-evento');

    btnNuevo?.addEventListener('click', () => this.openModal());
    btnEmpty?.addEventListener('click', () => this.openModal());

    btnCerrar?.addEventListener('click', () => this.closeModal());
    btnCancelar?.addEventListener('click', () => this.closeModal());

    btnGuardar?.addEventListener('click', () => this._saveEvent());

    this.modalElement?.addEventListener('click', (e) => {
      if (e.target === this.modalElement) {
        this.closeModal();
      }
    });
  }
  // =========================================
  // ACCIONES DEL MENÚ CONTEXTUAL
  // =========================================
  _setupTableActions() {
    const tbody = document.getElementById(this.tbodyId);
    if (!tbody || this._tableActionsBound) return;

    tbody.addEventListener('click', async (e) => {
      const menuItem = e.target.closest('.context-item');
      if (!menuItem) return;

      e.preventDefault();
      e.stopPropagation();

      const action = menuItem.dataset.action;
      const rowId = menuItem.dataset.id;

      document.querySelectorAll('.context-menu').forEach(menu => {
        menu.classList.add('hidden');
      });

      if (action === 'edit') {
        this.openEditModalFromMenu(rowId);
      }

      if (action === 'toggle') {
        await this.toggleEventStatus(rowId);
      }

      if (action === 'delete') {
        await this.deleteEvent(rowId);
      }
    });

    this._tableActionsBound = true;
  }

  // ABRIR MODAL
  openModal(evento = null) {
    const form = document.getElementById('form-evento-academico');

    if (!form || !this.modalElement) return;

    form.reset();

    document.getElementById('evento-id').value = evento?.id || '';
    document.getElementById('evento-nombre').value = evento?.nombre || '';
    document.getElementById('evento-fecha-inicio').value =
      evento?.fecha_inicio || '';
    document.getElementById('evento-fecha-fin').value =
      evento?.fecha_fin || '';

    document.getElementById('modal-titulo-evento').textContent =
      evento ? 'Editar Evento Académico' : 'Nuevo Evento Académico';

    this.modalElement.classList.remove('hidden');
  }
  // =========================================
  // INTERACCIÓN DE FILAS EXPANDIBLES
  // =========================================
  handleRowClick(event) {
    const row = event.target.closest('.data-row');
    if (!row) return;
    // Evitar interferencias con el menú de acciones.
    if (
      event.target.closest('.btn-action-menu') ||
      event.target.closest('.context-menu')
    ) {
      return;
    }
    const detailsRow = row.nextElementSibling;
    if (!detailsRow?.classList.contains('sub-row-details')) {
      return;
    }
    const isOpening = detailsRow.classList.contains('hidden');
    // Sincronizar el estado visual de ambas filas.
    detailsRow.classList.toggle('hidden', !isOpening);
    row.classList.toggle('expanded', isOpening);
    // Actualizar selección.
    document.querySelectorAll('.data-row.selected').forEach(r => {
      r.classList.remove('selected');
    });
    if (isOpening) {
      row.classList.add('selected');
    }
  }
  // ABRIR ASIGNACIONES DEL EVENTO
  openAssignmentModal(buttonEl) {
    const detailRow = buttonEl.closest('.sub-row-details');
    const eventRow = detailRow?.previousElementSibling;

    if (!eventRow) {
      console.error('[EventosAcademicosModule] No se encontró la fila del evento');
      return;
    }
    const eventoId = Number(eventRow.dataset.id);
    const evento = this.data.find(
      item => Number(item.id) === eventoId
    );
    if (!evento) {
      Toast.error('No se encontró la información del evento');
      return;
    }
    if (!window.assignmentModal) {
      Toast.error('El módulo de asignaciones no está disponible');
      return;
    }
    window.assignmentModal.open({
      entityType: 'evento',
      entityId: evento.id,
      entityData: evento
    });
  }
  // CERRAR MODAL
  closeModal() {
    this.modalElement?.classList.add('hidden');
  }
  // GUARDAR EVENTO
  async _saveEvent() {
    const form = document.getElementById('form-evento-academico');
    if (!form || !form.reportValidity()) return;
    const id = document.getElementById('evento-id').value;
    const datos = {
      id: id ? Number(id) : null,
      nombre: document.getElementById('evento-nombre').value.trim(),
      fecha_inicio: document.getElementById('evento-fecha-inicio').value,
      fecha_fin: document.getElementById('evento-fecha-fin').value
    };
    if (!datos.nombre) {
      Toast.warning('Ingresa el nombre del evento');
      return;
    }
    if (datos.fecha_fin < datos.fecha_inicio) {
      Toast.warning('La fecha de finalización no puede ser anterior a la fecha de inicio');
      return;
    }
    try {
      const res = await window.electronAPI.guardarEventoAcademico(datos);
      if (!res.success) {
        Toast.error(res.error || 'No se pudo guardar el evento');
        return;
      }
      Toast.success(
        id ? 'Evento actualizado correctamente' : 'Evento registrado correctamente'
      );
      this.closeModal();
      await this._loadData();
      this.table?.setData(this.data);
    } catch (error) {
      console.error('[EventosAcademicosModule] Error guardando evento:', error);
      Toast.error('Ocurrió un error al guardar el evento');
    }
  }
  // CARGA DE DATOS
  async _loadData() {
    try {
      const res = await window.electronAPI.listarEventosAcademicos();
      if (!res.success) {
        console.error('[EventosAcademicosModule] Error IPC:', res.error);
        Toast.error('No se pudieron cargar los eventos académicos', 5000);
        this.data = [];
        return false;
      }
      this.data = res.rows || [];
      console.log(
        `[EventosAcademicosModule] ${this.data.length} eventos cargados`
      );
      return true;
    } catch (error) {
      console.error('[EventosAcademicosModule] Error cargando eventos:', error);
      Toast.error('Error de conexión al cargar eventos académicos', 5000);
      this.data = [];
      return false;
    }
  }

  // CONFIGURACIÓN DE COLUMNAS
  _getColumns() {
    return [
      {
        key: 'nombre',
        label: 'Evento',
        format: (v) => `
          <span title="${v || ''}">
            ${v || '-'}
          </span>
        `
      },
      {
        key: 'fecha_inicio',
        label: 'Fecha de inicio'
      },
      {
        key: 'fecha_fin',
        label: 'Fecha de fin'
      },
      {
        key: 'total_participantes',
        label: 'Participantes',
        format: (v) => Number(v || 0)
      },
      {
        key: 'estado',
        label: 'Estado',
        badge: true,
        format: (v) => {
          const activo = v === 'activo';

          return `
            <span class="badge ${activo ? 'badge-success' : 'badge-warning'}">
              ${activo ? 'Activo' : 'Inactivo'}
            </span>
          `;
        }
      }
    ];
  }

  // BUSCADOR
  _setupSearch() {
    const input = document.getElementById('buscador-eventos');
    if (!input) return;

    const newInput = input.cloneNode(true);
    input.parentNode.replaceChild(newInput, input);

    newInput.addEventListener('input', (e) => {
      const txt = e.target.value.toLowerCase().trim();

      if (!txt) {
        this.table?.setData(this.data);
        return;
      }

      const filtered = this.data.filter(item => {
        const searchable = [
          item.nombre,
          item.fecha_inicio,
          item.fecha_fin,
          item.estado
        ].filter(Boolean).join(' ').toLowerCase();

        return searchable.includes(txt);
      });

      this.table?.setData(filtered);
    });
  }

  // ESTADO VACÍO
  _renderEmptyState() {
    const tbody = document.getElementById(this.tbodyId);
    if (!tbody) return;

    tbody.innerHTML = `
      <tr>
        <td colspan="5" style="
          text-align:center;
          padding:50px;
          color:var(--text-muted);
        ">
          <i class="fa-regular fa-calendar"
             style="font-size:2.5rem; margin:0 auto 15px; display:block; opacity:0.6">
          </i>
          <p style="margin:0">
            No hay eventos académicos registrados
          </p>
        </td>
      </tr>
    `;
  }

  // =========================================
  // EDITAR EVENTO DESDE MENÚ
  // =========================================
  openEditModalFromMenu(rowId) {
    const evento = this.data.find(
      item => String(item.id) === String(rowId)
    );

    if (!evento) {
      Toast.error('No se encontró el evento para editar');
      return;
    }

    this.openModal(evento);
  }

  // =========================================
  // ACTIVAR / DESACTIVAR EVENTO
  // =========================================
  async toggleEventStatus(rowId) {
    const evento = this.data.find(
      item => String(item.id) === String(rowId)
    );

    if (!evento) {
      Toast.error('No se encontró el evento');
      return;
    }

    const nuevoEstado =
      evento.estado === 'activo' ? 'inactivo' : 'activo';

    const accion = nuevoEstado === 'activo' ? 'Activar' : 'Desactivar';

    const confirmado = await globalConfirm.ask(
      `¿${accion} evento académico?`,
      `¿Deseas ${accion.toLowerCase()} el evento <strong>${evento.nombre}</strong>?`
    );

    if (!confirmado) return;

    try {
      const res = await window.electronAPI.actualizarEstadoEventoAcademico({
        id: evento.id,
        nuevoEstado
      });

      if (!res.success) {
        Toast.error(res.error || 'No se pudo actualizar el estado');
        return;
      }

      Toast.success(`Evento ${nuevoEstado === 'activo' ? 'activado' : 'desactivado'} correctamente`);

      await this._loadData();
      this.table?.setData(this.data);

    } catch (error) {
      console.error('[EventosAcademicosModule] Error actualizando estado:', error);
      Toast.error('Error al actualizar el estado del evento');
    }
  }
  // =========================================
  // ELIMINAR EVENTO ACADÉMICO
  // =========================================
  async deleteEvent(rowId) {
    const evento = this.data.find(
      item => String(item.id) === String(rowId)
    );

    if (!evento) {
      Toast.error('No se encontró el evento que deseas eliminar');
      return;
    }

    const confirmado = await globalConfirm.ask(
      '¿Eliminar evento académico?',
      `¿Estás seguro de eliminar el evento <strong>${evento.nombre}</strong>? Esta acción no se puede deshacer.`
    );

    if (!confirmado) return;

    try {
      const res = await window.electronAPI.eliminarEventoAcademico(
        evento.id
      );

      if (!res.success) {
        Toast.error(
          res.error || 'No se pudo eliminar el evento académico',
          5000
        );
        return;
      }

      Toast.success('Evento eliminado correctamente');

      await this._loadData();
      this.table?.setData(this.data);

    } catch (error) {
      console.error(
        '[EventosAcademicosModule] Error eliminando evento:',
        error
      );

      Toast.error('Ocurrió un error al eliminar el evento');
    }
  }
  // LIMPIEZA
  destroy() {
    this.data = [];
    this.table = null;
    this.initialized = false;

    delete window[this.instanceName];

    console.log('[EventosAcademicosModule] Recursos liberados');
  }
}
