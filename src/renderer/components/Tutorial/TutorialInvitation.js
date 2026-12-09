
import './TutorialInvitation.css';

export class TutorialInvitation {
  constructor(options = {}) {
    this.onStart = options.onStart || null;
    this.onSkip = options.onSkip || null;

    this.element = null;
    this.closing = false;
  }

  show() {
    // Evitar crear invitaciones duplicadas.
    if (this.element) return;

    this.closing = false;

    this.element = document.createElement('div');
    this.element.className = 'tutorial-invitation';

    this.element.innerHTML = `
      <div class="tutorial-invitation-backdrop"></div>

      <div class="tutorial-invitation-container">

        <div
          class="tutorial-invitation-card"
          role="dialog"
          aria-modal="true"
          aria-labelledby="tutorial-invitation-title"
        >

          <div class="tutorial-invitation-icon">
            <i class="fa-solid fa-compass"></i>
          </div>

          <div class="tutorial-invitation-content">

            <span class="tutorial-invitation-eyebrow">
              PRIMEROS PASOS
            </span>

            <h2 id="tutorial-invitation-title">
              ¡Conoce Ges-TAO!
            </h2>

            <p>
              ¿Es tu primera vez utilizando Ges-TAO?
              Te invitamos a realizar un recorrido guiado
              para conocer las principales funciones del sistema.
            </p>

            <p class="tutorial-invitation-detail">
              Aprenderás a gestionar información académica,
              establecer relaciones entre registros y generar
              tu primera constancia.
            </p>

          </div>

          <div class="tutorial-invitation-footer">

            <button
              type="button"
              class="tutorial-btn-skip"
              id="btn-tutorial-skip"
            >
              Omitir
            </button>

            <button
              type="button"
              class="tutorial-btn-start"
              id="btn-tutorial-start"
            >
              <span>Hacer tutorial</span>
              <i class="fa-solid fa-arrow-right"></i>
            </button>

          </div>

        </div>

      </div>
    `;

    document.body.appendChild(this.element);

    const btnSkip = this.element.querySelector(
      '#btn-tutorial-skip'
    );

    const btnStart = this.element.querySelector(
      '#btn-tutorial-start'
    );

    btnSkip.addEventListener('click', () => {
      this.cerrar(() => {
        if (this.onSkip) this.onSkip();
      });
    });

    btnStart.addEventListener('click', () => {
      this.cerrar(() => {
        if (this.onStart) this.onStart();
      });
    });

    requestAnimationFrame(() => {
      this.element?.classList.add('visible');
    });
  }

  cerrar(callback = null) {
    if (!this.element || this.closing) return;

    this.closing = true;

    this.element.classList.remove('visible');

    setTimeout(() => {
      this.element?.remove();
      this.element = null;
      this.closing = false;

      if (callback) callback();

    }, 300);
  }

  destroy() {
    this.cerrar();
  }
}
