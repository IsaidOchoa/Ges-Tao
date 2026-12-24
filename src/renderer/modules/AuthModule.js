
// src/renderer/modules/AuthModule.js

import { WelcomeCurtain } from '../components/WelcomeCurtain.js';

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
    this.initPasswordValidation();

    if (this.loginForm) {
      this.loginForm.addEventListener('submit', (e) => {
        this.handleLogin(e);
      });
    }

    if (this.setupForm) {
      this.setupForm.addEventListener('submit', (e) => {
        this.handleInitialSetup(e);
      });
    }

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
        if (passwordInput) passwordInput.value = '';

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
}
