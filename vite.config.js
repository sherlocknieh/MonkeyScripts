import { readFileSync } from 'node:fs';
import { defineConfig } from 'vite';
import monkey from 'vite-plugin-monkey';
import { MATCH_PATTERNS } from './src/core/sites.js';

const ICON_SVG = readFileSync(new URL('./src/assets/icon.svg', import.meta.url), 'utf8');

// `npm run dev:csp` 的构建：脚本名加 server: 前缀，和正式版共存；
// 额外授予 GM_xmlhttpRequest 供 dev.mjs 的 loader 拉取最新产物。
// 不写 downloadURL/updateURL，避免脚本管理器把调试版更新成正式版。
const devBundle = process.env.NSFW_DEV_BUNDLE === '1';

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [
    monkey({
      entry: 'src/main.js',
      build: { fileName: 'nsfw-tools.user.js' },
      userscript: {
        name: devBundle ? 'server:MonkeyScripts' : 'MonkeyScripts',
        namespace: 'https://github.com/sherlocknieh/',
        // 版本号由 .dev/version.mjs 用正则读写，必须保留这行字面量
        version: '2026.12.06.2305',
        description: '为各类网站修补浏览体验的油猴脚本集',
        icon: 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(ICON_SVG),
        match: MATCH_PATTERNS,
        ...(devBundle
          ? {
              // loader 拉取最新产物用；不写 downloadURL/updateURL，避免调试版被正式版覆盖
              grant: ['GM_openInTab', 'GM_xmlhttpRequest'],
              connect: ['127.0.0.1', 'localhost'],
            }
          : {
              grant: ['GM_openInTab'],
              downloadURL: 'https://raw.githubusercontent.com/sherlocknieh/NSFW/main/dist/nsfw-tools.user.js',
              updateURL: 'https://raw.githubusercontent.com/sherlocknieh/NSFW/main/dist/nsfw-tools.user.js',
            }),
      },
    }),
  ],
  server: {
    open: true,
  },
});
