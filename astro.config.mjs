// @ts-check
import { defineConfig } from 'astro/config';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  // Preview URL. Change to the real domain at launch. Used for canonical URLs, sitemap and share images.
  site: 'https://byron-1.scott-971.workers.dev',
  trailingSlash: 'ignore',
  build: { format: 'directory' },
  vite: { plugins: [tailwindcss()] },
});
