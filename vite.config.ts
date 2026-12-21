import { APP_VERSION } from './src/core/appVersion';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { createJotbrinkLocalApiPlugin } from './server/vitePlugin';

export default defineConfig({
  define: {
    __APP_VERSION__: JSON.stringify(APP_VERSION),
  },
  plugins: [react(), tailwindcss(), createJotbrinkLocalApiPlugin({ appVersion: APP_VERSION })],
  server: {
    host: '127.0.0.1',
    port: 5173,
  },
});
