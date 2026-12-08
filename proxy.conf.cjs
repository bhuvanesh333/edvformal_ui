const target = process.env.EDVFORMAL_API_URL || 'http://192.168.10.25:8010';
module.exports = {
  '/api': { target, changeOrigin: true, ws: true },
  '/ws': {
    target: process.env.EDVFORMAL_WS_URL || target,
    changeOrigin: true,
    ws: true,
  },
};
