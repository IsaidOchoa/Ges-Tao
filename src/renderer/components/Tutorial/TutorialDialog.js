
import './TutorialDialog.css';

export class TutorialDialog {
  constructor(options = {}) {
    this.sprites = options.sprites || {};

    this.onNext = options.onNext || null;
    this.onClose = options.onClose || null;

    this.charDelay = options.charDelay ?? 28;

    this.element = null;
    this.image = null;
    this.placeholder = null;
    this.message = null;
    this.speaker = null;
    this.prompt = null;
    this.nextLabel = null;

    this.currentSprite = null;
    this.spriteRequest = 0;

    this.fullText = '';
    this.characters = [];
    this.characterIndex = 0;

    this.isTyping = false;
    this.typeTimer = null;
    this.closing = false;
  }

  // =========================================
  // CREAR INTERFAZ
  // =========================================

  show() {
    if (this.element) return;

    this.closing = false;

    this.element = document.createElement('div');
    this.element.className = 'tutorial-dialog-overlay';

    this.element.innerHTML = `
      <div class="tutorial-dialog-backdrop"></div>

      <section
        class="tutorial-dialog-panel"
        role="dialog"
        aria-modal="false"
        aria-label="Tutorial guiado de Gestao"
      >

        <!-- Botón para salir -->
        <button
          type="button"
          class="tutorial-dialog-exit"
          title="Salir del tutorial"
          aria-label="Salir del tutorial"
        >
          <i class="fa-solid fa-xmark"></i>
        </button>

        <!-- Personaje -->
        <div class="tutorial-character-area">

          <img
            class="tutorial-character-image"
            alt="Personaje guía de Gestao"
            hidden
          >

          <div class="tutorial-character-placeholder">
            <i class="fa-solid fa-face-smile"></i>
          </div>

        </div>

        <!-- Diálogo -->
        <div class="tutorial-dialog-content">

          <div class="tutorial-dialog-speaker"></div>

          <div
            class="tutorial-dialog-message"
            aria-live="polite"
          ></div>

          <div class="tutorial-dialog-footer">

            <span class="tutorial-dialog-prompt">
              Leyendo mensaje...
            </span>

            <button
              type="button"
              class="tutorial-dialog-next"
            >
              <span>Continuar</span>
              <i class="fa-solid fa-chevron-right"></i>
            </button>

          </div>

        </div>

      </section>
    `;

    document.body.appendChild(this.element);

    this.image = this.element.querySelector(
      '.tutorial-character-image'
    );

    this.placeholder = this.element.querySelector(
      '.tutorial-character-placeholder'
    );

    this.message = this.element.querySelector(
      '.tutorial-dialog-message'
    );

    this.speaker = this.element.querySelector(
      '.tutorial-dialog-speaker'
    );

    this.prompt = this.element.querySelector(
      '.tutorial-dialog-prompt'
    );

    this.nextLabel = this.element.querySelector(
      '.tutorial-dialog-next span'
    );

    const panel = this.element.querySelector(
      '.tutorial-dialog-panel'
    );

    const btnExit = this.element.querySelector(
      '.tutorial-dialog-exit'
    );

    // El panel completo permite acelerar o avanzar.
    panel.addEventListener('click', event => {
      if (event.target.closest('.tutorial-dialog-exit')) return;

      this.advance();
    });

    // Salir del tutorial.
    btnExit.addEventListener('click', event => {
      event.stopPropagation();

      if (this.onClose) {
        this.onClose();
      }
    });

    requestAnimationFrame(() => {
      this.element?.classList.add('visible');
    });
  }

  // =========================================
  // CONFIGURAR SPRITES
  // =========================================

  setSprites(sprites = {}) {
    this.sprites = {
      ...this.sprites,
      ...sprites
    };

    if (this.currentSprite) {
      this.setSprite(this.currentSprite, true);
    }
  }

  setSprite(spriteKey, force = false) {

    // Evitar recargar la misma imagen entre diálogos.
    if (
      !force &&
      this.currentSprite === spriteKey
    ) {
      return;
    }

    this.currentSprite = spriteKey;

    const source = this.sprites[spriteKey];

    const requestId = ++this.spriteRequest;

    if (!source) {
      this.image.hidden = true;
      this.placeholder.hidden = false;
      this.image.classList.remove('is-loading');
      return;
    }

    this.image.classList.add('is-loading');

    this.image.onload = () => {
      if (requestId !== this.spriteRequest) return;

      this.image.hidden = false;
      this.placeholder.hidden = true;

      requestAnimationFrame(() => {
        this.image.classList.remove('is-loading');
      });
    };

    this.image.onerror = () => {
      if (requestId !== this.spriteRequest) return;

      console.error(
        `[TutorialDialog] No se pudo cargar el sprite: ${spriteKey}`
      );

      this.image.hidden = true;
      this.placeholder.hidden = false;
      this.image.classList.remove('is-loading');
    };

    this.image.src = source;
  }

  // =========================================
  // MOSTRAR DIÁLOGO
  // =========================================

  setDialogue(dialogue) {
    if (!this.element || this.closing) return;

    this.clearTyping();

    const {
      text,
      sprite,
      speaker = 'Gestao',
      nextLabel = 'Continuar'
    } = dialogue;

    // Cambiar expresión cuando corresponda.
    // Si la clave se repite, la imagen permanece.
    this.setSprite(sprite);

    this.speaker.textContent = speaker;
    this.nextLabel.textContent = nextLabel;

    this.fullText = String(text || '');
    this.characters = Array.from(this.fullText);

    this.characterIndex = 0;
    this.message.textContent = '';

    this.isTyping = true;

    this.prompt.textContent = 'Leyendo mensaje...';

    this.writeNextCharacter();
  }

  // =========================================
  // EFECTO DE ESCRITURA
  // =========================================

  writeNextCharacter() {
    if (!this.isTyping || this.closing) return;

    if (this.characterIndex >= this.characters.length) {
      this.finishTyping();
      return;
    }

    this.message.textContent +=
      this.characters[this.characterIndex];

    this.characterIndex++;

    this.typeTimer = setTimeout(
      () => this.writeNextCharacter(),
      this.charDelay
    );
  }

  finishTyping() {
    this.clearTyping();

    this.message.textContent = this.fullText;
    this.characterIndex = this.characters.length;

    this.isTyping = false;

    this.prompt.textContent = 'Pulsa para continuar';
  }

  clearTyping() {
    if (this.typeTimer) {
      clearTimeout(this.typeTimer);
      this.typeTimer = null;
    }
  }

  // =========================================
  // AVANZAR DIÁLOGO
  // =========================================

  advance() {
    if (this.closing) return;

    // Primer clic: terminar de escribir.
    if (this.isTyping) {
      this.finishTyping();
      return;
    }

    // Segundo clic: avanzar al siguiente diálogo.
    if (this.onNext) {
      this.onNext();
    }
  }

  // =========================================
  // CERRAR
  // =========================================

  close() {
    if (!this.element || this.closing) return;

    this.closing = true;

    this.clearTyping();

    this.element.classList.remove('visible');

    setTimeout(() => {
      this.element?.remove();

      this.element = null;
      this.image = null;
      this.message = null;
      this.currentSprite = null;
      this.closing = false;

    }, 250);
  }

  // Destrucción inmediata.
  destroy() {
    this.clearTyping();

    this.element?.remove();

    this.element = null;
    this.image = null;
    this.message = null;
    this.currentSprite = null;
    this.closing = false;
  }
}
