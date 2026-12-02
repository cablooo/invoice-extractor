import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// `vite build --mode demo` creates a static build for GitHub Pages. Instead of calling
// FastAPI it runs backend/app/extract/*.py in the browser with Pyodide.
export default defineConfig(({ mode }) => ({
  base: mode === 'demo' ? './' : '/',
  plugins: [react(), tailwindcss()],
  define: {
    __DEMO__: JSON.stringify(mode === 'demo'),
  },
  worker: { format: 'es' },
  build: {
    rolldownOptions: {
      output: {
        advancedChunks: {
          groups: [{ name: 'react', test: /node_modules[\\/](react|react-dom|scheduler)[\\/]/ }],
        },
      },
    },
  },
  server: {
    port: 5178,
    proxy: { '/api': 'http://localhost:8001' },
    // allow importing ../backend/app/extract/*.py?raw and the sample PDFs
    fs: { allow: ['..'] },
  },
}));
