// Códigos de estado en los arreglos tipados del visor.
export const E = { LIBRE: 0, RESERVADO: 1, VENDIDO: 2, BLOQUEADO: 3, OCULTO: 4 };
export const CODIGO = { disponible: E.LIBRE, reservado: E.RESERVADO, vendido: E.VENDIDO, bloqueado: E.BLOQUEADO, oculto_escenario: E.OCULTO };

// Paleta del visor
export const COLOR = {
  libre: '#10b981',     // verde esmeralda: disponible
  mia: '#f59e0b',       // ámbar: seleccionada por mí
  ocupada: '#334155',   // gris pizarra: vendida / reservada por otro
  atenuada: '#1e293b',  // no cumple el filtro
  destacada: '#38bdf8', // recomendada por el asistente
};

export const ALTURA_CENTRO_SILLA = 0.32; // el catálogo guarda el centro de la silla; su base está 0,32 m más abajo
export const ALTURA_OJOS_SENTADO = 1.15; // sobre la base de la silla
export const MAX_ASIENTOS = 12;

export const cop = (n) => new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', maximumFractionDigits: 0 }).format(n);
export const nombreTribuna = (t) => (t || '').replaceAll('_', ' ');
