'use strict';
const path = require('path');
const env = process.env;

// PORT vacío = cualquier puerto libre (lo usan las pruebas)
module.exports = {
  puerto: env.PORT === '' ? 0 : Number(env.PORT) || 3000,
  // Railway define RAILWAY_VOLUME_MOUNT_PATH cuando el servicio tiene un volumen
  carpeta: env.DATA_DIR || env.RAILWAY_VOLUME_MOUNT_PATH || path.join(__dirname, '..', 'data'),
  publico: path.join(__dirname, '..', 'public'),
  clave: env.CLAVE_ANOTAR || '',
  claveApi: env.ANTHROPIC_API_KEY || '',
  semilla: env.SEED_JSON || '',
  maxVisitantes: 500,
  maxDocumentos: 1000
};
