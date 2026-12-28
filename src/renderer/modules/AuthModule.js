
// src/renderer/modules/AuthModule.js
import { WelcomeCurtain } from '../components/WelcomeCurtain.js';
import { Toast } from '../components/common/Toast.js';

// CONFIGURACIÓN RÁPIDA
const CONFIG = {
  SHOW_WELCOME_CURTAIN: false
};

export class AuthModule {
  constructor() {
    this.currentUser = null;
    this.loaderElement = null;
    this.welcomeCurtain = null;

    this.loginForm = null;
    this.setupForm = null;
    this.viewSetup = null;
    this.isCreatingInitialUser = false;
    this.viewLogin = null;
    this.viewDashboard = null;

    this.isAuthenticating = false;
    this.loginLockInterval = null;
    this.loginLockUntil = 0;
    this.loginLockedUsername = null;

    // Perfiles recordados en este equipo.
    this.rememberedProfiles = [];
    this.selectedRememberedProfile = null;
    this.loginViewMode = 'login';
    this.rememberedProfilesKey = 'gestao_remembered_profiles';
    this.loginTransitionId = 0;
    // Recuperación de contraseña.
    this.recoveryReturnState = null;
    this.recoveryUsername = '';
    this.isRecoveringPassword = false;
  }

  // =========================================
  // 1. INICIALIZACIÓN
  // =========================================

  async init() {
    this.viewLogin = document.getElementById('view-login');
    this.viewDashboard = document.getElementById('view-dashboard');
    this.viewSetup = document.getElementById('view-setup');

    this.loginForm = document.getElementById('loginForm');
    this.setupForm = document.getElementById('setupForm');

    // Inicializar controles de contraseña.
    this.initPasswordValidation();

    // Recuperar perfiles recordados del equipo.
    this.initRememberedProfiles();

    // Conectar eventos del selector de perfiles.
    this.initProfileSelectorEvents();

    // Conectar eventos de recuperación de contraseña.
    this.initRecoveryEvents();

    // Evento de inicio de sesión.
    if (this.loginForm) {
      this.loginForm.addEventListener('submit', (e) => {
        this.handleLogin(e);
      });
    }

    // Evento de configuración inicial.
    if (this.setupForm) {
      this.setupForm.addEventListener('submit', (e) => {
        this.handleInitialSetup(e);
      });
    }

    // Exponer cierre de sesión.
    window.doLogout = () => this.logout();

    try {
      // Primero comprobar si ya existe una sesión.
      const session = await window.electronAPI.getSession();

      if (session?.success && session.authenticated && session.user) {
        this.currentUser = session.user;

        this.switchToDashboard({
          notify: false,
          restore: true
        });

        return;
      }

      this.currentUser = null;

      // Si no hay sesión, comprobar si es una instalación nueva.
      const setup = await window.electronAPI.getSetupStatus();

      if (!setup?.success) {
        throw new Error(
          setup?.error || 'No fue posible consultar la instalación.'
        );
      }

      if (setup.requiresSetup) {
        this.showSetupView();
      } else {
        this.showLoginView();
      }

    } catch (error) {
      console.error('[AUTH] Error durante la inicialización:', error);

      this.currentUser = null;
      this.showLoginView();

      this.showLoginError(
        'No fue posible comprobar el estado de la instalación.'
      );
    }
  }
  // =========================================
  // PERFILES RECORDADOS
  // =========================================

  initRememberedProfiles() {
    try {
      const stored = localStorage.getItem(this.rememberedProfilesKey);
      const parsed = stored ? JSON.parse(stored) : [];

      this.rememberedProfiles = Array.isArray(parsed)
        ? parsed.filter(profile =>
          profile &&
          typeof profile.username === 'string' &&
          profile.username.trim() &&
          typeof profile.nombre === 'string'
        )
        : [];

    } catch (error) {
      console.error('[AUTH] Error recuperando perfiles recordados:', error);
      this.rememberedProfiles = [];
    }

    this.renderRememberedProfiles();
  }

  // =========================================
  // GUARDAR PERFIL RECORDADO
  // =========================================

  saveRememberedProfile(username, nombre) {
    const normalizedUsername = username.trim();

    if (!normalizedUsername) return;

    this.rememberedProfiles = this.rememberedProfiles.filter(
      profile =>
        profile.username.toLowerCase() !== normalizedUsername.toLowerCase()
    );

    this.rememberedProfiles.unshift({
      username: normalizedUsername,
      nombre: nombre || normalizedUsername
    });

    this.persistRememberedProfiles();
  }

  // =========================================
  // ELIMINAR PERFIL RECORDADO
  // =========================================

  removeRememberedProfile(username) {
    this.rememberedProfiles = this.rememberedProfiles.filter(
      profile =>
        profile.username.toLowerCase() !== username.toLowerCase()
    );

    this.persistRememberedProfiles();
  }

  // =========================================
  // PERSISTIR LISTA LOCAL
  // =========================================

  persistRememberedProfiles() {
    try {
      localStorage.setItem(
        this.rememberedProfilesKey,
        JSON.stringify(this.rememberedProfiles)
      );
    } catch (error) {
      console.error('[AUTH] Error guardando perfiles recordados:', error);
    }
  }

  // =========================================
  // PREPARAR EVENTOS DEL SELECTOR
  // =========================================

  initProfileSelectorEvents() {
    document.getElementById('loginSelectedProfile')
      ?.addEventListener('click', () => {
        this.selectRememberedProfile(this.selectedRememberedProfile);
      });

    document.getElementById('loginChangeProfile')
      ?.addEventListener('click', () => {
        this.showRememberedProfileList();
      });

    document.getElementById('loginUseAnotherAccount')
      ?.addEventListener('click', () => {
        this.showManualLogin();
      });

    document.getElementById('rememberProfile')
      ?.addEventListener('change', () => {
        // La eliminación se realiza únicamente después
        // de una autenticación exitosa.
      });
    const backButton = document.getElementById('loginBackToProfiles');

    if (backButton) {
      backButton.addEventListener('click', () => {
        this.showRememberedProfileList();
      });
    }
  }

  // =========================================
  // EVENTOS DE RECUPERACIÓN DE CONTRASEÑA
  // =========================================

  initRecoveryEvents() {
    document.getElementById('forgotPasswordLink')
      ?.addEventListener('click', (e) => {
        e.preventDefault();
        this.openRecoveryView();
      });

    document.getElementById('recoveryBackToLogin')
      ?.addEventListener('click', () => {
        this.returnToLoginFromRecovery();
      });

    document.getElementById('recoveryBackToCode')
      ?.addEventListener('click', () => {
        this.showRecoveryStep('code');
      });

    document.getElementById('btnVerifyRecoveryCode')
      ?.addEventListener('click', () => {
        this.verifyRecoveryCode();
      });

    document.getElementById('btnCompleteRecovery')
      ?.addEventListener('click', () => {
        this.completePasswordRecovery();
      });

    document.getElementById('btnCopyRecoveryCode')
      ?.addEventListener('click', () => {
        this.copyNewRecoveryCode();
      });

    document.getElementById('btnRecoveryFinish')
      ?.addEventListener('click', () => {
        this.finishPasswordRecovery();
      });

    document.getElementById('recoveryCode')
      ?.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          this.verifyRecoveryCode();
        }
      });

    document.getElementById('recoveryConfirmPassword')
      ?.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          this.completePasswordRecovery();
        }
      });
  }

  // =========================================
  // ABRIR RECUPERACIÓN DE CONTRASEÑA
  // =========================================

  openRecoveryView() {
    let username = '';

    if (
      this.loginViewMode === 'password' &&
      this.selectedRememberedProfile
    ) {
      username = this.selectedRememberedProfile.username.trim();
    } else {
      username = document.getElementById('username')?.value.trim() || '';
    }

    // En el login manual, el identificador es obligatorio.
    if (!username) {
      document.getElementById('username')?.reportValidity();
      return;
    }

    this.recoveryReturnState = {
      mode: this.loginViewMode,
      username,
      rememberedProfile: this.selectedRememberedProfile
    };

    // Conservar el identificador durante toda la recuperación.
    this.recoveryUsername = username;

    // Limpiar los datos de una recuperación anterior.
    [
      'recoveryCode',
      'recoveryNewPassword',
      'recoveryConfirmPassword',
      'newRecoveryCode'
    ].forEach(id => {
      const field = document.getElementById(id);

      if (field) {
        field.value = '';
        field.textContent = '';
      }
    });

    this.clearRecoveryError();
    this.resetPasswordVisibility();

    // Ocultar el formulario completo, incluido el botón Ingresar.
    this.loginForm?.classList.add('hidden');

    // Entrar directamente a la validación del código.
    this.showRecoveryStep('code');
  }

  // =========================================
  // MOSTRAR PASO DE RECUPERACIÓN
  // =========================================

  showRecoveryStep(step) {
    const views = {
      code: 'recoveryCodeView',
      password: 'recoveryPasswordView',
      success: 'recoverySuccessView'
    };

    Object.values(views).forEach(id => {
      document.getElementById(id)?.classList.add('hidden');
    });

    const targetId = views[step];

    if (!targetId) return;

    document.getElementById(targetId)?.classList.remove('hidden');

    // Mostrar la cuenta que se está recuperando.
    document.querySelectorAll('.recovery-account-identifier').forEach(element => {
      element.textContent = this.recoveryUsername;
    });

    this.clearRecoveryError();

    if (step === 'code') {
      document.getElementById('recoveryCode')?.focus();
    } else if (step === 'password') {
      document.getElementById('recoveryNewPassword')?.focus();
    }
  }

  // =========================================
  // REGRESAR AL LOGIN
  // =========================================

  returnToLoginFromRecovery() {
    const previous = this.recoveryReturnState;

    // Volver a mostrar el formulario de inicio de sesión.
    this.loginForm?.classList.remove('hidden');

    // Ocultar todos los paneles de recuperación.
    [
      'recoveryCodeView',
      'recoveryPasswordView',
      'recoverySuccessView'
    ].forEach(id => {
      document.getElementById(id)?.classList.add('hidden');
    });

    this.clearRecoveryError();
    this.resetPasswordVisibility();

    // Limpiar el identificador interno de recuperación.
    this.recoveryUsername = '';

    if (!previous) {
      this.recoveryReturnState = null;
      this.showLoginView();
      return;
    }

    const usernameInput = document.getElementById('username');
    const passwordInput = document.getElementById('password');

    if (previous.mode === 'password' && previous.rememberedProfile) {
      // Regresar al campo de contraseña del perfil seleccionado.
      this.selectedRememberedProfile = previous.rememberedProfile;
      this.loginViewMode = 'password';

      if (usernameInput) {
        usernameInput.value = previous.username;
      }

      if (passwordInput) {
        passwordInput.value = '';
      }

      document.getElementById('loginProfileSelector')?.classList.add('hidden');
      document.getElementById('loginProfileList')?.classList.add('hidden');
      document.getElementById('loginCredentialsView')?.classList.remove('hidden');
      document.getElementById('loginUsernameGroup')?.classList.add('hidden');
      document.getElementById('loginPasswordGroup')?.classList.remove('hidden');
      document.getElementById('btnLogin')?.classList.remove('hidden');
      document.getElementById('loginBackToProfiles')?.classList.remove('hidden');

      const rememberCheckbox = document.getElementById('rememberProfile');
      if (rememberCheckbox) rememberCheckbox.checked = true;

      passwordInput?.focus();

    } else {
      // Regresar al login manual conservando el identificador.
      this.showManualLogin();

      if (usernameInput) {
        usernameInput.value = previous.username;
      }

      usernameInput?.focus();
    }

    this.recoveryReturnState = null;
  }

  // =========================================
  // LIMPIAR ERROR DE RECUPERACIÓN
  // =========================================

  clearRecoveryError() {
    const error = document.getElementById('recoveryErrorMsg');

    if (error) {
      error.textContent = '';
      error.classList.add('hidden');
    }
  }

  // =========================================
  // MOSTRAR ERROR DE RECUPERACIÓN
  // =========================================

  showRecoveryError(message) {
    const error = document.getElementById('recoveryErrorMsg');

    if (error) {
      error.textContent = message;
      error.classList.remove('hidden');
    }
  }

  // =========================================
  // VALIDAR CÓDIGO DE RECUPERACIÓN
  // =========================================

  async verifyRecoveryCode() {
    if (this.isRecoveringPassword) return;

    const username = this.recoveryUsername;
    const recoveryCode = document.getElementById('recoveryCode')?.value.trim() || '';

    const btn = document.getElementById('btnVerifyRecoveryCode');

    this.clearRecoveryError();

    if (!username) {
      this.showRecoveryError(
        'No se encontró el identificador de la cuenta. Regresa al inicio e inténtalo nuevamente.'
      );
      return;
    }

    if (!recoveryCode) {
      this.showRecoveryError('Ingresa tu código de recuperación.');
      document.getElementById('recoveryCode')?.focus();
      return;
    }

    this.isRecoveringPassword = true;

    if (btn) {
      btn.disabled = true;
      btn.textContent = 'Verificando...';
    }

    try {
      const result = await window.electronAPI.verifyRecoveryCode({
        username,
        recoveryCode
      });

      if (!result?.success) {
        this.showRecoveryError(
          result?.error || 'El código no es válido o ya no está disponible.'
        );
        return;
      }

      this.showRecoveryStep('password');

    } catch (error) {
      console.error('[AUTH] Error validando código de recuperación:', error);

      this.showRecoveryError(
        'No fue posible validar el código. Inténtalo nuevamente.'
      );

    } finally {
      this.isRecoveringPassword = false;

      if (btn) {
        btn.disabled = false;
        btn.textContent = 'Verificar código';
      }
    }
  }

  // =========================================
  // COMPLETAR RECUPERACIÓN DE CONTRASEÑA
  // =========================================

  async completePasswordRecovery() {
    if (this.isRecoveringPassword) return;

    const passwordInput = document.getElementById('recoveryNewPassword');
    const confirmInput = document.getElementById('recoveryConfirmPassword');
    const btn = document.getElementById('btnCompleteRecovery');

    const newPassword = passwordInput?.value || '';
    const confirmPassword = confirmInput?.value || '';

    this.clearRecoveryError();

    if (newPassword.length < 10 || newPassword.length > 128) {
      this.showRecoveryError(
        'La contraseña debe contener entre 10 y 128 caracteres.'
      );
      passwordInput?.focus();
      return;
    }

    if (confirmPassword.length < 10 || confirmPassword.length > 128) {
      this.showRecoveryError(
        'La confirmación debe contener entre 10 y 128 caracteres.'
      );
      confirmInput?.focus();
      return;
    }

    if (newPassword !== confirmPassword) {
      this.showRecoveryError('Las contraseñas no coinciden.');
      confirmInput?.focus();
      return;
    }

    this.isRecoveringPassword = true;

    if (btn) {
      btn.disabled = true;
      btn.textContent = 'Actualizando contraseña...';
    }

    try {
      const result = await window.electronAPI.completePasswordRecovery({
        newPassword
      });

      if (!result?.success) {
        this.showRecoveryError(
          result?.error || 'No fue posible completar la recuperación.'
        );
        return;
      }

      // Limpiar los campos de contraseña.
      if (passwordInput) passwordInput.value = '';
      if (confirmInput) confirmInput.value = '';

      // Mostrar el nuevo código personal.
      const recoveryCode = document.getElementById('newRecoveryCode');

      if (recoveryCode) {
        recoveryCode.textContent = result.recoveryCode || '';
      }

      if (!result.recoveryCode) {
        this.showRecoveryError(
          'La contraseña se actualizó, pero no se recibió el nuevo código de recuperación. Contacta al administrador del sistema.'
        );
        return;
      }

      this.showRecoveryStep('success');

    } catch (error) {
      console.error('[AUTH] Error completando recuperación:', error);

      this.showRecoveryError(
        'Ocurrió un error al actualizar la contraseña.'
      );

    } finally {
      this.isRecoveringPassword = false;

      if (btn) {
        btn.disabled = false;
        btn.textContent = 'Actualizar contraseña';
      }
    }
  }

  // =========================================
  // COPIAR NUEVO CÓDIGO DE RECUPERACIÓN
  // =========================================

  async copyNewRecoveryCode() {
    const code = document.getElementById('newRecoveryCode')?.textContent.trim();

    if (!code) {
      Toast.warning('No hay un código de recuperación disponible.', 3000);
      return;
    }

    try {
      await navigator.clipboard.writeText(code);

      Toast.success('Código de recuperación copiado.', 3000);

    } catch (error) {
      console.error('[AUTH] No fue posible copiar el código:', error);

      Toast.error(
        'No se pudo copiar el código de recuperación.',
        4000
      );
    }
  }

  // =========================================
  // FINALIZAR RECUPERACIÓN
  // =========================================

  finishPasswordRecovery() {
    this.recoveryReturnState = null;
    this.recoveryUsername = '';
    this.isRecoveringPassword = false;

    // Limpiar información sensible del proceso.
    [
      'recoveryCode',
      'recoveryNewPassword',
      'recoveryConfirmPassword',
      'newRecoveryCode'
    ].forEach(id => {
      const field = document.getElementById(id);

      if (field) {
        field.value = '';
        field.textContent = '';
      }
    });

    this.resetPasswordVisibility();

    // Ocultar los paneles de recuperación.
    [
      'recoveryCodeView',
      'recoveryPasswordView',
      'recoverySuccessView'
    ].forEach(id => {
      document.getElementById(id)?.classList.add('hidden');
    });

    // Regresar al inicio de sesión sin dejar mensajes de error.
    this.showLoginView();

    // Confirmación temporal mediante el sistema de notificaciones.
    Toast.success(
      'Contraseña actualizada. Ya puedes iniciar sesión.',
      3000
    );
  }

  // =========================================
  // RENDERIZAR PERFILES RECORDADOS
  // =========================================

  renderRememberedProfiles() {
    const selector = document.getElementById('loginProfileSelector');
    const credentials = document.getElementById('loginCredentialsView');
    const profileList = document.getElementById('loginProfileList');
    const submitButton = document.getElementById('btnLogin');

    if (!selector || !credentials || !submitButton) return;

    // Invalidar cualquier transición anterior.
    this.loginTransitionId++;

    // Limpiar animaciones pendientes.
    [selector, credentials, profileList].forEach(element => {
      if (!element) return;

      element.classList.remove(
        'login-sweep-in',
        'login-sweep-out'
      );

      element.onanimationend = null;
    });

    // No hay perfiles recordados.
    if (this.rememberedProfiles.length === 0) {
      this.selectedRememberedProfile = null;
      this.showManualLogin();
      return;
    }

    // Seleccionar el primer perfil.
    this.selectedRememberedProfile = this.rememberedProfiles[0];

    const name = document.getElementById('loginProfileName');
    const username = document.getElementById('loginProfileUsername');

    if (name) {
      name.textContent = this.selectedRememberedProfile.nombre;
    }

    if (username) {
      username.textContent = this.selectedRememberedProfile.username;
    }

    this.loginViewMode = 'profiles';

    // Restablecer completamente las vistas.
    selector.classList.remove('hidden');
    credentials.classList.add('hidden');

    profileList?.classList.add('hidden');
    submitButton.classList.add('hidden');

    // Restablecer campos.
    const usernameInput = document.getElementById('username');
    const passwordInput = document.getElementById('password');
    const rememberCheckbox = document.getElementById('rememberProfile');

    if (usernameInput) {
      usernameInput.value = this.selectedRememberedProfile.username;
    }

    if (passwordInput) {
      passwordInput.value = '';
    }

    if (rememberCheckbox) {
      rememberCheckbox.checked = true;
    }

    // Restablecer visibilidad de contraseña.
    this.resetPasswordVisibility();
  }

  // =========================================
  // SELECCIONAR PERFIL
  // =========================================

  selectRememberedProfile(profile) {
    if (!profile) return;

    const previousMode = this.loginViewMode;

    this.selectedRememberedProfile = profile;
    this.loginViewMode = 'password';

    const usernameInput = document.getElementById('username');
    const passwordInput = document.getElementById('password');

    const selector = document.getElementById('loginProfileSelector');
    const credentials = document.getElementById('loginCredentialsView');
    const usernameGroup = document.getElementById('loginUsernameGroup');
    const passwordGroup = document.getElementById('loginPasswordGroup');
    const submitButton = document.getElementById('btnLogin');
    const backButton = document.getElementById('loginBackToProfiles');

    if (backButton) {
      backButton.classList.remove('hidden');
    }

    if (usernameInput) {
      usernameInput.value = profile.username;
    }

    if (passwordInput) {
      passwordInput.value = '';
    }

    this.animateLoginTransition(
      previousMode === 'list'
        ? document.getElementById('loginProfileList')
        : document.getElementById('loginProfileSelector'),
      document.getElementById('loginCredentialsView')
    );
    usernameGroup?.classList.add('hidden');
    passwordGroup?.classList.remove('hidden');
    submitButton?.classList.remove('hidden');

    const rememberCheckbox = document.getElementById('rememberProfile');

    if (rememberCheckbox) {
      rememberCheckbox.checked = true;
    }

    this.clearLoginCountdown();
    this.resetPasswordVisibility();

    passwordInput?.focus();
  }

  // =========================================
  // MOSTRAR LISTA DE PERFILES
  // =========================================

  showRememberedProfileList() {
    const previousMode = this.loginViewMode;
    this.loginViewMode = 'list';

    const selector = document.getElementById('loginProfileSelector');
    const list = document.getElementById('loginProfileList');
    const credentials = document.getElementById('loginCredentialsView');
    const submitButton = document.getElementById('btnLogin');
    const items = document.getElementById('loginProfileItems');
    const backButton = document.getElementById('loginBackToProfiles');

    backButton?.classList.add('hidden');
    submitButton?.classList.add('hidden');

    const passwordInput = document.getElementById('password');

    if (passwordInput) {
      passwordInput.value = '';
    }

    this.resetPasswordVisibility();

    const outgoing = previousMode === 'password'
      ? credentials
      : selector;

    this.animateLoginTransition(outgoing, list);

    if (!items) return;

    items.replaceChildren();

    this.rememberedProfiles.forEach(profile => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'login-profile-option';

      const avatar = document.createElement('span');
      avatar.className = 'login-profile-avatar';
      avatar.innerHTML = '<i class="fa-solid fa-user"></i>';

      const details = document.createElement('span');
      details.className = 'login-profile-details';

      const name = document.createElement('strong');
      name.textContent = profile.nombre;

      const username = document.createElement('small');
      username.textContent = profile.username;

      details.append(name, username);
      button.append(avatar, details);

      button.addEventListener('click', () => {
        this.selectRememberedProfile(profile);
      });

      items.appendChild(button);
    });
  }

  // =========================================
  // USAR OTRA CUENTA
  // =========================================

  showManualLogin() {
    this.loginViewMode = 'login';
    this.selectedRememberedProfile = null;

    document.getElementById('loginProfileSelector')?.classList.add('hidden');
    document.getElementById('loginProfileList')?.classList.add('hidden');

    document.getElementById('loginCredentialsView')?.classList.remove('hidden');
    document.getElementById('loginUsernameGroup')?.classList.remove('hidden');
    document.getElementById('loginPasswordGroup')?.classList.remove('hidden');
    document.getElementById('btnLogin')?.classList.remove('hidden');

    const usernameInput = document.getElementById('username');
    const passwordInput = document.getElementById('password');
    const rememberCheckbox = document.getElementById('rememberProfile');
    const backButton = document.getElementById('loginBackToProfiles');

    if (backButton) {
      backButton.classList.add('hidden');
    }

    if (usernameInput) {
      usernameInput.value = '';
    }

    if (passwordInput) {
      passwordInput.value = '';
    }

    if (rememberCheckbox) {
      rememberCheckbox.checked = false;
    }

    this.resetPasswordVisibility();
    usernameInput?.focus();
  }

  // =========================================
  // 2. INICIAR SESIÓN
  // =========================================

  async handleLogin(e) {
    e.preventDefault();

    if (this.isAuthenticating) return;

    const username = document.getElementById('username')?.value || '';
    const password = document.getElementById('password')?.value || '';

    const btn = document.getElementById('btnLogin');
    const errorMsg = document.getElementById('errorMsg');

    // Si existe un bloqueo para este identificador, no enviar la solicitud.
    if (this.isLoginLockedFor(username)) return;

    // Si cambió el identificador, dejar de mostrar el contador anterior.
    if (
      this.loginLockInterval &&
      this.loginLockedUsername !== username.trim().toLowerCase()
    ) {
      this.clearLoginCountdown();
    }

    this.isAuthenticating = true;

    this.showLoading(
      'Verificando credenciales...',
      'Validando acceso al sistema'
    );

    if (btn) {
      btn.disabled = true;
      btn.innerText = 'Verificando...';
    }

    if (errorMsg) {
      errorMsg.classList.add('hidden');
      errorMsg.innerText = '';
    }

    try {
      const result = await window.electronAPI.loginUser({
        username,
        password
      });

      this.hideLoading();

      if (result?.success && result.user) {
        this.clearLoginCountdown();
        this.currentUser = result.user;

        const passwordInput = document.getElementById('password');
        const rememberCheckbox = document.getElementById('rememberProfile');

        const rememberProfile = rememberCheckbox?.checked === true;

        if (rememberProfile) {
          this.saveRememberedProfile(
            username,
            result.user.nombre
          );
        } else {
          this.removeRememberedProfile(username);
        }

        if (passwordInput) {
          passwordInput.value = '';
        }

        this.switchToDashboard({
          notify: true,
          restore: false
        });

      } else if (
        result?.locked &&
        Number(result.remainingSeconds) > 0
      ) {
        this.startLoginCountdown(
          result.error || 'Demasiados intentos.',
          result.remainingSeconds,
          username
        );

      } else {
        this.showLoginError(
          result?.error || 'No fue posible iniciar sesión.'
        );
      }

    } catch (error) {
      console.error('[AUTH] Error durante el login:', error);

      this.hideLoading();

      this.showLoginError(
        'Error de comunicación con el sistema.'
      );

    } finally {
      this.isAuthenticating = false;

      if (this.viewLogin && !this.viewLogin.classList.contains('hidden')) {
        if (btn && !this.isLoginLockedFor(username)) {
          btn.disabled = false;
          btn.innerText = 'Ingresar';
        }
      }
    }
  }
  // =========================================
  // VALIDACIÓN VISUAL DE CONTRASEÑAS
  // =========================================

  initPasswordValidation() {
    this.setupPassword = document.getElementById('setupPassword');
    this.setupConfirmPassword = document.getElementById('setupConfirmPassword');

    this.passwordRules = document.getElementById('setupPasswordRules');
    this.confirmPasswordRules = document.getElementById('setupConfirmPasswordRules');

    if (!this.setupPassword || !this.setupConfirmPassword) return;

    // Mostrar requisitos al enfocar cada campo.
    this.setupPassword.addEventListener('focus', () => {
      this.passwordRules?.classList.remove('hidden');
      this.confirmPasswordRules?.classList.add('hidden');
      this.updatePasswordValidation();
    });

    this.setupConfirmPassword.addEventListener('focus', () => {
      this.passwordRules?.classList.add('hidden');
      this.confirmPasswordRules?.classList.remove('hidden');
      this.updatePasswordValidation();
    });

    // Ocultar la lista al abandonar el campo.
    this.setupPassword.addEventListener('blur', () => {
      this.passwordRules?.classList.add('hidden');
    });

    this.setupConfirmPassword.addEventListener('blur', () => {
      this.confirmPasswordRules?.classList.add('hidden');
    });

    // Actualizar ambas validaciones al escribir.
    this.setupPassword.addEventListener('input', () => {
      this.updatePasswordValidation();
    });

    this.setupConfirmPassword.addEventListener('input', () => {
      this.updatePasswordValidation();
    });

    // Alternar visibilidad de cada contraseña.
    document.querySelectorAll('.password-toggle[data-password-target]').forEach(button => {
      // Evita que el clic quite el foco del campo.
      button.addEventListener('mousedown', (e) => {
        e.preventDefault();
      });

      button.addEventListener('click', () => {
        const targetId = button.dataset.passwordTarget;
        const input = document.getElementById(targetId);
        const icon = button.querySelector('i');

        if (!input || !icon) return;

        const showingPassword = input.type === 'text';

        input.type = showingPassword ? 'password' : 'text';

        icon.classList.toggle('fa-eye', showingPassword);
        icon.classList.toggle('fa-eye-slash', !showingPassword);

        button.setAttribute(
          'aria-label',
          showingPassword ? 'Mostrar contraseña' : 'Ocultar contraseña'
        );

        button.title = showingPassword
          ? 'Mostrar contraseña'
          : 'Ocultar contraseña';
      });
    });

    this.updatePasswordValidation();
  }

  // =========================================
  // ACTUALIZAR REQUISITOS
  // =========================================

  updatePasswordValidation() {
    if (!this.setupPassword || !this.setupConfirmPassword) return;

    const password = this.setupPassword.value;
    const confirmation = this.setupConfirmPassword.value;

    const passwordLengthValid = password.length >= 10;
    const confirmationLengthValid = confirmation.length >= 10;
    const passwordsMatch = password.length > 0 && password === confirmation;

    this.setPasswordRule(
      'password-length',
      passwordLengthValid
    );

    this.setPasswordRule(
      'confirm-length',
      confirmationLengthValid
    );

    this.setPasswordRule(
      'password-match',
      passwordsMatch
    );
  }

  // =========================================
  // CAMBIAR ESTADO DE UN REQUISITO
  // =========================================

  setPasswordRule(ruleName, isValid) {
    const rule = document.querySelector(`[data-rule="${ruleName}"]`);

    if (!rule) return;

    const icon = rule.querySelector('i');

    rule.classList.toggle('valid', isValid);

    if (icon) {
      icon.classList.toggle('fa-circle', !isValid);
      icon.classList.toggle('fa-circle-check', isValid);
    }
  }
  // =========================================
  // REGISTRO INICIAL
  // =========================================

  async handleInitialSetup(e) {
    e.preventDefault();

    if (this.isCreatingInitialUser) return;

    const username = document.getElementById('setupUsername')?.value;
    const nombreCompleto = document.getElementById('setupNombre')?.value;
    const rol = document.getElementById('setupRol')?.value;
    const password = document.getElementById('setupPassword')?.value;
    const confirmPassword = document.getElementById('setupConfirmPassword')?.value;

    const btn = document.getElementById('btnSetup');
    const errorMsg = document.getElementById('setupErrorMsg');

    if (errorMsg) {
      errorMsg.classList.add('hidden');
      errorMsg.innerText = '';
    }
    if (password.length < 10 || password.length > 128) {
      this.showSetupError(
        'La contraseña debe contener minimo 10 caracteres.'
      );
      return;
    }

    if (confirmPassword.length < 10 || confirmPassword.length > 128) {
      this.showSetupError(
        'La confirmación debe contener minimo 10 caracteres.'
      );
      return;
    }

    if (password !== confirmPassword) {
      this.showSetupError('Las contraseñas no coinciden.');
      return;
    }

    this.isCreatingInitialUser = true;
    this.resetPasswordVisibility();

    if (btn) {
      btn.disabled = true;
      btn.innerText = 'Creando cuenta...';
    }

    this.showLoading(
      'Configurando Ges-TAO...',
      'Creando la cuenta del administrador inicial'
    );

    try {
      const result = await window.electronAPI.createInitialUser({
        username,
        nombreCompleto,
        rol,
        password
      });

      this.hideLoading();

      if (!result?.success || !result.user) {
        this.showSetupError(
          result?.error || 'No fue posible crear la cuenta.'
        );
        return;
      }

      this.currentUser = result.user;

      // Limpiar las contraseñas del formulario.
      if (this.setupForm) {
        this.setupForm.reset();
      }

      console.log('[AUTH] Cuenta inicial creada correctamente.');

      // La sesión ya fue creada por AuthManager.
      this.switchToDashboard({
        notify: true,
        restore: false
      });

    } catch (error) {
      console.error('[AUTH] Error creando cuenta inicial:', error);

      this.hideLoading();

      this.showSetupError(
        'Ocurrió un error al configurar la cuenta inicial.'
      );

    } finally {
      this.isCreatingInitialUser = false;

      if (this.viewSetup && !this.viewSetup.classList.contains('hidden')) {
        if (btn) {
          btn.disabled = false;
          btn.innerText = 'Crear cuenta e ingresar';
        }
      }
    }
  }

  // =========================================
  // MOSTRAR ERROR DE REGISTRO
  // =========================================

  showSetupError(message) {
    const errorMsg = document.getElementById('setupErrorMsg');

    if (errorMsg) {
      errorMsg.innerText = message;
      errorMsg.classList.remove('hidden');
    }
  }

  // =========================================
  // MOSTRAR CONFIGURACIÓN INICIAL
  // =========================================

  showSetupView() {
    if (this.viewLogin) {
      this.viewLogin.classList.add('hidden');
    }

    if (this.viewDashboard) {
      this.viewDashboard.classList.add('hidden');
    }

    if (this.viewSetup) {
      this.viewSetup.classList.remove('hidden');
    }

    if (this.setupForm) {
      this.setupForm.reset();
      this.resetPasswordVisibility();
    }

    const errorMsg = document.getElementById('setupErrorMsg');

    if (errorMsg) {
      errorMsg.classList.add('hidden');
      errorMsg.innerText = '';
    }
  }

  // =========================================
  // 3. CAMBIAR A DASHBOARD
  // =========================================

  switchToDashboard({ notify = true, restore = false } = {}) {
    if (this.viewLogin) {
      this.viewLogin.classList.add('hidden');
    }

    if (this.viewSetup) {
      this.viewSetup.classList.add('hidden');
    }

    if (this.viewDashboard) {
      this.viewDashboard.classList.remove('hidden');

      setTimeout(() => {
        if (!this.currentUser) return;

        this.updateUserInfo();

        // Restauración de sesión existente:
        // entrar directamente al inicio sin bienvenida.
        if (restore) {
          if (typeof window.navigate === 'function') {
            window.navigate('home');
          }
          return;
        }

        // Inicio de sesión nuevo.
        if (notify) {
          if (CONFIG.SHOW_WELCOME_CURTAIN) {
            this.showWelcomeCurtain();
          } else if (window.onLoginSuccess) {
            window.onLoginSuccess();
          }
        }

      }, 150);
    }
  }

  // =========================================
  // 4. CORTINA DE BIENVENIDA
  // =========================================

  showWelcomeCurtain() {
    if (this.welcomeCurtain) {
      this.welcomeCurtain.destroy();
    }

    this.welcomeCurtain = new WelcomeCurtain({
      enabled: true,
      autoDismiss: false,

      onDismiss: () => {
        console.log('[AUTH] Cortina de bienvenida cerrada.');

        this.welcomeCurtain = null;

        if (window.onLoginSuccess) {
          window.onLoginSuccess();
        }
      }
    });

    this.welcomeCurtain.show();
  }

  // =========================================
  // 5. ACTUALIZAR INFORMACIÓN DEL USUARIO
  // =========================================

  updateUserInfo() {
    if (!this.currentUser) return;

    const fields = [
      {
        id: 'userNameDisplay',
        val: this.currentUser.nombre
      },
      {
        id: 'userRoleDisplay',
        val: this.currentUser.rol || 'Administrador'
      },
      {
        id: 'dropUserName',
        val: this.currentUser.nombre
      },
      {
        id: 'dropUserRole',
        val: this.currentUser.rol || 'Administrador'
      }
    ];

    fields.forEach(field => {
      const el = document.getElementById(field.id);

      if (el) {
        el.innerText = field.val || '';
      }
    });

    // No guardar la sesión en sessionStorage.
    // El proceso principal conserva la sesión real.
  }

  // =========================================
  // 6. CERRAR SESIÓN
  // =========================================

  async logout() {
    if (this.welcomeCurtain) {
      this.welcomeCurtain.destroy();
      this.welcomeCurtain = null;
    }

    try {
      const result = await window.electronAPI.logoutUser();

      if (!result?.success) {
        throw new Error(
          result?.error || 'No fue posible cerrar la sesión.'
        );
      }

      this.currentUser = null;

      this.showLoginView();

      console.log('[AUTH] Sesión cerrada correctamente.');

    } catch (error) {
      console.error('[AUTH] Error cerrando sesión:', error);

      // No ocultar el dashboard si no se pudo invalidar
      // la sesión en el proceso principal.
      const errorMsg = document.getElementById('errorMsg');

      if (errorMsg) {
        errorMsg.innerText = 'No fue posible cerrar la sesión. Inténtalo nuevamente.';
        errorMsg.classList.remove('hidden');
      }
    }
  }

  // =========================================
  // 7. MOSTRAR LOGIN
  // =========================================

  showLoginView() {
    this.clearLoginCountdown();
    this.loginForm?.classList.remove('hidden');
    if (this.viewSetup) {
      this.viewSetup.classList.add('hidden');
    }
    if (this.viewDashboard) {
      this.viewDashboard.classList.add('hidden');
    }
    if (this.viewLogin) {
      this.viewLogin.classList.remove('hidden');
    }
    if (this.loginForm) {
      this.loginForm.reset();
    }
    this.resetPasswordVisibility();
    this.renderRememberedProfiles();

    const errorMsg = document.getElementById('errorMsg');
    const btn = document.getElementById('btnLogin');

    if (errorMsg) {
      errorMsg.classList.add('hidden');
      errorMsg.innerText = '';
    }

    if (btn) {
      btn.disabled = false;
      btn.innerText = 'Ingresar';
    }

    // Ocultar menú de perfil.
    const dropdown = document.getElementById('profile-dropdown');

    if (dropdown) {
      dropdown.classList.add('hidden');
    }
  }
  resetPasswordVisibility() {
    document.querySelectorAll('.password-toggle[data-password-target]').forEach(button => {
      const input = document.getElementById(button.dataset.passwordTarget);
      const icon = button.querySelector('i');

      if (!input || !icon) return;

      input.type = 'password';

      icon.classList.remove('fa-eye-slash');
      icon.classList.add('fa-eye');

      button.setAttribute('aria-label', 'Mostrar contraseña');
      button.title = 'Mostrar contraseña';
    });

    this.passwordRules?.classList.add('hidden');
    this.confirmPasswordRules?.classList.add('hidden');

    this.updatePasswordValidation();
  }

  // =========================================
  // CONTADOR DE BLOQUEO DE LOGIN
  // =========================================

  isLoginLockedFor(username) {
    return (
      this.loginLockInterval !== null &&
      this.loginLockUntil > Date.now() &&
      this.loginLockedUsername === username.trim().toLowerCase()
    );
  }

  clearLoginCountdown() {
    if (this.loginLockInterval) {
      clearInterval(this.loginLockInterval);
      this.loginLockInterval = null;
    }

    this.loginLockUntil = 0;
    this.loginLockedUsername = null;

    const btn = document.getElementById('btnLogin');

    if (btn && this.viewLogin && !this.viewLogin.classList.contains('hidden')) {
      btn.disabled = false;
      btn.innerText = 'Ingresar';
    }
  }

  startLoginCountdown(message, seconds, username) {
    this.clearLoginCountdown();

    const errorMsg = document.getElementById('errorMsg');
    const btn = document.getElementById('btnLogin');

    const duration = Math.max(1, Math.ceil(Number(seconds)));

    this.loginLockUntil = Date.now() + duration * 1000;
    this.loginLockedUsername = username.trim().toLowerCase();

    // El mensaje permanece independiente del contador.
    if (errorMsg) {
      errorMsg.textContent =
        'Credenciales incorrectas. Espera un tiempo para volver a intentar.';
      errorMsg.classList.remove('hidden');
    }

    if (btn) {
      btn.disabled = true;
    }

    const updateCountdown = () => {
      const remaining = Math.max(
        0,
        Math.ceil((this.loginLockUntil - Date.now()) / 1000)
      );

      const minutes = Math.floor(remaining / 60);
      const secondsLeft = remaining % 60;

      const formattedTime = [
        String(minutes).padStart(2, '0'),
        String(secondsLeft).padStart(2, '0')
      ].join(':');

      if (btn) {
        btn.disabled = remaining > 0;
        btn.innerText = remaining > 0
          ? `Reintentar en ${formattedTime}`
          : 'Ingresar';
      }

      if (remaining <= 0) {
        this.clearLoginCountdown();

        if (errorMsg) {
          errorMsg.textContent = '';
          errorMsg.classList.add('hidden');
        }
      }
    };

    updateCountdown();

    this.loginLockInterval = setInterval(updateCountdown, 250);
  }
  // =========================================
  // 8. MOSTRAR ERROR DE LOGIN
  // =========================================

  showLoginError(message) {
    const errorMsg = document.getElementById('errorMsg');

    if (errorMsg) {
      errorMsg.innerText = message;
      errorMsg.classList.remove('hidden');
    }
  }

  // =========================================
  // 9. LOADER
  // =========================================

  showLoading(message, subMessage = 'Procesando...') {
    if (this.loaderElement) {
      this.loaderElement.remove();
    }

    this.loaderElement = document.createElement('div');

    this.loaderElement.className = 'loading-overlay fade-in-up';

    this.loaderElement.innerHTML = `
      <div class="spinner"></div>
      <div class="loading-text">${message}</div>
      ${subMessage ? `<div class="loading-subtext">${subMessage}</div>` : ''}
    `;

    document.body.appendChild(this.loaderElement);
  }

  hideLoading() {
    if (this.loaderElement) {
      this.loaderElement.classList.add('hidden');

      setTimeout(() => {
        if (this.loaderElement) {
          this.loaderElement.remove();
          this.loaderElement = null;
        }
      }, 300);
    }
  }
  // =========================================
  // TRANSICIÓN ENTRE VISTAS DEL LOGIN
  // =========================================

  animateLoginTransition(outgoing, incoming) {
    if (!outgoing || !incoming || outgoing === incoming) return;

    const transitionId = ++this.loginTransitionId;

    // Cancelar animaciones anteriores de estos elementos.
    [outgoing, incoming].forEach(element => {
      element.classList.remove(
        'login-sweep-in',
        'login-sweep-out'
      );

      element.onanimationend = null;
    });

    // Preparar los elementos.
    outgoing.classList.remove('hidden');
    incoming.classList.remove('hidden');

    // Reiniciar el ciclo de animación.
    void incoming.offsetWidth;

    outgoing.classList.add('login-sweep-out');
    incoming.classList.add('login-sweep-in');

    // Finalizar salida.
    outgoing.onanimationend = (event) => {
      if (event.target !== outgoing) return;
      if (transitionId !== this.loginTransitionId) return;

      outgoing.classList.add('hidden');
      outgoing.classList.remove('login-sweep-out');
      outgoing.onanimationend = null;
    };

    // Finalizar entrada.
    incoming.onanimationend = (event) => {
      if (event.target !== incoming) return;
      if (transitionId !== this.loginTransitionId) return;

      incoming.classList.remove('login-sweep-in');
      incoming.onanimationend = null;
    };
  }
}
