import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  base: './',
  plugins: [react()],
  server: { watch: { ignored: ['**/.npm-cache/**', '**/test-results/**'] } },
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (/three\/examples\/jsm\/(loaders\/(OBJ|STL|GLTF|DRACO)Loader|libs\/meshopt_decoder)/.test(id)) return 'model-loaders';
          if (id.endsWith('/three/build/three.core.js')) return 'three-core';
          if (id.includes('/node_modules/three/')) return 'three-renderer';
        },
      },
    },
  },
  test: { include: ['src/**/*.test.ts'] },
});
