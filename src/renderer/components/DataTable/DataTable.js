
// src/renderer/components/DataTable/DataTable.js
import { DataTableRow } from './DataTableRow.js';

export class DataTable {
  constructor(config) {
    this.tbodyId = config.tbodyId;
    this.columns = config.columns;
    this.expandable = config.expandable ?? true;
    this.actions = config.actions ?? true;
    this.data = [];

    // Paginación
    this.pageSize = config.pageSize ?? 15;
    this.currentPage = 1;

    // Callbacks
    this.onRowClick = config.onRowClick ?? null;
    this.onExpand = config.onExpand ?? null;
    this.onAction = config.onAction ?? null;
    this.onExpandAction = config.onExpandAction ?? null;
  }

  setData(data) {
    this.data = Array.isArray(data) ? data : [];
    this.currentPage = 1;
    this.render();
  }

  renderHeader() {
    const tbody = document.getElementById(this.tbodyId);
    if (!tbody) return;

    const table = tbody.closest('table');
    if (!table) return;

    let thead = table.querySelector('thead');

    if (!thead) {
      thead = document.createElement('thead');
      table.insertBefore(thead, tbody);
    }

    let headerHTML = '<tr>';

    if (this.expandable) {
      headerHTML += `
        <th class="col-expand"
            scope="col"
            style="width:40px;min-width:40px;">
        </th>`;
    }

    this.columns.forEach(col => {
      const style = col.width
        ? `style="width:${col.width};"`
        : '';

      headerHTML += `
        <th scope="col" ${style}>
          ${col.label}
        </th>`;
    });

    if (this.actions) {
      headerHTML += `
        <th scope="col"
            style="width:80px;text-align:center">
          ACCIONES
        </th>`;
    }

    headerHTML += '</tr>';
    thead.innerHTML = headerHTML;
  }

  render() {
    const tbody = document.getElementById(this.tbodyId);

    if (!tbody) {
      console.error(
        `DataTable: tbody "${this.tbodyId}" no encontrado`
      );
      return;
    }

    this.renderHeader();

    tbody.innerHTML = '';

    if (!this.data.length) {
      tbody.innerHTML = this.renderEmptyState();
      this.renderPagination();
      return;
    }

    const totalPages = Math.ceil(
      this.data.length / this.pageSize
    );

    // Mantener la página dentro del rango válido.
    this.currentPage = Math.min(
      Math.max(this.currentPage, 1),
      totalPages
    );

    const startIndex =
      (this.currentPage - 1) * this.pageSize;

    const endIndex = startIndex + this.pageSize;

    const visibleData = this.data.slice(
      startIndex,
      endIndex
    );

    const rowConfig = {
      columns: this.columns,
      expandable: this.expandable,
      actions: this.actions,
      onRowClick: this.onRowClick,
      onAction: this.onAction,
      onExpand: this.onExpand,
      onExpandAction: this.onExpandAction
    };

    visibleData.forEach(rowData => {
      const row = new DataTableRow(rowData, rowConfig);
      tbody.innerHTML += row.render();
    });

    this.renderPagination();

    console.log(
      `DataTable: ${visibleData.length} de ${this.data.length} filas renderizadas en ${this.tbodyId}`
    );
  }


  getPaginationContainer() {
    const tbody = document.getElementById(this.tbodyId);
    if (!tbody) return null;

    const table = tbody.closest('table');
    if (!table) return null;

    const card = table.closest('.card');
    if (!card) return null;

    // Crear el grupo de paginación como elemento
    // independiente del área desplazable de la tabla.
    let paginationGroup = card.querySelector(
      ':scope > .catalog-pagination-group'
    );

    if (!paginationGroup) {
      paginationGroup = document.createElement('div');
      paginationGroup.className = 'catalog-pagination-group';
      card.appendChild(paginationGroup);
    }

    let pagination = paginationGroup.querySelector(
      '.data-table-pagination'
    );

    if (!pagination) {
      pagination = document.createElement('div');
      pagination.className = 'data-table-pagination';
      pagination.setAttribute(
        'aria-label',
        'Paginación de registros'
      );

      paginationGroup.appendChild(pagination);
    }

    return pagination;
  }


  renderPagination() {
    const pagination = this.getPaginationContainer();
    if (!pagination) return;

    const totalRecords = this.data.length;
    const totalPages = Math.ceil(
      totalRecords / this.pageSize
    );

    // No mostrar paginación si no es necesaria.
    if (totalPages <= 1) {
      pagination.innerHTML = '';
      pagination.hidden = true;
      return;
    }

    pagination.hidden = false;

    const startRecord =
      (this.currentPage - 1) * this.pageSize + 1;

    const endRecord = Math.min(
      this.currentPage * this.pageSize,
      totalRecords
    );


    pagination.innerHTML = `
      <div class="pagination-info">
        ${startRecord}–${endRecord} de ${totalRecords}
      </div>

      <div class="pagination-controls">
        <button
          type="button"
          class="pagination-btn pagination-prev"
          aria-label="Página anterior"
          ${this.currentPage === 1 ? 'disabled' : ''}
        >
          <i class="fa-solid fa-chevron-left"></i>
        </button>

        <span class="pagination-current">
          ${this.currentPage} / ${totalPages}
        </span>

        <button
          type="button"
          class="pagination-btn pagination-next"
          aria-label="Página siguiente"
          ${this.currentPage === totalPages ? 'disabled' : ''}
        >
          <i class="fa-solid fa-chevron-right"></i>
        </button>
      </div>
    `;

    const previousButton = pagination.querySelector(
      '.pagination-prev'
    );

    const nextButton = pagination.querySelector(
      '.pagination-next'
    );

    previousButton.addEventListener('click', () => {
      if (this.currentPage > 1) {
        this.currentPage--;
        this.render();
      }
    });

    nextButton.addEventListener('click', () => {
      if (this.currentPage < totalPages) {
        this.currentPage++;
        this.render();
      }
    });
  }

  renderEmptyState() {
    const extraCols =
      (this.expandable ? 1 : 0) +
      (this.actions ? 1 : 0);

    const colspan = this.columns.length + extraCols;

    return `
      <tr class="empty-state">
        <td colspan="${colspan}"
            style="text-align:center;padding:50px;color:var(--text-muted)">
          <i class="fa-regular fa-folder-open"
             style="font-size:2.5rem;margin:0 auto 15px;display:block;opacity:0.6">
          </i>
          <p style="margin:0">No hay registros</p>
        </td>
      </tr>
    `;
  }

  updateRow(rowId, newData) {
    const index = this.data.findIndex(r => {
      const id =
        r.codigo ||
        r.clave_ee ||
        r.clave ||
        r.id;

      return id == rowId;
    });

    if (index !== -1) {
      this.data[index] = newData;
      this.render();
    }
  }
}
