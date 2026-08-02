import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  // Відносна база — щоб працювало і локально, і на GitHub Pages у підшляху.
  base: './',
  plugins: [react()],
});
