import { readFileSync } from 'node:fs';
import { defineConfig } from 'vite';
import monkey from 'vite-plugin-monkey';
import { MATCH_PATTERNS } from './src/core/sites.js';

const ICON_SVG = readFileSync(new URL('./src/assets/icon.svg', import.meta.url), 'utf8');

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [
    monkey({
      entry: 'src/main.js',
      build: { fileName: 'nsfw-tools.user.js' },
      userscript: {
        name: 'NSFW Tools',
        namespace: 'https://github.com/sherlocknieh/',
        version: '2026.12.06.0400',
        description: '增强一些XX网站的浏览体验；接管思畅 AI 朗读与聊天增强',
        icon: 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(ICON_SVG),
        downloadURL: 'https://raw.githubusercontent.com/sherlocknieh/NSFW/main/dist/nsfw-tools.user.js',
        updateURL: 'https://raw.githubusercontent.com/sherlocknieh/NSFW/main/dist/nsfw-tools.user.js',
        match: MATCH_PATTERNS,
        grant: ['GM_openInTab'],
      },
    }),
  ],
  server: {
    open: true,
  },
});
