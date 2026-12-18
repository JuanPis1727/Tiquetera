import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const API = process.env.VITE_API_URL || 'http://localhost:3000';

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      '/api': API,
      '/models': API,
      '/uploads': API,
      '/socket.io': { target: API, ws: true },
    },
  },
  build: { chunkSizeWarningLimit: 1500 },
});
