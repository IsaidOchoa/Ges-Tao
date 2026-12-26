
import { Toast } from "../components/common/Toast.js";

export class PerfilModule {
  constructor() {
    this.initialized = false;
    this.sessionUser = null;

    this.form = null;
    this.passwordForm = null;

    this.handlers = {};

    // Gestión de cuentas
    this.accountsPage = 1;
    this.accountsPagination = null;
    this.accountsLoading = false;
  }

  async init() {
    if (this.initialized) return;

    console.log("[PerfilModule] Iniciando...");

    this.form = document.getElementById("form-crear-usuario");
    this.passwordForm = document.getElementById("form-cambiar-password");

    if (!this.form) {
      console.error("[PerfilModule] No se encontró el formulario de creación.");
      return;
    }

    // Crear cuenta
    this.handlers.createUser = (event) => {
      event.preventDefault();
      this._createUser();
    };

    this.form.addEventListener("submit", this.handlers.createUser);

    // Cambiar contraseña
    this.handlers.changePassword = (event) => {
      event.preventDefault();
      this._changeOwnPassword();
    };

    this.passwordForm?.addEventListener(
      "submit",
      this.handlers.changePassword
    );

    // Generar código de recuperación propio
    this.handlers.generateRecoveryCode = () => {
      this._issueRecoveryCode();
    };

    document
      .getElementById("btn-generar-codigo")
      ?.addEventListener("click", this.handlers.generateRecoveryCode);

    // Copiar contraseña temporal
    this.handlers.copyTemporaryPassword = () => {
      this._copyValue(
        "usuario-password-temporal",
        "Contraseña temporal"
      );
    };

    document
      .getElementById("btn-copiar-password")
      ?.addEventListener("click", this.handlers.copyTemporaryPassword);

    // Copiar código de recuperación de la cuenta nueva
    this.handlers.copyNewRecoveryCode = () => {
      this._copyValue(
        "usuario-codigo-recuperacion",
        "Código de recuperación"
      );
    };

    document
      .getElementById("btn-copiar-codigo-nuevo")
      ?.addEventListener("click", this.handlers.copyNewRecoveryCode);

    // Copiar código de recuperación propio
    this.handlers.copyOwnRecoveryCode = () => {
      this._copyValue(
        "perfil-codigo-valor",
        "Código de recuperación"
      );
    };

    document
      .getElementById("btn-copiar-codigo")
      ?.addEventListener("click", this.handlers.copyOwnRecoveryCode);

    // Paginación de cuentas
    this.handlers.previousAccountsPage = () => {
      if (this.accountsPage > 1) {
        this.accountsPage--;
        this._loadAccounts();
      }
    };

    this.handlers.nextAccountsPage = () => {
      const totalPages = this.accountsPagination?.totalPages || 1;

      if (this.accountsPage < totalPages) {
        this.accountsPage++;
        this._loadAccounts();
      }
    };

    document
      .getElementById("btn-cuentas-anterior")
      ?.addEventListener("click", this.handlers.previousAccountsPage);

    document
      .getElementById("btn-cuentas-siguiente")
      ?.addEventListener("click", this.handlers.nextAccountsPage);

    await this._loadSession();

    if (this.sessionUser) {
      await this._loadAccounts();
    }

    this.initialized = true;
    console.log("[PerfilModule] Inicialización completa.");
  }

  // =========================================================
  // CARGAR INFORMACIÓN DE LA CUENTA ACTUAL
  // =========================================================

  async _loadSession() {
    const loading = document.getElementById("perfil-loading");
    const info = document.getElementById("perfil-info");
    const errorContainer = document.getElementById("perfil-error");

    try {
      const response = await window.electronAPI.getSession();

      if (
        !response?.success ||
        !response.authenticated ||
        !response.user
      ) {
        throw new Error("No se encontró una sesión autenticada.");
      }

      this.sessionUser = response.user;

      document.getElementById("perfil-username").value =
        this.sessionUser.username || "";

      document.getElementById("perfil-nombre").value =
        this.sessionUser.nombre || "";

      document.getElementById("perfil-rol").value =
        this.sessionUser.rol || "";

      document
        .getElementById("perfil-password-warning")
        ?.classList.toggle(
          "hidden",
          !this.sessionUser.mustChangePassword
        );

      loading?.classList.add("hidden");
      info?.classList.remove("hidden");
      errorContainer?.classList.add("hidden");

    } catch (error) {
      console.error("[PerfilModule] Error cargando sesión:", error);

      loading?.classList.add("hidden");

      if (errorContainer) {
        errorContainer.textContent =
          "No fue posible cargar la información de la cuenta.";

        errorContainer.classList.remove("hidden");
      }

      Toast.error("No se pudo cargar la información de tu cuenta.", 5000);
    }
  }

  // =========================================================
  // CREAR CUENTA
  // =========================================================

  async _createUser() {
    const usernameInput = document.getElementById("nuevo-username");
    const nombreInput = document.getElementById("nuevo-nombre");
    const rolInput = document.getElementById("nuevo-rol");

    const username = usernameInput?.value.trim() || "";
    const nombreCompleto = nombreInput?.value.trim() || "";
    const rol = rolInput?.value.trim() || "";

    if (!/^[a-zA-Z0-9._-]{3,30}$/.test(username)) {
      Toast.warning(
        "El identificador debe tener entre 3 y 30 caracteres válidos.",
        5000
      );
      usernameInput?.focus();
      return;
    }

    if (nombreCompleto.length < 2 || nombreCompleto.length > 120) {
      Toast.warning("Verifica el nombre completo.", 4000);
      nombreInput?.focus();
      return;
    }

    if (rol.length < 2 || rol.length > 80) {
      Toast.warning("Verifica la función institucional.", 4000);
      rolInput?.focus();
      return;
    }

    const button = document.getElementById("btn-crear-usuario");
    const originalContent = button?.innerHTML || "";

    if (button) {
      button.disabled = true;
      button.innerHTML =
        '<i class="fa-solid fa-spinner fa-spin"></i> Creando cuenta...';
    }

    this._hideCreatedCredentials();

    try {
      const response = await window.electronAPI.createUser({
        username,
        nombreCompleto,
        rol
      });

      if (!response?.success) {
        Toast.error(
          response?.error || "No fue posible crear la cuenta.",
          6000
        );
        return;
      }

      const temporaryPassword = response.temporaryPassword;
      const recoveryCode = response.recoveryCode;

      if (!temporaryPassword || !recoveryCode) {
        console.error(
          "[PerfilModule] La cuenta fue creada, pero faltan credenciales en la respuesta.",
          {
            hasTemporaryPassword: Boolean(temporaryPassword),
            hasRecoveryCode: Boolean(recoveryCode)
          }
        );

        this._showCreatedCredentials(
          temporaryPassword || "",
          recoveryCode || ""
        );

        this.form.reset();

        Toast.warning(
          "La cuenta fue creada, pero no se recibieron todas las credenciales. No vuelvas a crearla; verifica el resultado.",
          8000
        );

        return;
      }

      this._showCreatedCredentials(
        temporaryPassword,
        recoveryCode
      );

      this.form.reset();

      Toast.success(
        `Cuenta creada correctamente: ${response.user?.nombre || nombreCompleto}`,
        5000
      );

      // Actualizar la lista para incluir la cuenta recién creada.
      this.accountsPage = 1;
      await this._loadAccounts();

    } catch (error) {
      console.error("[PerfilModule] Error creando cuenta:", error);

      Toast.error(
        "Ocurrió un error al comunicarse con el sistema.",
        6000
      );

    } finally {
      if (button) {
        button.disabled = false;
        button.innerHTML = originalContent;
      }
    }
  }

  // =========================================================
  // MOSTRAR Y OCULTAR CREDENCIALES DE CUENTA NUEVA
  // =========================================================

  _showCreatedCredentials(password, recoveryCode) {
    const container = document.getElementById("usuario-creado");

    const passwordInput = document.getElementById(
      "usuario-password-temporal"
    );

    const recoveryInput = document.getElementById(
      "usuario-codigo-recuperacion"
    );

    if (passwordInput) passwordInput.value = password;
    if (recoveryInput) recoveryInput.value = recoveryCode;

    container?.classList.remove("hidden");
  }

  _hideCreatedCredentials() {
    const container = document.getElementById("usuario-creado");

    const passwordInput = document.getElementById(
      "usuario-password-temporal"
    );

    const recoveryInput = document.getElementById(
      "usuario-codigo-recuperacion"
    );

    if (passwordInput) passwordInput.value = "";
    if (recoveryInput) recoveryInput.value = "";

    container?.classList.add("hidden");
  }

  // =========================================================
  // CAMBIAR CONTRASEÑA PROPIA
  // =========================================================

  async _changeOwnPassword() {
    const currentInput = document.getElementById("password-actual");
    const newInput = document.getElementById("password-nueva");
    const confirmationInput = document.getElementById(
      "password-confirmacion"
    );

    const currentPassword = currentInput?.value || "";
    const newPassword = newInput?.value || "";
    const confirmation = confirmationInput?.value || "";

    if (!currentPassword) {
      Toast.warning("Ingresa tu contraseña actual.", 4000);
      currentInput?.focus();
      return;
    }

    if (newPassword.length < 10 || newPassword.length > 128) {
      Toast.warning(
        "La nueva contraseña debe tener entre 10 y 128 caracteres.",
        5000
      );
      newInput?.focus();
      return;
    }

    if (newPassword !== confirmation) {
      Toast.warning("Las contraseñas nuevas no coinciden.", 4000);
      confirmationInput?.focus();
      return;
    }

    if (currentPassword === newPassword) {
      Toast.warning(
        "La nueva contraseña debe ser diferente a la actual.",
        4000
      );
      newInput?.focus();
      return;
    }

    const button = document.getElementById("btn-cambiar-password");
    const originalContent = button?.innerHTML || "";

    if (button) {
      button.disabled = true;
      button.innerHTML =
        '<i class="fa-solid fa-spinner fa-spin"></i> Actualizando...';
    }

    try {
      const response = await window.electronAPI.changeOwnPassword({
        currentPassword,
        newPassword
      });

      if (!response?.success) {
        Toast.error(
          response?.error || "No fue posible cambiar la contraseña.",
          6000
        );
        return;
      }

      this.passwordForm?.reset();

      if (this.sessionUser) {
        this.sessionUser.mustChangePassword = false;
      }

      document
        .getElementById("perfil-password-warning")
        ?.classList.add("hidden");

      Toast.success("Tu contraseña se actualizó correctamente.", 5000);

    } catch (error) {
      console.error(
        "[PerfilModule] Error cambiando contraseña:",
        error
      );

      Toast.error(
        "Ocurrió un error al actualizar la contraseña.",
        6000
      );

    } finally {
      if (button) {
        button.disabled = false;
        button.innerHTML = originalContent;
      }
    }
  }

  // =========================================================
  // GENERAR CÓDIGO DE RECUPERACIÓN PROPIO
  // =========================================================

  async _issueRecoveryCode() {
    const button = document.getElementById("btn-generar-codigo");
    const container = document.getElementById(
      "perfil-codigo-generado"
    );

    const input = document.getElementById("perfil-codigo-valor");

    const originalContent = button?.innerHTML || "";

    if (input) input.value = "";
    container?.classList.add("hidden");

    if (button) {
      button.disabled = true;
      button.innerHTML =
        '<i class="fa-solid fa-spinner fa-spin"></i> Generando...';
    }

    try {
      const response = await window.electronAPI.issueRecoveryCode();

      if (!response?.success) {
        Toast.error(
          response?.error || "No fue posible generar el código.",
          6000
        );
        return;
      }

      if (!response.recoveryCode) {
        console.error(
          "[PerfilModule] No se recibió el código de recuperación."
        );

        Toast.warning(
          "La operación terminó, pero no se recibió el código. Verifica el resultado antes de solicitar otro.",
          7000
        );
        return;
      }

      if (input) input.value = response.recoveryCode;
      container?.classList.remove("hidden");

      Toast.success(
        "Código de recuperación generado. Guárdalo en un lugar seguro.",
        6000
      );

    } catch (error) {
      console.error(
        "[PerfilModule] Error generando código:",
        error
      );

      Toast.error(
        "Ocurrió un error al generar el código de recuperación.",
        6000
      );

    } finally {
      if (button) {
        button.disabled = false;
        button.innerHTML = originalContent;
      }
    }
  }

  // =========================================================
  // CARGAR CUENTAS REGISTRADAS
  // =========================================================

  async _loadAccounts() {
    if (this.accountsLoading) return;

    const loading = document.getElementById("cuentas-loading");
    const errorContainer = document.getElementById("cuentas-error");
    const list = document.getElementById("cuentas-lista");
    const empty = document.getElementById("cuentas-empty");

    if (!list) {
      console.warn("[PerfilModule] No se encontró cuentas-lista.");
      return;
    }

    this.accountsLoading = true;

    loading?.classList.remove("hidden");
    errorContainer?.classList.add("hidden");

    if (empty) empty.classList.add("hidden");

    try {
      const response = await window.electronAPI.getAccounts({
        page: this.accountsPage
      });

      if (!response?.success) {
        throw new Error(
          response?.error || "No fue posible consultar las cuentas."
        );
      }

      const accounts = Array.isArray(response.accounts)
        ? response.accounts
        : [];

      this.accountsPagination = response.pagination || {
        page: this.accountsPage,
        pageSize: 4,
        total: accounts.length,
        totalPages: 1
      };

      // Normalizar página si el número de páginas cambió.
      const totalPages = Math.max(
        1,
        Number(this.accountsPagination.totalPages) || 1
      );

      if (this.accountsPage > totalPages) {
        this.accountsPage = totalPages;
        this.accountsLoading = false;
        await this._loadAccounts();
        return;
      }

      list.replaceChildren();

      if (accounts.length === 0) {
        empty?.classList.remove("hidden");
      } else {
        accounts.forEach((account) => {
          list.appendChild(this._createAccountElement(account));
        });
      }

      this._updateAccountsPagination();

    } catch (error) {
      console.error(
        "[PerfilModule] Error cargando cuentas:",
        error
      );

      list.replaceChildren();

      if (errorContainer) {
        errorContainer.textContent =
          error.message || "No fue posible cargar las cuentas registradas.";

        errorContainer.classList.remove("hidden");
      }

      Toast.error("No fue posible cargar las cuentas registradas.", 5000);

    } finally {
      loading?.classList.add("hidden");
      this.accountsLoading = false;
    }
  }

  // =========================================================
  // CONSTRUIR ELEMENTO DE CUENTA
  // =========================================================

  _createAccountElement(account) {
    const item = document.createElement("article");
    item.className = "cuenta-item";

    const isActive = account.estado === "activo";

    // Icono de cuenta
    const avatar = document.createElement("div");
    avatar.className = "cuenta-avatar";

    const avatarIcon = document.createElement("i");
    avatarIcon.className = "fa-solid fa-user";
    avatar.appendChild(avatarIcon);

    // Información
    const information = document.createElement("div");
    information.className = "cuenta-info";

    const name = document.createElement("strong");
    name.className = "cuenta-nombre";
    name.textContent = account.nombre || "Sin nombre";

    const metadata = document.createElement("div");
    metadata.className = "cuenta-metadata";

    const role = document.createElement("span");
    role.className = "cuenta-rol";
    role.textContent = account.rol || "Sin función especificada";

    const username = document.createElement("span");
    username.className = "cuenta-username";
    username.textContent = account.username || "";

    metadata.append(role, username);
    information.append(name, metadata);

    // Estado
    const status = document.createElement("span");
    status.className = `cuenta-estado ${isActive ? "activo" : "inactivo"}`;
    status.textContent = isActive ? "Activa" : "Inactiva";

    // Acciones
    const actions = document.createElement("div");
    actions.className = "cuenta-acciones";

    const button = document.createElement("button");
    button.type = "button";
    button.className = "btn-cuenta-switch";
    button.classList.toggle("activo", isActive);

    button.innerHTML = `
    <i class="fa-solid ${isActive ? "fa-toggle-on" : "fa-toggle-off"}"></i>
  `;

    button.title = isActive ? "Desactivar cuenta" : "Activar cuenta";
    button.setAttribute(
      "aria-label",
      isActive ? "Desactivar cuenta" : "Activar cuenta"
    );

    button.addEventListener("click", () => {
      this._setAccountStatus(
        Number(account.id),
        isActive ? "inactivo" : "activo",
        button
      );
    });

    actions.appendChild(status);
    actions.appendChild(button);

    item.append(avatar, information, actions);

    return item;
  }

  // =========================================================
  // ACTIVAR / DESACTIVAR CUENTA
  // =========================================================

  async _setAccountStatus(accountId, estado, button) {
    const action = estado === "activo" ? "activar" : "desactivar";

    const confirmed = window.confirm(
      `¿Deseas ${action} esta cuenta?`
    );

    if (!confirmed) return;

    const originalContent = button?.innerHTML || "";

    if (button) {
      button.disabled = true;
      button.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i>';
    }

    try {
      const response = await window.electronAPI.setAccountStatus({
        targetUserId: accountId,
        estado
      });

      if (!response?.success) {
        throw new Error(
          response?.error || `No fue posible ${action} la cuenta.`
        );
      }

      Toast.success(
        `Cuenta ${estado === "activo" ? "activada" : "desactivada"} correctamente.`,
        4000
      );

      await this._loadAccounts();

    } catch (error) {
      console.error(
        "[PerfilModule] Error cambiando estado de cuenta:",
        error
      );

      Toast.error(
        error.message || `Ocurrió un error al ${action} la cuenta.`,
        6000
      );

    } finally {
      if (button) {
        button.disabled = false;
        button.innerHTML = originalContent;
      }
    }
  }

  // =========================================================
  // ACTUALIZAR PAGINACIÓN
  // =========================================================

  _updateAccountsPagination() {
    const info = document.getElementById("cuentas-pagina-info");
    const previous = document.getElementById("btn-cuentas-anterior");
    const next = document.getElementById("btn-cuentas-siguiente");

    const pagination = this.accountsPagination;

    const page = Number(pagination?.page) || this.accountsPage;
    const totalPages = Math.max(
      1,
      Number(pagination?.totalPages) || 1
    );
    const total = Number(pagination?.total) || 0;

    if (info) {
      info.textContent =
        total > 0
          ? `Página ${page} de ${totalPages} · ${total} cuentas`
          : "Sin cuentas registradas";
    }

    if (previous) {
      previous.disabled = page <= 1;
    }

    if (next) {
      next.disabled = page >= totalPages;
    }
  }

  // =========================================================
  // COPIAR VALORES AL PORTAPAPELES
  // =========================================================

  async _copyValue(inputId, label) {
    const value = document.getElementById(inputId)?.value;

    if (!value) {
      Toast.warning(`No hay un ${label.toLowerCase()} disponible.`, 3000);
      return;
    }

    try {
      await navigator.clipboard.writeText(value);
      Toast.success(`${label} copiado.`, 3000);

    } catch (error) {
      console.error(
        `[PerfilModule] Error copiando ${label}:`,
        error
      );

      Toast.error(`No se pudo copiar ${label.toLowerCase()}.`, 4000);
    }
  }

  // =========================================================
  // LIBERAR RECURSOS
  // =========================================================

  destroy() {
    if (this.form && this.handlers.createUser) {
      this.form.removeEventListener(
        "submit",
        this.handlers.createUser
      );
    }

    if (this.passwordForm && this.handlers.changePassword) {
      this.passwordForm.removeEventListener(
        "submit",
        this.handlers.changePassword
      );
    }

    document
      .getElementById("btn-generar-codigo")
      ?.removeEventListener(
        "click",
        this.handlers.generateRecoveryCode
      );

    document
      .getElementById("btn-copiar-password")
      ?.removeEventListener(
        "click",
        this.handlers.copyTemporaryPassword
      );

    document
      .getElementById("btn-copiar-codigo-nuevo")
      ?.removeEventListener(
        "click",
        this.handlers.copyNewRecoveryCode
      );

    document
      .getElementById("btn-copiar-codigo")
      ?.removeEventListener(
        "click",
        this.handlers.copyOwnRecoveryCode
      );

    document
      .getElementById("btn-cuentas-anterior")
      ?.removeEventListener(
        "click",
        this.handlers.previousAccountsPage
      );

    document
      .getElementById("btn-cuentas-siguiente")
      ?.removeEventListener(
        "click",
        this.handlers.nextAccountsPage
      );

    this.form = null;
    this.passwordForm = null;
    this.handlers = {};
    this.sessionUser = null;

    this.accountsPage = 1;
    this.accountsPagination = null;
    this.accountsLoading = false;

    this.initialized = false;

    console.log("[PerfilModule] Recursos liberados.");
  }
}
