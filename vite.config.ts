import path from 'node:path';
import {fileURLToPath} from 'node:url';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import {defineConfig, type Plugin} from 'vite';
import {readContent, sharePageHtml, sharePages, siteUrl} from './scripts/share/share-pages.mjs';

/**
 * The dev server's share pages (s/…), so a link from "Share this view" works while developing. The production build writes the same
 * pages as files (scripts/build_share_pages.mjs). Read afresh on each request, so an edited lesson pack shows at once.
 */
const sharePagesInDev = (): Plugin => ({
  name: 'share-pages-dev',
  configureServer(server) {
    server.middlewares.use((request, response, next) => {
      const pathname = decodeURIComponent(new URL(request.url ?? '/', 'http://localhost').pathname).replace(/^\/+/, '');
      if (!pathname.startsWith('s/')) return next();
      const folder = pathname.endsWith('/') ? pathname : `${pathname}/`;
      const page = sharePages(readContent(path.dirname(fileURLToPath(import.meta.url)))).find((item) => decodeURIComponent(item.path) === folder.replace(/index\.html\/$/, ''));
      if (!page) return next();
      response.setHeader('Content-Type', 'text/html; charset=utf-8');
      response.end(sharePageHtml(page, siteUrl()));
    });
  },
});

export default defineConfig({
  base: './',
  publicDir: 'web',
  plugins: [react(), tailwindcss(), sharePagesInDev()],
  build: {
    outDir: 'dist',
    emptyOutDir: true,
  },
});
