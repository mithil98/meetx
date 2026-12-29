import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  // These browsers know light-dark(). For older ones the build rewrites it, and then calls are not dark in a light theme.
  // Only a worker uses these. Without this line, the first use in development reloads the page and drops the call.
  optimizeDeps: { include: ['@mediapipe/tasks-vision', 'onnxruntime-web/wasm'] },
  build: { cssTarget: ['chrome123', 'edge123', 'firefox120', 'safari17.5'] },
  server: { port: 5173, strictPort: true, proxy: { '/api': 'http://localhost:3001' } },
});
