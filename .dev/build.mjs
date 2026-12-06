#!/usr/bin/env node
/**
 * 构建入口：先把 vite.config.js 的版本号改成当前日期时间，再执行 vite build。
 * `npm run build` 即「升版本 + 构建」；提交钩子与发布脚本也走这里。
 *
 * 参数:
 *   --no-bump  不改版本号，按现有版本直接构建（只验证用）
 *   --dry-run  只打印将要使用的版本号，不改文件也不构建
 * 其余参数透传给 vite build（如 --watch、--outDir）。
 */
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { nextVersion, readVersion, writeVersion } from './version.mjs';
import project from '../project.config.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CONFIG_PATH = path.join(root, 'vite.config.js');
const DIST_PATH = path.join(root, 'dist', project.fileName);
// 直接跑本地 vite，避免 npm run build 递归调用自己
const VITE_BIN = path.join(root, 'node_modules/vite/bin/vite.js');

const argv = process.argv.slice(2);
const noBump = argv.includes('--no-bump') || process.env.US_NO_BUMP === '1';
const dryRun = argv.includes('--dry-run');
const passthrough = argv.filter((arg) => arg !== '--no-bump' && arg !== '--dry-run');

const current = readVersion(CONFIG_PATH);
if (!current) {
    console.error('未能在 vite.config.js 中找到 userscript.version');
    process.exit(1);
}

const version = noBump ? current.version : nextVersion(current.version);

console.log(`当前版本: ${current.version}`);
console.log(`构建版本: ${version}${noBump ? ' (--no-bump，不改配置)' : ''}`);
if (dryRun) {
    process.exit(0);
}

if (!noBump) {
    writeVersion(CONFIG_PATH, current.source, version);
}

// 构建失败或产物版本不对时把配置还原，避免留下未构建成功的版本号
function restoreConfig() {
    if (!noBump) writeVersion(CONFIG_PATH, current.source, current.version);
}

console.log('\n▶ 构建产物 (vite build)');
const built = spawnSync(process.execPath, [VITE_BIN, 'build', ...passthrough], {
    cwd: root,
    stdio: 'inherit',
});
if (built.status !== 0) {
    restoreConfig();
    console.error('\n✗ 构建失败，已还原 vite.config.js');
    process.exit(built.status ?? 1);
}

// 产物头部版本号必须与配置一致，避免发布出旧版本
const distVersion = readFileSync(DIST_PATH, 'utf8').match(/\/\/ @version\s+(\S+)/)?.[1];
if (distVersion !== version) {
    restoreConfig();
    console.error(`\n✗ 构建产物版本号不一致: 期望 ${version}, 实际 ${distVersion}`);
    process.exit(1);
}

console.log(`\n✓ 版本 ${version} 就绪`);
