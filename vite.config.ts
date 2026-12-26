import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  // Relative asset paths work both in local Windows hosting and GitHub Pages project sites.
  base: './',
});
