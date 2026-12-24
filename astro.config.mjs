import { defineConfig } from 'astro/config';
import vercel from '@astrojs/vercel';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  // Vercel guarda cada página una hora y luego la regenera con los repos al día.
  adapter: vercel({ isr: { expiration: 60 * 60 } }),
  i18n: {
    locales: ['es', 'en'],
    defaultLocale: 'es',
  },
  vite: { plugins: [tailwindcss()] },
});
