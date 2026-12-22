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
    this.previewReady = false;
    // INTRODUCCIÓN
    this.dialogues = [
      {
        id: 'introduccion-1',
        sprite: 'mochi-1',
        speaker: 'Mochi',

        text:
          '* Leyendo registros *. . . '
      },
      {
        id: 'introduccion-1',
        sprite: 'mochi-2',
        speaker: 'Mochi',

        text:
          'Oh!'
      },

      {
        id: 'introduccion-2',
        sprite: 'mochi-hype',
        speaker: 'Mochi',

        text:
          '¡Hola! Soy, Mochi, tu guía virtual. ' +
          'Parece que eres nuevo por aquí. ' +
          'No te preocupes, te acompañaré en tu primer recorrido por Ges-TAO.'
      },
      {
        id: 'introduccion-2',
        sprite: 'mochi-2',
        speaker: 'Mochi',

        text:
          'Esta aplicación fue diseñada para que puedas mantener la información académica ' +
          'de tu programa en un solo lugar.'
      },

      {
        id: 'introduccion-3',
        sprite: 'mochi-2',
        speaker: 'Mochi',

        text:
          'También aprenderas a como relacionar esa información ' +
          'y como usarla en la emisión de constancias.'
      },

      {
        id: 'introduccion-4',
        sprite: 'mochi-hype',
        speaker: 'Mochi',

        text:
          '¡Muy bien! Iremos paso a paso. Primero conocerás ' +
          'los catálogos, después aprenderás a relacionar ' +
          'sus registros y finalmente generaremos una ' +
          'constancia.',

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
    this.previewReady = false;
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
        'Vamos a comenzar con los catálogos. Busca el acceso [Gestión ' +
        'de Datos] en la barra lateral izquierda y haz clic en ' +
        '[Docentes]. También puedes utilizar el acceso rápido [Nuevo Registro] ' +
        'desde la página principal.',

      nextLabel: 'Entendido'
    });
  }

  // AVANZAR SEGÚN EL ESTADO ACTUAL

  next() {
    if (!this.dialog) return;

    // =========================================
    // 1. INTRODUCCIÓN
    // =========================================
    if (this.stage === 'introduction') {
      if (this.currentIndex < this.dialogues.length - 1) {
        this.currentIndex++;
        this.showCurrentDialogue();
        return;
      }

      this.iniciarInstruccionCatalogos();
      return;
    }

    // =========================================
    // 2. INDICACIÓN PARA ABRIR DOCENTES
    // =========================================

    if (this.stage === 'catalog-instruction') {
      this.stage = 'waiting-catalog';
      this.waitingFor = 'catalogo-docentes-abierto';

      this.dialog.showTaskCard({
        title: 'Localiza el catálogo',
        description:
          'Abre el apartado de Gestión de Datos en la barra lateral y entra al catálogo de Docentes.',
        items: [],
        note:
          'También puedes acceder desde el botón [Nuevo Registro] de la página principal.'
      });

      console.log(
        '[TutorialModule] Esperando que el usuario abra Docentes.'
      );

      this.dialog.hide();
      return;
    }


    // =========================================
    // 3. CATÁLOGO ENCONTRADO
    // =========================================
    if (this.stage === 'catalog-found') {
      this.stage = 'form-instruction';

      this.mostrarDialogo({
        id: 'instruccion-nuevo-docente',
        sprite: 'mochi-hype',
        speaker: 'Mochi',
        text:
          'Ahora prueba a crear uno nuevo haciendo clic ' +
          'en el botón [+ Nuevo docente].',
        nextLabel: 'Entendido'
      });

      return;
    }

    // =========================================
    // 4. ESPERAR APERTURA DEL FORMULARIO
    // =========================================
    if (this.stage === 'form-instruction') {
      this.stage = 'waiting-form';
      this.waitingFor = 'formulario-docente-abierto';

      this.dialog.showTaskCard({
        title: 'Objetivo',
        description:
          'Localiza y haz clic en el botón [+ Nuevo docente] del catálogo.',
        items: [],
      });

      console.log(
        '[TutorialModule] Esperando apertura del formulario.'
      );

      this.dialog.hide();
      return;
    }

    // =========================================
    // 5. FORMULARIO ABIERTO
    // =========================================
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
        nextLabel: 'Comenzar tarea'
      });

      return;
    }

    // =========================================
    // 6. ESPERAR GUARDADO
    // =========================================
    if (this.stage === 'save-instruction') {
      this.stage = 'waiting-save';
      this.waitingFor = 'docente-guardado';
      this.dialog.showTaskCard();

      console.log(
        '[TutorialModule] Esperando guardado exitoso del docente.'
      );

      this.dialog.hide();
      return;
    }

    // =========================================
    // 7. DOCENTE GUARDADO
    // =========================================
    if (this.stage === 'docente-guardado') {
      this.stage = 'first-task-complete';

      this.mostrarDialogo({
        id: 'primer-registro-completado',
        sprite: 'mochi-hype',
        speaker: 'Mochi',
        text:
          'Ahora conoces una de las operaciones principales de Gestao.',
        nextLabel: 'Continuar'
      });

      return;
    }

    // =========================================
    // 8. PRIMER EJERCICIO COMPLETADO
    // =========================================
    if (this.stage === 'first-task-complete') {
      window.dispatchEvent(
        new CustomEvent(
          'gestao:tutorial:primer-ejercicio-completo'
        )
      );

      this.stage = 'relations-instruction';

      this.mostrarDialogo({
        id: 'instruccion-abrir-relaciones-1',
        sprite: 'mochi-quest',
        speaker: 'Mochi',
        text:
          'Ahora vamos a conocer cómo se relacionan los registros. ' +
          'Primero localiza al docente que acabas de registrar.',
        nextLabel: 'Continuar'
      });

      return;
    }

    // =========================================
    // 9. INDICAR DÓNDE ABRIR LAS RELACIONES
    // =========================================
    if (this.stage === 'relations-instruction') {
      this.stage = 'relations-instruction-2';

      this.mostrarDialogo({
        id: 'instruccion-abrir-relaciones-2',
        sprite: 'mochi-look-up',
        speaker: 'Mochi',
        text:
          'En su fila verás el elemento [>]. Haz clic en la flecha ' +
          'para desplegar su información. Allí encontrarás el ' +
          'acceso para gestionar sus asignaciones.',
        nextLabel: 'Entendido'
      });

      return;
    }

    // =========================================
    // 10. ESPERAR APERTURA DEL WORKSPACE
    // =========================================
    if (this.stage === 'relations-instruction-2') {
      this.stage = 'waiting-relations';
      this.waitingFor = 'relaciones-docente-abiertas';

      this.dialog.showTaskCard({
        title: 'Objetivo',
        description:
          'Localiza la sección de asignaciones del docente y abre su espacio de trabajo.',
        items: [],
        note:
          'Haz clic en la fila de la tabla para desplegar el boton [Gestionar asignaciones].'
      });

      console.log(
        '[TutorialModule] Esperando que el usuario abra el workspace de relaciones.'
      );

      this.dialog.hide();
      return;
    }

    // =========================================
    // 11. WORKSPACE ABIERTO: EXPLICAR SUS ZONAS
    // =========================================
    if (this.stage === 'relations-opened') {
      this.stage = 'period-instruction';

      this.mostrarDialogo({
        id: 'explicacion-workspace-relaciones',
        sprite: 'mochi-look-up',
        speaker: 'Mochi',
        text:
          'A la izquierda encontrarás la información ' +
          'del docente y sus relaciones actuales. A la derecha está ' +
          'el espacio de trabajo, donde podrás gestionar y consultar ' +
          'sus relaciones. Para habilitar las herramientas primero ' +
          'necesitamos seleccionar un periodo académico en el lado izquierdo.',
        nextLabel: 'Entendido'
      });

      return;
    }

    // =========================================
    // 12. ESPERAR ASOCIACIÓN DEL DOCENTE AL PERIODO
    // =========================================

    if (this.stage === 'period-instruction') {
      this.stage = 'waiting-period-association';
      this.waitingFor = 'periodo-docente-asociado';

      this.dialog.showTaskCard({
        title: 'Nueva tarea',
        description:
          'Selecciona un periodo de la lista y asócialo al docente ' +
          'para habilitar el espacio de trabajo.',
        items: [],
        note: ''
      });

      this.dialog.hide();
      return;
    }


    // =========================================
    // 13. PERIODO ASOCIADO: EXPLICAR PESTAÑAS
    // =========================================
    if (this.stage === 'period-associated') {
      this.stage = 'relations-tabs-instruction';

      this.mostrarDialogo({
        id: 'explicacion-pestanas-relaciones',
        sprite: 'mochi-look-up',
        speaker: 'Mochi',
        text:
          'En el espacio de trabajo encontrarás dos pestañas. ' +
          'En Gestionar podrás establecer relaciones con otros registros. ' +
          'En Consultar podrás revisar las relaciones existentes ' +
          'a lo largo del tiempo.',
        nextLabel: 'Continuar'
      });

      return;
    }

    // =========================================
    // 14. INDICAR ASIGNACIÓN DE UNA EE
    // =========================================
    if (this.stage === 'relations-tabs-instruction') {
      this.stage = 'ee-instruction';

      this.mostrarDialogo({
        id: 'instruccion-asignar-ee',
        sprite: 'mochi-quest',
        speaker: 'Mochi',
        text:
          'Vamos a probar una de esas herramientas. En la pestaña ' +
          'Gestionar, selecciona una de las Experiencias Educativas disponibles al docente.',
        nextLabel: 'Entendido'
      });

      return;
    }

    // =========================================
    // 15. ESPERAR ASIGNACIÓN DE EE
    // =========================================

    if (this.stage === 'ee-instruction') {
      this.stage = 'waiting-ee-assignment';
      this.waitingFor = 'ee-docente-asignada';
      this.dialog.showTaskCard({
        title: 'Nueva tarea',
        description:
          'Busca y asigna al docente la siguiente Experiencia Educativa:',
        items: [
          { text: 'NRC: 34563' }
        ],
        note:
          'Selecciona la Experiencia Educativa correspondiente y confirma la asignación.'
      });

      this.dialog.hide();
      return;
    }

    // =========================================
    // 16. EE ASIGNADA: EXPLICAR LOS PERIODOS
    // =========================================
    if (this.stage === 'ee-assigned') {
      this.stage = 'period-explanation-1';

      this.mostrarDialogo({
        id: 'explicacion-periodos-1',
        sprite: 'mochi-2',
        speaker: 'Mochi',
        text:
          'Antes de continuar, quiero explicarte algo importante. ' +
          'En Ges-TAO, los periodos académicos permiten organizar ' +
          'las relaciones y actividades según el momento en que ocurren.',
        nextLabel: 'Continuar'
      });

      return;
    }

    // =========================================
    // 17. EXPLICAR LA FUNCIÓN DEL PERIODO
    // =========================================
    if (this.stage === 'period-explanation-1') {
      this.stage = 'period-explanation-2';

      this.mostrarDialogo({
        id: 'explicacion-periodos-2',
        sprite: 'mochi-quest',
        speaker: 'Mochi',
        text:
          'Imagina al periodo como una etiqueta que identifica ' +
          'cuándo se estableció una relación. En este ejercicio, ' +
          'la relación entre el docente y la Experiencia Educativa ' +
          'corresponde al periodo que seleccionaste. Así podemos ' +
          'conservar un historial de las actividades académicas ' +
          'sin perder las relaciones de periodos anteriores.',
        nextLabel: 'Continuar'
      });

      return;
    }

    // =========================================
    // 18. INDICAR EL MÓDULO DE EMISIÓN
    // =========================================
    if (this.stage === 'period-explanation-2') {
      this.stage = 'period-explanation-3';

      this.mostrarDialogo({
        id: 'ir-a-emision',
        sprite: 'mochi-hype',
        speaker: 'Mochi',
        text:
          'Este comportamiento se replica en la mayoria del sistema ' +
          'a distintas entidades. ' +
          'Cuando termines el tutorial deberias darte una vuelta por los catalogos ' +
          'a ver que descubres ;p.',
        nextLabel: 'wow'
      });

      return;
    }

    if (this.stage === 'period-explanation-3') {
      this.stage = 'emission-instruction';

      this.mostrarDialogo({
        id: 'ir-a-emision',
        sprite: 'mochi-quest',
        speaker: 'Mochi',
        text:
          'Dicho eso, ahora sabes cómo asociar un docente ' +
          'a un periodo y a una Experiencia Educativa. ' +
          'Para continuar, cierra el módulo de asignaciones y busca [Emitir Constancias] en la barra lateral ' +
          'izquierda. Allí aprenderemos a generar nuestra primera constancia.',
        nextLabel: 'Entendido'
      });

      return;
    }

    // =========================================
    // 19. ESPERAR APERTURA DE EMISIÓN
    // =========================================

    if (this.stage === 'emission-instruction') {
      this.stage = 'waiting-emission';
      this.waitingFor = 'modulo-emision-abierto';

      this.dialog.showTaskCard({
        title: 'Objetivo',
        description:
          'Cierra el módulo de asignaciones y localiza [Emitir Constancias] en la barra lateral izquierda.',
        items: [],
        note:
          'Al entrar al módulo comenzaremos a preparar nuestra primera constancia.'
      });

      console.log('[Tutorial] Esperando Emisión:', {
        stage: this.stage,
        waitingFor: this.waitingFor
      });

      this.dialog.hide();
      return;
    }

    // =========================================
    // 20. BIENVENIDA AL MÓDULO DE EMISIÓN
    // =========================================
    if (this.stage === 'emission-opened') {
      this.stage = 'emission-type-instruction';

      this.mostrarDialogo({
        id: 'instruccion-tipo-constancia',
        sprite: 'mochi-quest',
        speaker: 'Mochi',
        text:
          'Como puedes ver, algunas funciones estan deshabilitadas. ' +
          'Para activarlas debemos indicar qué documento queremos generar. ' +
          'Para esta actividad emitiremos una de impartición de Experiencias Educativas. ' +
          'Este módulo recupera las asignaciones académicas ' +
          'que organizamos en el ejercicio anterior.',
        nextLabel: 'Entendido'
      });

      return;
    }

    // =========================================
    // 21. ESPERAR SELECCIÓN DEL TIPO
    // =========================================
    if (this.stage === 'emission-type-instruction') {
      this.stage = 'waiting-emission-type';
      this.waitingFor = 'tipo-constancia-seleccionado';

      this.dialog.showTaskCard({
        title: 'Tipo de constancia',
        description: 'Selecciona el siguiente tipo de documento:',
        items: [
          { text: 'Impartición de Experiencia Educativa' }
        ],
        note: 'Puedes usar la función de búsqueda para localizarlo.'
      });

      this.dialog.hide();
      return;
    }

    // =========================================
    // 22. INDICAR PROGRAMA ACADÉMICO
    // =========================================
    if (this.stage === 'emission-type-selected') {
      this.stage = 'emission-program-instruction';

      this.mostrarDialogo({
        id: 'instruccion-programa-emision',
        sprite: 'mochi-look-up',
        speaker: 'Mochi',
        text:
          'Ahora indica para qué programa académico ' +
          'se esta emitiendo la constancia.',
        nextLabel: 'Continuar'
      });

      return;
    }

    // =========================================
    // 23. ESPERAR SELECCIÓN DEL PROGRAMA
    // =========================================
    if (this.stage === 'emission-program-instruction') {
      this.stage = 'waiting-emission-program';
      this.waitingFor = 'programa-emision-seleccionado';

      this.dialog.showTaskCard({
        title: 'Programa Institucional',
        description: 'Selecciona el programa:',
        items: [
          { text: 'SNII' }
        ],
        note: ''
      });

      this.dialog.hide();
      return;
    }

    // =========================================
    // 24. INDICAR SELECCIÓN DEL DOCENTE
    // =========================================
    if (this.stage === 'emission-program-selected') {
      this.stage = 'emission-teacher-instruction';

      this.mostrarDialogo({
        id: 'instruccion-docente-emision',
        sprite: 'mochi-quest',
        speaker: 'Mochi',
        text:
          'Ahora selecciona al docente que requiere la constancia de su actividad académica ',
        nextLabel: 'Continuar'
      });

      return;
    }

    // =========================================
    // 25. ESPERAR SELECCIÓN DEL DOCENTE
    // =========================================
    if (this.stage === 'emission-teacher-instruction') {
      this.stage = 'waiting-emission-teacher';
      this.waitingFor = 'docente-emision-seleccionado';

      this.dialog.showTaskCard({
        title: 'Docente',
        description: 'Selecciona al siguiente docente:',
        items: [
          { text: 'Laura Ochoa Tadeo' }
        ],
        note: 'Puedes usar la función de búsqueda para localizarlo.'
      });

      this.dialog.hide();
      return;
    }

    // =========================================
    // 26. INDICAR SELECCIÓN DEL PERIODO
    // =========================================
    if (this.stage === 'emission-teacher-selected') {
      this.stage = 'emission-period-instruction';

      this.mostrarDialogo({
        id: 'instruccion-periodo-emision',
        sprite: 'mochi-look-up',
        speaker: 'Mochi',
        text:
          'Recuerda que un docente puede tener asignaciones en ' +
          'distintos periodos. Utilizaremos el mismo periodo que ' +
          'asignamos durante el ejercicio anterior.',
        nextLabel: 'Continuar'
      });

      return;
    }

    // =========================================
    // 27. ESPERAR SELECCIÓN DEL PERIODO
    // =========================================
    if (this.stage === 'emission-period-instruction') {
      this.stage = 'waiting-emission-period';
      this.waitingFor = 'periodo-emision-seleccionado';

      this.dialog.showTaskCard({
        title: 'Periodo académico',
        description:
          'Agrega el periodo que seleccionaste al asociar al docente ' +
          'con una Experiencia Educativa en el ejercicio anterior.',
        items: [],
        note:
          'Puedes usar la función de búsqueda para localizarlo. ' +
          'El sistema solo mostrará los periodos asignados al docente seleccionado.'
      });

      this.dialog.hide();
      return;
    }

    // =========================================
    // 28. EXPLICAR LAS EXPERIENCIAS EDUCATIVAS
    // =========================================
    if (this.stage === 'emission-period-selected') {
      this.stage = 'emission-ee-instruction';

      this.mostrarDialogo({
        id: 'instruccion-ee-emision',
        sprite: 'mochi-hype',
        speaker: 'Mochi',
        text:
          'Te cuento que las constancias se pueden personalizar de distintas maneras. ' +
          'Esta en particular permite agregar varios periodos a la vez para una sola emision. ' +
          'Por qué no intentas agregar uno más desde el atajo de asignaciones en el buscador de [Periodos incluidos] ',
        nextLabel: 'Continuar'
      });

      return;
    }

    // =========================================
    // 29. ESPERAR CARGA DE LAS EE
    // =========================================
    if (this.stage === 'emission-ee-instruction') {
      this.stage = 'waiting-emission-ee';
      this.waitingFor = 'ee-emision-seleccionada';

      this.dialog.showTaskCard({
        title: 'Experiencia Educativa',
        description:
          'Usa el atajo en [Periodos incluidos] para abrir el módulo de asignaciones y crea una nueva relación con otro periodo para otra Experiencia Educativa.',
        items: [
          { text: 'Crea una nueva asignación a otro periodo y una EE.' },
          { text: 'Selecciona la nueva asignación en el buscador.' },
        ],

        note:
          'Para completar esta tarea deberas ver 2 tarjetas azules de periodos seleccionados'
      });

      this.dialog.hide();
      return;
    }

    // =========================================
    // 30. EXPLICAR LA VISTA PREVIA
    // =========================================
    if (this.stage === 'emission-ee-selected') {
      this.stage = 'emission-preview-instruction';

      this.mostrarDialogo({
        id: 'instruccion-vista-previa',
        sprite: 'mochi-look-up',
        speaker: 'Mochi',
        text:
          '¡Perfecto! Ya tenemos la información necesaria. ' +
          'Si lo haz notado, al centro del módulo puedes ver la vista previa de la constancia. ' +
          'Revisa cómo se va organizando el documento y verifica que los datos ' +
          'correspondan con la información seleccionada.',
        nextLabel: 'Entendido'
      });

      return;
    }

    // =========================================
    // 31. COMPROBAR VISTA PREVIA
    // =========================================
    if (this.stage === 'emission-preview-instruction') {
      if (this.previewReady) {
        this.stage = 'emission-generate-instruction';

        this.mostrarDialogo({
          id: 'instruccion-generar-constancia',
          sprite: 'mochi-hype',
          speaker: 'Mochi',
          text:
            'Ya casi! Ahora que has comprobado el documento, puedes ' +
            'generar el PDF con el botón [Emitir constancia]. ',
          nextLabel: 'Continuar'
        });

        return;
      }

      this.stage = 'waiting-emission-preview';
      this.waitingFor = 'vista-previa-generada';

      this.dialog.hide();
      return;
    }

    // =========================================
    // 32. ESPERAR GENERACIÓN DEL PDF
    // =========================================
    if (this.stage === 'emission-generate-instruction') {
      this.stage = 'waiting-emission-generation';
      this.waitingFor = 'constancia-emitida';

      this.dialog.showTaskCard({
        title: 'Generar constancia',
        description:
          'Si los datos de la vista previa son correctos, genera la constancia.',
        items: [
          { text: 'Haz clic en [Emitir constancia].' }
        ],
        note: 'Espera a que Ges-TAO confirme la emisión del documento.'
      });

      this.dialog.hide();
      return;
    }

    // =========================================
    // 33. EMISIÓN COMPLETADA
    // =========================================
    if (this.stage === 'emission-completed') {
      this.complete();
      return;
    }

  }

  // VALIDAR HITOS
  validarHito(detail) {
    console.log('[Tutorial] Hito recibido:', detail?.id, {
      stage: this.stage,
      waitingFor: this.waitingFor
    });
    // Ignorar hitos si no hay un tutorial activo.
    if (!detail?.id || !this.dialog) return;

    // =========================================
    // WORKSPACE DE RELACIONES
    // =========================================

    // El workspace de relaciones se cerró.
    if (detail.id === 'relaciones-docente-cerradas') {
      console.log(
        '[TutorialModule] Workspace de relaciones cerrado.'
      );
      return;
    }

    // El workspace de relaciones se abrió.
    if (detail.id === 'relaciones-docente-abiertas') {

      // Primera apertura: completar el hito esperado.
      if (this.waitingFor === 'relaciones-docente-abiertas') {
        this.waitingFor = null;
        this.stage = 'relations-opened';

        // Mochi aparece y explica el workspace.
        // La tarjeta auxiliar permanece oculta.
        this.dialog.hideTaskCard();
        this.dialog.reveal();

        this.mostrarDialogo({
          id: 'workspace-relaciones-abierto',
          sprite: 'mochi-look-up',
          speaker: 'Mochi',

          text:
            '¡Perfecto! Ya estamos en el modulo de relaciones. ' +
            'Te explicaré cómo se organiza antes de realizar ' +
            'nuestra primera asociación.',

          nextLabel: 'Continuar'
        });

        return;
      }

      // Si el usuario cierra y vuelve a abrir el workspace,
      // recuperar la tarjeta cuando corresponda.
      if (
        this.stage === 'waiting-period-association' ||
        this.stage === 'waiting-ee-assignment'
      ) {
        this.dialog.showTaskCard();
        return;
      }

      return;
    }

    // =========================================
    // ASOCIACIÓN DEL DOCENTE AL PERIODO
    // =========================================

    if (detail.id === 'periodo-docente-asociado') {
      if (this.waitingFor !== 'periodo-docente-asociado') return;

      this.waitingFor = null;
      this.stage = 'period-associated';

      this.dialog.hideTaskCard();
      this.dialog.reveal();

      this.mostrarDialogo({
        id: 'periodo-docente-asociado',
        sprite: 'mochi-hype',
        speaker: 'Mochi',

        text:
          '¡Muy bien! El docente ya está asociado al periodo. ' +
          'Ahora que habilitamos las herramientas de gestión, ' +
          'vamos a establecer una relación académica.',
        nextLabel: 'Continuar'
      });

      return;
    }

    // =========================================
    // ASIGNACIÓN DE EXPERIENCIA EDUCATIVA
    // =========================================

    if (detail.id === 'ee-docente-asignada') {
      if (this.waitingFor !== 'ee-docente-asignada') return;

      this.waitingFor = null;
      this.stage = 'ee-assigned';

      this.dialog.hideTaskCard();
      this.dialog.reveal();

      this.mostrarDialogo({
        id: 'ee-docente-asignada',
        sprite: 'mochi-hype',
        speaker: 'Mochi',

        text:
          '¡Lo lograste! La Experiencia Educativa se asignó ' +
          'correctamente al docente. Ya conoces cómo establecer ' +
          'una relación académica dentro de Ges-TAO.',

        nextLabel: 'Continuar'
      });

      return;
    }

    // =========================================
    // MÓDULO DE EMISIÓN
    // =========================================

    if (detail.id === 'modulo-emision-abierto') {
      if (this.waitingFor !== 'modulo-emision-abierto') return;

      this.waitingFor = null;
      this.stage = 'emission-opened';
      this.dialog.hideTaskCard();

      this.dialog.reveal();

      this.mostrarDialogo({
        id: 'modulo-emision-abierto',
        sprite: 'mochi-look-up',
        speaker: 'Mochi',

        text:
          '¡Muy bien! Ya estamos en el módulo de Emisión de constancias. ' +
          'Aquí utilizaremos la información que acabamos de ' +
          'organizar para generar nuestro documento.',

        nextLabel: 'Continuar'
      });

      return;
    }


    // =========================================
    // HITOS DEL MÓDULO DE EMISIÓN
    // =========================================

    // La vista previa puede generarse automáticamente antes
    // de que el tutorial llegue a solicitarla.
    if (detail.id === 'vista-previa-generada') {
      if (
        this.stage === 'emission-ee-selected' ||
        this.stage === 'emission-preview-instruction' ||
        this.stage === 'waiting-emission-preview'
      ) {
        this.previewReady = true;

        if (this.waitingFor === 'vista-previa-generada') {
          this.waitingFor = null;
          this.stage = 'emission-generate-instruction';

          this.dialog.reveal();

          this.mostrarDialogo({
            id: 'vista-previa-lista',
            sprite: 'mochi-hype',
            speaker: 'Mochi',
            text:
              '¡La vista previa está lista! Revisa el documento ' +
              'y comprueba que la información se muestre correctamente. ' +
              'Después podremos generar la constancia.',
            nextLabel: 'Continuar'
          });
        }

        return;
      }

      return;
    }

    // Los demás hitos solo se aceptan cuando se está
    // esperando exactamente la acción correspondiente.
    const hitosEmision = {
      'tipo-constancia-seleccionado': {
        stage: 'emission-type-selected',
        sprite: 'mochi-hype',
        text:
          '¡Bien! ' +
          'Ahora sabes donde buscar el tipo de constancia que deseas emitir.'
      },

      'programa-emision-seleccionado': {
        stage: 'emission-program-selected',
        sprite: 'mochi-hype',
        text:
          '¡Bien! Ahora el sistema puede clasificar la constancia. '
      },

      'docente-emision-seleccionado': {
        stage: 'emission-teacher-selected',
        sprite: 'mochi-hype',
        text:
          '¡Bien hecho! Ahora indicaremos el periodo ' +
          'académico de sus asignaciones.'
      },

      'periodo-emision-seleccionado': {
        stage: 'emission-period-selected',
        sprite: 'mochi-hype',
        text:
          '¡Muy bien! Ya agregaste el periodo. Ahora Ges-TAO podrá ' +
          'recuperar las Experiencias Educativas correspondientes.'
      },

      'ee-emision-seleccionada': {
        stage: 'emission-ee-selected',
        sprite: 'mochi-hype',
        text:
          '¡Excelente! Tu esfuerzo está dando resultados. '
      },

      'constancia-emitida': {
        stage: 'emission-completed',
        sprite: 'mochi-hype',
        text:
          '¡Enhorabuena! Has emitido tu primera constancia con Ges-TAO. ' +
          'Aunque fue divertido acompañarte, este es el fin del recorrido. Pero eso no es todo!  ' +
          'Aún puedes consultar tu constancia en la Biblioteca ubicada en el panel izquierdo. ' +
          'O si lo deseas, puedes repetir el tutorial desde la configuracion del sistema.  ' +
          '¡Buena suerte ;)!'
      }
    };

    const hitoEmision = hitosEmision[detail.id];

    if (hitoEmision) {
      if (this.waitingFor !== detail.id) return;

      // Durante el tutorial solo aceptamos la constancia EE.
      if (
        detail.id === 'tipo-constancia-seleccionado' &&
        detail.tipoClave !== 'EE'
      ) {
        console.log(
          '[TutorialModule] Tipo incorrecto. Se esperaba EE:',
          detail.tipoClave
        );
        return;
      }

      this.waitingFor = null;
      this.stage = hitoEmision.stage;

      this.dialog.hideTaskCard();
      this.dialog.reveal();

      this.mostrarDialogo({
        id: detail.id,
        sprite: hitoEmision.sprite,
        speaker: 'Mochi',
        text: hitoEmision.text,
        nextLabel: 'Continuar'
      });

      // Si la constancia ya se emitió, el siguiente clic
      // finalizará el tutorial mediante complete().
      return;
    }


    // =========================================
    // CIERRE DEL FORMULARIO DE DOCENTE
    // =========================================

    if (detail.id === 'formulario-docente-cerrado') {
      this.dialog.hideTaskCard();

      console.log(
        '[TutorialModule] Tarjeta auxiliar ocultada: formulario cerrado.'
      );

      return;
    }

    // =========================================
    // APERTURA DEL FORMULARIO DE DOCENTE
    // =========================================

    if (detail.id === 'formulario-docente-abierto') {
      if (this.waitingFor === 'formulario-docente-abierto') {
        this.waitingFor = null;
        this.stage = 'form-opened';

        console.log(
          '[TutorialModule] Hito completado: formulario-docente-abierto'
        );

        this.dialog.hideTaskCard();
        this.dialog.reveal();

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

    // =========================================
    // VALIDACIÓN DE LOS DEMÁS HITOS
    // =========================================

    // Ignorar eventos que no correspondan a la operación esperada.
    if (detail.id !== this.waitingFor) return;

    console.log(
      `[TutorialModule] Hito completado: ${detail.id}`
    );

    this.waitingFor = null;

    // =========================================
    // CATÁLOGO DE DOCENTES ABIERTO
    // =========================================

    if (detail.id === 'catalogo-docentes-abierto') {
      this.stage = 'catalog-found';

      this.dialog.hideTaskCard();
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

    // =========================================
    // DOCENTE GUARDADO
    // =========================================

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

      return;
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