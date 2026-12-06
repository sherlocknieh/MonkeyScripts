/**
 * 自建 userscript 构建插件，替代 vite-plugin-monkey。
 *
 * 只做两件事：
 * 1. 把入口按 Vite lib 模式打成单文件 IIFE（`import.meta.glob` 与资源内联仍由 Vite 处理）；
 * 2. 在产物顶部生成 `==UserScript==` 元数据块，并按代码里实际用到的全局补 `@grant`。
 *
 * 不走 serve 注入，因此没有「往页面插 localhost <script>」这一步，站点 CSP 不会拦；
 * 调试统一用 `npm run dev:csp`（见 docs/development.md）。
 */
import project from '../project.config.js';

// 元数据字段顺序；未列出的键按对象里的顺序追加在后面
const ATTRIBUTE_ORDER = [
    'name',
    'namespace',
    'version',
    'author',
    'description',
    'license',
    'copyright',
    'icon',
    'iconURL',
    'icon64',
    'icon64URL',
    'defaulticon',
    'homepage',
    'homepageURL',
    'website',
    'source',
    'supportURL',
    'downloadURL',
    'updateURL',
    'include',
    'match',
    'exclude',
    'exclude-match',
    'require',
    'resource',
    'sandbox',
    'tag',
    'connect',
    'grant',
    'inject-into',
    'run-at',
    'compatible',
    'incompatible',
    'noframes',
    'unwrap',
];

// 扫描产物里实际引用的脚本管理器全局，自动补 @grant
const GRANT_PATTERN = /\b(?:GM_[A-Za-z0-9_]+|unsafeWindow)\b/g;

function toValues(value) {
    if (Array.isArray(value)) {
        return value.filter((item) => typeof item === 'string' && item.trim());
    }
    if (typeof value === 'string' && value.trim()) return [value];
    return [];
}

function collectAttributes(userscript) {
    const rows = [];
    const used = new Set();

    for (const key of ATTRIBUTE_ORDER) {
        for (const value of toValues(userscript[key])) {
            rows.push([key, value]);
            used.add(key);
        }
    }

    // 未来新增的字段不静默丢掉；插在已知字段之后
    for (const [key, value] of Object.entries(userscript)) {
        if (used.has(key) || key === '$extra') continue;
        for (const item of toValues(value)) rows.push([key, item]);
    }

    return rows;
}

function sortGrants(grants) {
    return [...new Set(grants)].sort();
}

function renderHeader(userscript) {
    const rows = collectAttributes(userscript);
    const width = Math.max(...rows.map(([key]) => key.length)) + 2;

    return [
        '// ==UserScript==',
        ...rows.map(([key, value]) => `// @${key.padEnd(width)}${value}`.trimEnd()),
        '// ==/UserScript==',
    ].join('\n');
}

export default function userscript(options) {
    const { entry, build = {}, userscript: metadata = {} } = options;
    const fileName = build.fileName ?? project.fileName;

    return {
        name: 'userscript',
        apply: 'build',
        config() {
            return {
                build: {
                    target: 'esnext',
                    modulePreload: false,
                    // 与旧构建链一致：产物不压缩，dist 的 diff 才看得清；需要压缩时改这里
                    minify: false,
                    rolldownOptions: {
                        // 不把模块边界注释写进产物，和旧构建链的输出保持一致
                        experimental: { attachDebugInfo: 'none' },
                        output: {
                            intro: "'use strict'",
                            comments: false,
                        },
                    },
                    lib: {
                        entry,
                        formats: ['iife'],
                        name: '__expose__',
                        fileName: () => fileName,
                    },
                },
            };
        },
        generateBundle(_outputOptions, bundle) {
            for (const item of Object.values(bundle)) {
                if (item.type !== 'chunk' || !item.isEntry) continue;
                const detected = item.code.match(GRANT_PATTERN) ?? [];
                const grants = sortGrants([...toValues(metadata.grant), ...detected]);
                item.code = `${renderHeader({ ...metadata, grant: grants })}\n\n${item.code}`;
            }
        },
    };
}
