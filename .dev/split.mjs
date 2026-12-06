#!/usr/bin/env node
/**
 * 把某个 handler 拆成独立的油猴脚本项目。
 *
 * 用法: npm run split <handlerId> <目标目录> [显示名]
 * 例:   npm run split tekjam ../tekjam-tools "Tekjam Tools"
 *
 * 生成的项目自带同一套构建链（.dev/、vite.config.js），直接 npm i && npm run build 即可；
 * 站点匹配只保留目标 handler 的那几条。拆分后两个脚本互不影响，
 * 清理协议按 project.config.js 的 id 隔离，可以同时安装。
 */
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { HANDLER_MATCHES } from '../src/core/sites.js';
import project from '../project.config.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2).filter(arg => !arg.startsWith('--'));
const [id, target, displayName] = args;

function fail(message) {
    console.error(`✗ ${message}`);
    process.exit(1);
}

if (!id || !target) {
    fail('用法: npm run split <handlerId> <目标目录> [显示名]\n   例: npm run split tekjam ../tekjam-tools "Tekjam Tools"');
}
const matches = HANDLER_MATCHES[id];
if (!matches) {
    fail(`未知 handler: ${id}\n   可选: ${Object.keys(HANDLER_MATCHES).join(', ')}`);
}

// handler 入口：单文件 handler 与目录 handler 两种布局
const entry = [
    path.join('src', 'handlers', `${id}.js`),
    path.join('src', 'handlers', id, 'index.js'),
].find(candidate => existsSync(path.join(root, candidate)));
if (!entry) fail(`找不到 handler 入口（${id}）。请确认 src/handlers/${id}.js 或 src/handlers/${id}/index.js 存在`);

const dest = path.resolve(root, target);
if (existsSync(dest) && readdirSync(dest).length) {
    fail(`目标目录非空: ${dest}`);
}

const name = displayName?.trim() || id;
const fileName = `${id.toLowerCase()}.user.js`;
const thisProjectFile = readFileSync(path.join(root, 'package.json'), 'utf8');
const thisPackage = JSON.parse(thisProjectFile);

// 1. 代码：core、资源、入口和目标 handler
cpSync(path.join(root, 'src', 'core'), path.join(dest, 'src', 'core'), { recursive: true });
cpSync(path.join(root, 'src', 'assets'), path.join(dest, 'src', 'assets'), { recursive: true });
cpSync(path.join(root, 'src', 'main.js'), path.join(dest, 'src', 'main.js'));
mkdirSync(path.dirname(path.join(dest, entry)), { recursive: true });
cpSync(path.join(root, entry), path.join(dest, entry), { recursive: true });

// 2. 构建链：不复制 split.mjs 与 build 产物
mkdirSync(path.join(dest, '.dev'), { recursive: true });
for (const file of ['build.mjs', 'dev.mjs', 'release.mjs', 'userscript.mjs', 'version.mjs']) {
    cpSync(path.join(root, '.dev', file), path.join(dest, '.dev', file));
}
cpSync(path.join(root, '.dev', 'githooks'), path.join(dest, '.dev', 'githooks'), { recursive: true });
cpSync(path.join(root, 'vite.config.js'), path.join(dest, 'vite.config.js'));
cpSync(path.join(root, '.gitignore'), path.join(dest, '.gitignore'));

// 3. 站点匹配只保留目标 handler
writeFileSync(
    path.join(dest, 'src', 'core', 'sites.js'),
    [
        '// 从 ' + project.name + ' 拆分：只保留本脚本接管的站点。',
        '// 新增站点在这里加 @match 语法，并在对应 handler 里登记同名的 manifest.id。',
        'export const HANDLER_MATCHES = {',
        `    ${id}: [`,
        ...matches.map(match => `        '${match}',`),
        '    ],',
        '};',
        '',
        'export const MATCH_PATTERNS = [...new Set(Object.values(HANDLER_MATCHES).flat())];',
        '',
    ].join('\n'),
);

// 4. 项目身份
writeFileSync(
    path.join(dest, 'project.config.js'),
    [
        '// 项目身份的唯一真源：构建产物名、脚本名与仓库地址都从这里读。',
        'export default {',
        `    id: '${id}',`,
        `    name: '${name}',`,
        `    description: '由 ${project.name} 拆分出的站点脚本',`,
        `    fileName: '${fileName}',`,
        '    // 发布前改成你自己的仓库地址，@downloadURL / @updateURL 用它拼',
        `    repository: 'https://github.com/sherlocknieh/${id}',`,
        '};',
        '',
    ].join('\n'),
);

// 5. 包配置：名字换成新项目，依赖跟着源项目走
writeFileSync(
    path.join(dest, 'package.json'),
    JSON.stringify(
        {
            name: id.toLowerCase(),
            private: true,
            type: thisPackage.type,
            scripts: thisPackage.scripts,
            devDependencies: thisPackage.devDependencies,
        },
        null,
        4,
    ) + '\n',
);

writeFileSync(
    path.join(dest, 'README.md'),
    [
        `# ${name}`,
        '',
        `从 [${project.name}](${project.repository}) 拆分出的独立油猴脚本。`,
        '',
        '源码用 Vite 构建（原生 ES modules，无框架），产物为 `dist/' + fileName + '`。',
        '',
        '## 安装',
        '',
        `发布后地址形如 \`https://raw.githubusercontent.com/<你>/<仓库>/main/dist/${fileName}\`。`,
        '',
        '## 开发',
        '',
        '```bash',
        'npm install',
        'npm run build      # 升版本 + 构建',
        'npm run dev:csp    # 本地调试服务，改完代码刷新页面',
        'npm run release "feat: 首次发布"',
        '```',
        '',
        `新增站点：在 handler 里导出 manifest 后，把对应的 @match 写进 \`src/core/sites.js\`。`,
        '',
    ].join('\n'),
);

console.log(`✓ 已拆分 ${id} → ${dest}`);
console.log(`  脚本名: ${name}`);
console.log(`  产物:   dist/${fileName}`);
console.log(`  站点:   ${matches.join(', ')}`);
console.log('\n下一步:');
console.log('  cd ' + path.relative(process.cwd(), dest));
console.log('  npm install && npm run build');
