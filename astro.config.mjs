// @ts-check
import { defineConfig } from 'astro/config';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  // Placeholder until the real domain is chosen. Used for canonical URLs, sitemap and share images.
  site: 'https://sum-and-substance.byron-1.workers.dev',
  trailingSlash: 'ignore',
  build: { format: 'directory' },
  vite: { plugins: [tailwindcss()] },
});
