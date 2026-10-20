const MESES = ["Enero","Febrero","Marzo","Abril","Mayo","Junio","Julio","Agosto","Septiembre","Octubre","Noviembre","Diciembre"];
const pad = (n) => String(n).padStart(2, "0");
const diasEnMes = (anio, mesIdx) => new Date(anio, mesIdx + 1, 0).getDate();

// Cotas de año: inferior fija (actas históricas), superior dinámica (año actual + colchón)
const MIN_ANIO = 1900;
const COLCHON_ANIOS = 2;
const maxAnio = () => new Date().getFullYear() + COLCHON_ANIOS;

class FechaCompuestaCtrl {
  constructor(root) {
    this.root = root;
    this.id = root.dataset.fechaId;
    this.estado = "vacia";
    this._build();
  }

  _build() {
    this.root.innerHTML =
      '<div class="fc-row">' +
        '<input type="number" class="fc-anio form-control" placeholder="Año" />' +
        '<select class="fc-mes form-control"></select>' +
        '<select class="fc-dia form-control"></select>' +
      '</div>' +
      `<input type="hidden" id="${this.id}" />` +
      '<small class="fc-msg"></small>';

    this.anio = this.root.querySelector(".fc-anio");
    this.mes = this.root.querySelector(".fc-mes");
    this.dia = this.root.querySelector(".fc-dia");
    this.hidden = this.root.querySelector('input[type="hidden"]');
    this.msg = this.root.querySelector(".fc-msg");

    this.mes.innerHTML =
      '<option value="">Mes</option>' +
      MESES.map((m, i) => `<option value="${i}">${m}</option>`).join("");

    this.anio.addEventListener("input", () => this._onCambie());
    this.mes.addEventListener("change", () => this._onCambie());
    this.dia.addEventListener("change", () => this._onCambie());
    this._poblarDias();
  }

  _poblarDias(conservar) {
    const a = parseInt(this.anio.value, 10);
    const m = this.mes.value === "" ? null : parseInt(this.mes.value, 10);
    const max = a && m != null ? diasEnMes(a, m) : 31;
    const actual = conservar != null ? conservar : this.dia.value;
    let html = '<option value="">Día</option>';
    for (let d = 1; d <= max; d++) html += `<option value="${d}">${d}</option>`;
    this.dia.innerHTML = html;
    if (actual && parseInt(actual, 10) <= max) this.dia.value = String(actual);
  }

  _onCambie() {
    this._poblarDias();

    // Limita el año a 4 dígitos mientras se escribe
    if (this.anio.value.trim().length > 4) {
      this.anio.value = this.anio.value.trim().slice(0, 4);
    }

    const aRaw = this.anio.value.trim();
    const a = aRaw === "" ? null : parseInt(aRaw, 10);
    const m = this.mes.value === "" ? null : parseInt(this.mes.value, 10);
    const d = this.dia.value === "" ? null : parseInt(this.dia.value, 10);

    const ninguno = a == null && m == null && d == null;
    const todos = a != null && m != null && d != null;

    if (ninguno) {
      this.hidden.value = "";
      this._setEstado("vacia", "");
      return;
    }
    if (!todos) {
      this.hidden.value = "";
      this._setEstado("parcial", "Fecha incompleta: captura año, mes y día.");
      return;
    }
    if (a < MIN_ANIO || a > maxAnio()) {
      this.hidden.value = "";
      this._setEstado("rango", "El año capturado no es válido.");
      return;
    }
    if (d > diasEnMes(a, m)) {
      this.hidden.value = "";
      this._setEstado("parcial", "El día no corresponde al mes y año seleccionados.");
      return;
    }

    this.hidden.value = `${a}-${pad(m + 1)}-${pad(d)}`;
    this._setEstado("ok", "");
  }

  _setEstado(estado, msg) {
    this.estado = estado;
    this.root.classList.toggle("fc-error", estado === "parcial" || estado === "rango");
    if (this.msg) this.msg.textContent = msg;
  }

  isValid() {
    return this.estado === "ok" || this.estado === "vacia";
  }

  setISO(iso) {
    if (!iso) {
      this.anio.value = ""; this.mes.value = ""; this.dia.value = "";
      this._poblarDias();
      this.hidden.value = "";
      this._setEstado("vacia", "");
      return;
    }
    const [y, m, d] = iso.split("-").map(Number);
    this.anio.value = y;
    this.mes.value = String(m - 1);
    this._poblarDias(d);
    this.dia.value = String(d);
    this.hidden.value = iso;
    this._setEstado("ok", "");
  }
}

const registros = new Map();

export const FechaCompuesta = {
  initAll(scope = document) {
    scope.querySelectorAll("[data-fecha-id]").forEach((el) => {
      const id = el.dataset.fechaId;
      const prev = registros.get(id);
      const valido =
        prev &&
        prev.root === el &&
        el.isConnected &&
        el.querySelector('input[type="hidden"]');
      if (valido) return;
      registros.set(id, new FechaCompuestaCtrl(el));
    });
  },
  setISO(id, iso) {
    const c = registros.get(id);
    if (c) c.setISO(iso || "");
  },
  getISO(id) {
    const c = registros.get(id);
    return c ? c.hidden.value : "";
  },
  obtenerErrores(ids) {
    const out = [];
    registros.forEach((c, id) => {
      if (ids && !ids.includes(id)) return;
      if (!c.isValid()) {
        out.push({ id, estado: c.estado, mensaje: c.msg ? c.msg.textContent : "Fecha inválida" });
      }
    });
    return out;
  },
};