import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const backendDir = path.resolve(__dirname, '../backend');
const stateFile = path.resolve(backendDir, 'data/state.json');

function isServerUp(port) {
  return new Promise((resolve) => {
    const req = http.get(`http://127.0.0.1:${port}/api/health`, (res) => {
      res.resume();
      resolve(res.statusCode === 200);
    });
    req.on('error', () => resolve(false));
    req.setTimeout(500, () => {
      req.destroy();
      resolve(false);
    });
  });
}

function cppBackendPlugin(port = 8080) {
  let child = null;
  return {
    name: 'cpp-ride-backend',
    async configureServer(server) {
      if (await isServerUp(port)) return;
      const bin = path.join(backendDir, process.platform === 'win32' ? 'ride_system.exe' : 'ride_system');
      if (!fs.existsSync(bin)) {
        console.warn('[cpp-backend] No compiled backend binary found in', backendDir);
        return;
      }
      child = spawn(bin, ['--server', String(port), stateFile], {
        cwd: backendDir,
        stdio: 'inherit',
      });
      child.on('error', (error) => {
        console.error('[cpp-backend] Failed to start:', error.message);
        child = null;
      });
      child.on('exit', (code) => {
        if (code) console.error('[cpp-backend] Exited with code', code);
        child = null;
      });
      server.httpServer?.once('close', () => {
        if (child && !child.killed) child.kill();
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), cppBackendPlugin(8081)],
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:8081',
        changeOrigin: true,
      },
    },
  },
});
