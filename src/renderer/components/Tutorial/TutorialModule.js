
import { TutorialDialog } from './TutorialDialog.js';

export class TutorialModule {
  constructor(options = {}) {
    this.sprites = options.sprites || {};

    this.dialog = null;
    this.currentIndex = 0;
    this.initialized = false;

    // =========================================
    // SECUENCIA INICIAL
    // =========================================

    this.dialogues = [

        {
        id: 'introduccion-1',
        sprite: 'mochi-1',
        speaker: 'Gestao',

        text:
        '¡Hola! Soy tu guía durante este recorrido. ' +
        'Me alegra acompañarte por Gestao.'
    },
      {
        id: 'introduccion-2',
        sprite: 'mochi-2',
        speaker: 'Gestao',

        text:
          '¡Hola! Soy tu guía durante este recorrido. ' +
          'Me alegra acompañarte por Gestao.'
      },

      {
        id: 'introduccion-3',
        sprite: 'mochi-hype',
        speaker: 'Gestao',

        text:
          'Esta aplicación reúne la información académica ' +
          'de tu programa y te permite mantener organizados ' +
          'sus registros.'
      },

      {
        id: 'introduccion-3',
        sprite: 'presentacionB',
        speaker: 'Gestao',

        text:
          'También aprenderemos a relacionar docentes, ' +
          'alumnos y experiencias educativas para aprovechar ' +
          'esa información al generar constancias.'
      },

      {
        id: 'introduccion-4',
        sprite: 'inicioC',
        speaker: 'Gestao',

        text:
          '¡Muy bien! Iremos paso a paso. Primero conocerás ' +
          'los catálogos, después aprenderás a relacionar ' +
          'sus registros y finalmente generaremos una ' +
          'constancia de impartición de Experiencia Educativa.',

        nextLabel: 'Comenzar recorrido'
      }
    ];

    // Escuchar la invitación.
    this.handleStart = () => this.start();
  }

  // =========================================
  // INICIALIZACIÓN
  // =========================================

  init() {
    if (this.initialized) return;

    window.addEventListener(
      'gestao:tutorial:iniciar',
      this.handleStart
    );

    this.initialized = true;

    console.log('[TutorialModule] Preparado.');
  }

  // =========================================
  // SPRITES
  // =========================================

  setSprites(sprites = {}) {
    this.sprites = {
      ...this.sprites,
      ...sprites
    };

    this.dialog?.setSprites(this.sprites);
  }

  // =========================================
  // INICIAR RECORRIDO
  // =========================================

  start() {
    if (this.dialog) return;

    console.log('[TutorialModule] Iniciando recorrido.');

    this.currentIndex = 0;

    this.dialog = new TutorialDialog({
      sprites: this.sprites,

      charDelay: 28,

      onNext: () => this.next(),

      onClose: () => this.cancel()
    });

    this.dialog.show();

    this.showCurrentDialogue();
  }

  // =========================================
  // MOSTRAR DIÁLOGO ACTUAL
  // =========================================

  showCurrentDialogue() {
    const dialogue = this.dialogues[this.currentIndex];

    if (!dialogue || !this.dialog) return;

    const isLast =
      this.currentIndex === this.dialogues.length - 1;

    this.dialog.setDialogue({
      ...dialogue,

      nextLabel: dialogue.nextLabel ||
        (isLast ? 'Comenzar recorrido' : 'Continuar')
    });
  }

  // =========================================
  // SIGUIENTE DIÁLOGO
  // =========================================

  next() {
    if (!this.dialog) return;

    if (this.currentIndex < this.dialogues.length - 1) {
      this.currentIndex++;

      this.showCurrentDialogue();

      return;
    }

    // La introducción terminó.
    console.log('[TutorialModule] Introducción completada.');

    window.dispatchEvent(
      new CustomEvent('gestao:tutorial:introduccion-completa')
    );

    this.finish();
  }

  // =========================================
  // CANCELAR TUTORIAL
  // =========================================

  cancel() {
    console.log('[TutorialModule] Recorrido cancelado.');

    this.finish();
  }

  // =========================================
  // FINALIZAR
  // =========================================

  finish() {
    if (!this.dialog) return;

    this.dialog.close();

    this.dialog = null;
    this.currentIndex = 0;
  }

  // =========================================
  // DESTRUIR MÓDULO
  // =========================================

  destroy() {
    window.removeEventListener(
      'gestao:tutorial:iniciar',
      this.handleStart
    );

    this.dialog?.destroy();

    this.dialog = null;
    this.initialized = false;
  }
}
