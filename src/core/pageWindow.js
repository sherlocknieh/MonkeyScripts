// 本脚本声明了 @grant（GM_openInTab），脚本管理器会把代码放进沙箱运行：
// 沙箱里的 window 不是页面自己的 window，替换 window.fetch 拦不到页面请求。
// 需要覆盖页面网络层时统一从这里取页面 window；没有脚本管理器环境时退回 window。
export const pageWindow = typeof unsafeWindow !== 'undefined' ? unsafeWindow : window;
