/**
 * 版本号工具：生成、比较、读写 vite.config.js 里的 userscript.version。
 *
 * 版本号格式 YYYY.MM.DD.HHmm (本地时间)，便于按发布顺序比较。
 * 构建脚本、发布脚本与提交钩子共用这里的实现。
 */
import { readFileSync, writeFileSync } from 'node:fs';

export const VERSION_PATTERN = /(userscript:\s*\{[\s\S]*?version:\s*')([^']+)(')/;

const pad = (value) => String(value).padStart(2, '0');

// 本地时间拼成 YYYY.MM.DD.HHmm
export function formatVersion(date) {
    return [
        date.getFullYear(),
        pad(date.getMonth() + 1),
        pad(date.getDate()),
        `${pad(date.getHours())}${pad(date.getMinutes())}`,
    ].join('.');
}

// 逐段比较版本号，缺位按 0 处理
export function compareVersions(a, b) {
    const left = a.split('.').map(Number);
    const right = b.split('.').map(Number);
    for (let i = 0; i < Math.max(left.length, right.length); i += 1) {
        const x = left[i] ?? 0;
        const y = right[i] ?? 0;
        if (x !== y) return x < y ? -1 : 1;
    }
    return 0;
}

// 读出配置里的当前版本，同时返回原文供失败时还原
export function readVersion(configPath) {
    const source = readFileSync(configPath, 'utf8');
    const matched = source.match(VERSION_PATTERN);
    return matched ? { source, version: matched[2] } : null;
}

// 同一分钟内重复执行或系统时间回拨时顺延到更大的分钟，保证始终递增
export function nextVersion(previous, date = new Date()) {
    const cursor = new Date(date);
    let version = formatVersion(cursor);
    while (compareVersions(version, previous) <= 0) {
        cursor.setMinutes(cursor.getMinutes() + 1);
        version = formatVersion(cursor);
    }
    return version;
}

// 把新版本写回配置原文
export function writeVersion(configPath, source, version) {
    writeFileSync(
        configPath,
        source.replace(VERSION_PATTERN, (_match, prefix, _version, suffix) => `${prefix}${version}${suffix}`),
    );
}
