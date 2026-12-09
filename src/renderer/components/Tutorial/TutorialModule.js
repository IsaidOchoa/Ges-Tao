import { TutorialDialog } from './TutorialDialog.js';

export class TutorialModule {
  constructor(options = {}) {
    this.sprites = options.sprites || {};
    this.audio = options.audio || {};

    this.dialog = null;
    this.currentIndex = 0;

    this.initialized = false;
    this.stage = 'idle';
    this.waitingFor = null;

    // INTRODUCCIÓN
    this.dialogues = [
      {
        id: 'introduccion-1',
        sprite: 'mochi-1',
        speaker: 'Mochi',

        text:
          '¡Hola! Soy tu guía durante este recorrido. ' +
          'Me alegra acompañarte por Gestao.'
      },

      {
        id: 'introduccion-2',
        sprite: 'mochi-2',
        speaker: 'Mochi',

        text:
          'Esta aplicación reúne la información académica ' +
          'de tu programa y te permite mantener organizados ' +
          'sus registros.'
      },

      {
        id: 'introduccion-3',
        sprite: 'mochi-hype',
        speaker: 'Mochi',

        text:
          'También aprenderemos a relacionar docentes, ' +
          'alumnos y experiencias educativas para aprovechar ' +
          'esa información al generar constancias.'
      },

      {
        id: 'introduccion-4',
        sprite: 'mochi-look-up',
        speaker: 'Mochi',

        text:
          '¡Muy bien! Iremos paso a paso. Primero conocerás ' +
          'los catálogos, después aprenderás a relacionar ' +
          'sus registros y finalmente generaremos una ' +
          'constancia de impartición de Experiencia Educativa.',

        nextLabel: 'Comenzar recorrido'
      }
    ];

    // EVENTOS
    this.handleStart = () => this.start();
    this.handleMilestone = (event) => {
      this.validarHito(event.detail);
    };
  }

  // INICIALIZACIÓN
  init() {
    if (this.initialized) return;
    window.addEventListener(
      'gestao:tutorial:iniciar',
      this.handleStart
    );
    window.addEventListener(
      'gestao:tutorial:hito',
      this.handleMilestone
    );
    this.initialized = true;

    console.log('[TutorialModule] Preparado.');
  }

  // SPRITES
  setSprites(sprites = {}) {
    this.sprites = {
      ...this.sprites,
      ...sprites
    };

    this.dialog?.setSprites(this.sprites);
  }

  // INICIAR RECORRIDO
  start() {
    if (this.dialog) return;
    console.log('[TutorialModule] Iniciando recorrido.');

    this.currentIndex = 0;
    this.stage = 'introduction';
    this.waitingFor = null;
    this.dialog = new TutorialDialog({
      sprites: this.sprites,
      // Si ya integraste la música en TutorialDialog,
      // esta será la única pista utilizada.
      musicSrc: this.audio.music,
      musicVolume: 0.20,
      charDelay: 28,
      onNext: () => this.next(),
      onClose: () => this.cancel()
    });
    this.dialog.mount();
    this.showCurrentDialogue();
  }

  // MOSTRAR DIÁLOGO
  mostrarDialogo(dialogue) {
    if (!this.dialog) return;
    this.dialog.setDialogue(dialogue);
  }

  showCurrentDialogue() {
    const dialogue = this.dialogues[this.currentIndex];
    if (!dialogue || !this.dialog) return;
    const isLast =
      this.currentIndex === this.dialogues.length - 1;
    this.dialog.setDialogue({
      ...dialogue,
      nextLabel:
        dialogue.nextLabel ||
        (isLast ? 'Comenzar recorrido' : 'Continuar')
    });
  }

  // AVANZAR SEGÚN EL ESTADO ACTUAL
  next() {
    if (!this.dialog) return;
    // 1. INTRODUCCIÓN
    if (this.stage === 'introduction') {
      if (this.currentIndex < this.dialogues.length - 1) {
        this.currentIndex++;
        this.showCurrentDialogue();
        return;
      }
      this.iniciarInstruccionCatalogos();
      return;
    }
    // 2. INDICACIÓN PARA ABRIR DOCENTES
    if (this.stage === 'catalog-instruction') {
      this.stage = 'waiting-catalog';
      this.waitingFor = 'catalogo-docentes-abierto';
      console.log(
        '[TutorialModule] Esperando que el usuario abra Docentes.'
      );
      // Ocultar, no destruir.
      this.dialog.hide();
      return;
    }
    // 3. CATÁLOGO ENCONTRADO
    if (this.stage === 'catalog-found') {
      this.stage = 'form-instruction';
      this.mostrarDialogo({
        id: 'instruccion-nuevo-docente',
        sprite: 'mochi-hype',
        speaker: 'Mochi',

        text:
          '¡Muy bien! Encontraste el catálogo de docentes. ' +
          'Aquí puedes consultar y administrar sus registros. ' +
          'Ahora prueba a crear uno nuevo haciendo clic ' +
          'en el botón +.',

        nextLabel: 'Entendido'
      });

      return;
    }
    // 4. ESPERAR QUE ABRA EL FORMULARIO
    if (this.stage === 'form-instruction') {
      this.stage = 'waiting-form';
      this.waitingFor = 'formulario-docente-abierto';
      console.log(
        '[TutorialModule] Esperando apertura del formulario.'
      );
      this.dialog.hide();
      return;
    }
    // 5. FORMULARIO ABIERTO
    if (this.stage === 'form-opened') {
      this.stage = 'save-instruction';
      this.mostrarDialogo({
        id: 'instruccion-guardar-docente',
        sprite: 'mochi-look-up',
        speaker: 'Mochi',

        text:
          'Ahora completa los datos del docente. ' +
          'Revisa que la información sea correcta y ' +
          'guarda el registro cuando hayas terminado.',

        nextLabel: 'Entendido'
      });
      return;
    }
    // 6. ESPERAR GUARDADO
    if (this.stage === 'save-instruction') {
      this.stage = 'waiting-save';
      this.waitingFor = 'docente-guardado';
      console.log(
        '[TutorialModule] Esperando guardado exitoso del docente.'
      );
      this.dialog.hide();
      return;
    }
    // 7. DOCENTE GUARDADO
    if (this.stage === 'docente-guardado') {
      // Este es el cierre del primer ejercicio,
      // no del tutorial completo.
      this.stage = 'first-task-complete';
      this.mostrarDialogo({
        id: 'primer-registro-completado',
        sprite: 'mochi-hype',
        speaker: 'Mochi',

        text:
          '¡Excelente trabajo! Has registrado correctamente ' +
          'tu primer docente. Ya conoces una de las operaciones ' +
          'principales de Gestao.',

        nextLabel: 'Continuar'
      });
      return;
    }
    // El recorrido continuará con los siguientes hitos.
    if (this.stage === 'first-task-complete') {
      console.log(
        '[TutorialModule] Primer ejercicio completado.'
      );

      window.dispatchEvent(
        new CustomEvent(
          'gestao:tutorial:primer-ejercicio-completo'
        )
      );
    }
  }

  // INICIAR PRIMERA INSTRUCCIÓN
  iniciarInstruccionCatalogos() {
    this.stage = 'catalog-instruction';
    console.log(
      '[TutorialModule] Introducción completada.'
    );
    window.dispatchEvent(
      new CustomEvent(
        'gestao:tutorial:introduccion-completa'
      )
    );

    this.mostrarDialogo({
      id: 'ir-a-catalogo-docentes',
      sprite: 'mochi-quest',
      speaker: 'Mochi',

      text:
        'Vamos a comenzar con los catálogos. Busca Gestión ' +
        'de Datos en la barra lateral izquierda y entra en ' +
        'Docentes. También puedes utilizar el acceso rápido ' +
        'desde la página principal.',

      nextLabel: 'Entendido'
    });
  }

  // VALIDAR HITOS
  // VALIDAR HITOS
  validarHito(detail) {
    if (!detail?.id || !this.dialog) return;

    // El modal se cerró: ocultar únicamente la tarjeta auxiliar.
    if (detail.id === 'formulario-docente-cerrado') {
      this.dialog.hideTaskCard();

      console.log(
        '[TutorialModule] Tarjeta auxiliar ocultada: formulario cerrado.'
      );

      return;
    }

    // El formulario se abrió.
    if (detail.id === 'formulario-docente-abierto') {

      // Primera apertura: completar el hito que estábamos esperando.
      if (this.waitingFor === 'formulario-docente-abierto') {
        this.waitingFor = null;
        this.stage = 'form-opened';

        console.log(
          '[TutorialModule] Hito completado: formulario-docente-abierto'
        );

        this.dialog.reveal();
        this.dialog.showTaskCard();

        this.mostrarDialogo({
          id: 'formulario-docente-abierto',
          sprite: 'mochi-look-up',
          speaker: 'Mochi',

          text:
            '¡Perfecto! Ya tienes el formulario de registro. ' +
            'Vamos a completar los datos para agregar un docente.',

          nextLabel: 'Continuar'
        });
        return;
      }
      // Reapertura: conservar el progreso y recuperar la tarjeta.
      if (
        this.stage === 'waiting-save' &&
        this.waitingFor === 'docente-guardado'
      ) {
        this.dialog.showTaskCard();
        console.log(
          '[TutorialModule] Tarjeta auxiliar restaurada: formulario abierto.'
        );
        return;
      }
      return;
    }
    // Ignorar eventos que no correspondan a la operación esperada.
    if (detail.id !== this.waitingFor) return;
    console.log(
      `[TutorialModule] Hito completado: ${detail.id}`
    );

    this.waitingFor = null;
    // CATÁLOGO DE DOCENTES ABIERTO
    if (detail.id === 'catalogo-docentes-abierto') {
      this.stage = 'catalog-found';
      this.dialog.reveal();
      this.mostrarDialogo({
        id: 'catalogo-docentes-encontrado',
        sprite: 'mochi-hype',
        speaker: 'Mochi',

        text:
          '¡Muy bien! Encontraste el catálogo de docentes. ' +
          'Desde aquí podrás consultar, registrar y administrar ' +
          'la información de los docentes de tu programa.',

        nextLabel: 'Continuar'
      });
      return;
    }

    // FORMULARIO ABIERTO
    if (detail.id === 'formulario-docente-abierto') {
      this.stage = 'form-opened';
      this.dialog.reveal();
      this.dialog.showTaskCard();

      this.mostrarDialogo({
        id: 'formulario-docente-abierto',
        sprite: 'mochi-look-up',
        speaker: 'Mochi',

        text:
          '¡Perfecto! Ya tienes el formulario de registro. ' +
          'Vamos a completar los datos para agregar un docente.',

        nextLabel: 'Continuar'
      });
      return;
    }

    // DOCENTE GUARDADO
    if (detail.id === 'docente-guardado') {
      this.stage = 'docente-guardado';
      this.dialog.hideTaskCard();
      this.dialog.reveal();
      this.mostrarDialogo({
        id: 'docente-registrado',
        sprite: 'mochi-hype',
        speaker: 'Mochi',

        text:
          '¡Excelente! El docente se ha registrado correctamente. ' +
          'Acabas de completar tu primera tarea.',

        nextLabel: 'Continuar'
      });
    }
  }

  // CANCELAR TUTORIAL
  cancel() {
    console.log('[TutorialModule] Recorrido cancelado.');
    this.stage = 'cancelled';
    this.waitingFor = null;
    this.finish();
  }

  // FINALIZAR TUTORIAL COMPLETO
  complete() {
    console.log('[TutorialModule] Recorrido completado.');
    this.stage = 'completed';
    this.waitingFor = null;
    window.dispatchEvent(
      new CustomEvent('gestao:tutorial:completado')
    );
    this.finish();
  }

  // CERRAR SESIÓN DEL TUTORIAL
  finish() {
    if (!this.dialog) return;
    this.dialog.close();
    this.dialog = null;
    this.currentIndex = 0;
  }

  // DESTRUIR MÓDULO
  destroy() {
    window.removeEventListener(
      'gestao:tutorial:iniciar',
      this.handleStart
    );
    window.removeEventListener(
      'gestao:tutorial:hito',
      this.handleMilestone
    );
    this.dialog?.destroy();
    this.dialog = null;
    this.waitingFor = null;
    this.stage = 'idle';
    this.initialized = false;
  }
}
