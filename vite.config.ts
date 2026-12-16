import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { createJotbrinkLocalApiPlugin } from './server/vitePlugin';

export default defineConfig({
  plugins: [react(), tailwindcss(), createJotbrinkLocalApiPlugin()],
  server: {
    host: '127.0.0.1',
    port: 5173,
  },
});
