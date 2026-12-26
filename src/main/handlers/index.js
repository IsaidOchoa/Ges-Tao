
// src/main/handlers/index.js

const auditManager = require('../audit/AuditManager');

const authHandlers = require('./authHandlers');
const docenteHandlers = require('./docenteHandlers');
const eeHandlers = require('./eeHandlers');
const periodoHandlers = require('./periodoHandlers');
const programaHandlers = require('./programaHandlers');
const tipoConstanciaHandlers = require('./tipoConstanciaHandlers');
const constanciaHandlers = require('./constanciaHandlers');
const historialHandlers = require('./historialHandlers');
const alumnoHandlers = require('./alumnoHandlers');
const planHandlers = require('./planHandlers');
const semestreHandlers = require('./semestreHandlers');
const generacionHandlers = require('./generacionHandlers');
const relacionHandlers = require('./relaciones');
const entityPeriodHandlers = require('./entityPeriodHadlers');
const configHandlers = require('./configHandlers');
const tesisHandlers = require('./tesisHandlers');
const firmanteHandlers = require('./firmanteHandlers');
const eventoAcademicoHandlers = require('./eventoAcademicoHandlers');

module.exports = () => {
  // Handlers conectados al servicio central de auditoría.
  authHandlers(auditManager);
  docenteHandlers(auditManager);

  eeHandlers();
  periodoHandlers();
  programaHandlers();
  tipoConstanciaHandlers();
  constanciaHandlers();
  historialHandlers();
  alumnoHandlers();
  planHandlers();
  semestreHandlers();
  generacionHandlers();
  relacionHandlers();
  entityPeriodHandlers();
  configHandlers();
  tesisHandlers();
  firmanteHandlers();
  eventoAcademicoHandlers();

  console.log(
    '[HANDLERS] Todos los handlers IPC registrados correctamente.'
  );
};
