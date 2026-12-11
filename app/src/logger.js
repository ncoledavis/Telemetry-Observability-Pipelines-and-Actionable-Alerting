const pino = require('pino');

// Emits one JSON object per line to stdout: {"level":"INFO","timestamp":"...",...}
module.exports = pino({
  level: process.env.LOG_LEVEL || 'info',
  base: { service: 'observable-app' },
  timestamp: () => `,"timestamp":"${new Date().toISOString()}"`,
  formatters: { level: (label) => ({ level: label.toUpperCase() }) },
  serializers: { err: pino.stdSerializers.err }, // includes type, message, stack
});
