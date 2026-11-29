const { contextBridge } = require('electron');

contextBridge.exposeInMainWorld('ledgerDesktop', {
  platform: process.platform,
  runtime: 'electron',
  version: process.versions.electron || 'desktop',
});
