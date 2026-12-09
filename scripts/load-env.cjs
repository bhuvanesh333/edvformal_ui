const { loadEnvFile } = require('node:process');
const { join } = require('node:path');

// Explicit shell variables take precedence over the optional local .env file.
try {
  loadEnvFile(join(__dirname, '..', '.env'));
} catch (error) {
  if (error.code !== 'ENOENT') throw error;
}
