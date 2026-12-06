import project from '../project.config.js';
import ElementTracker from './core/ElementTracker.js';
import { HANDLER_MATCHES } from './core/sites.js';

// handler 入口自动收集：新增站点只要在 src/handlers/ 下放一个导出 manifest 的模块，
// 不用改这里。manifest = { id, order, init }，order 小者先初始化。
const HANDLER_MODULES = import.meta.glob(
    ['./handlers/*.js', './handlers/*/index.js'],
    { eager: true },
);

// 同一页面上可能同时装着主脚本和拆分出去的站点脚本：清理键按项目 id 命名空间隔离，
// 否则两者会互相拆掉对方的观察器和监听器。
const TEARDOWN_KEY = `__${project.id}_teardown__`;

const manifests = Object.values(HANDLER_MODULES)
    .map(module => module.manifest)
    .filter(Boolean)
    .sort((a, b) => a.order - b.order);

// handler 各自返回清理函数，这里统一登记；热更新或重复注入时按逆序执行
const disposers = [];
const runtime = { initialized: false };

function run(init) {
    const cleanup = init();
    if (typeof cleanup === 'function') disposers.push(cleanup);
}

function dispose() {
    for (const cleanup of disposers.splice(0).reverse()) {
        try {
            cleanup();
        } catch (error) {
            console.warn(`[${project.name}] 清理失败`, error);
        }
    }
    ElementTracker.disposeInstance();
    runtime.initialized = false;
}

// 初始化所有功能模块
function initialize() {
    if (runtime.initialized) dispose();
    runtime.initialized = true;
    for (const { id, init } of manifests) {
        // 没有登记站点不会报错，只是永远不会被 @match 注入；这里提示一次便于排查漏改
        if (!HANDLER_MATCHES[id]) {
            console.warn(`[${project.name}] handler ${id} 没有在 src/core/sites.js 登记站点`);
        }
        run(init);
    }
}

// 脚本管理器重新执行同一份脚本时，先拆掉上一轮的观察器、监听器和注入节点，
// 否则热更新会叠加出多份实例（背景播放还会重复包装原型方法）
const host = typeof unsafeWindow !== 'undefined' ? unsafeWindow : window;
if (typeof host[TEARDOWN_KEY] === 'function') host[TEARDOWN_KEY]();
initialize();
host[TEARDOWN_KEY] = dispose;
