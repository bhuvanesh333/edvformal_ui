require('./scripts/load-env.cjs');

const target = process.env.EDVFORMAL_API_URL || 'http://127.0.0.1:8010';
module.exports = {
  '/api': { target, changeOrigin: true, ws: true },
  '/ws': {
    target: process.env.EDVFORMAL_WS_PROXY_URL || target,
    changeOrigin: true,
    ws: true,
  },
};
