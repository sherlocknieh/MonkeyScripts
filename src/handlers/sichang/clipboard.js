// 面板/提示词/建议行共用一份复制实现：Clipboard API 不可用时退回隐藏 textarea。
const RESET_MS = 1500;

export async function copyText(text) {
    try {
        await navigator.clipboard.writeText(text);
        return true;
    } catch {}
    const area = document.createElement('textarea');
    area.value = text;
    area.style.cssText = 'position:fixed;top:-1000px;left:0;opacity:0;';
    document.body.appendChild(area);
    area.select();
    let copied = false;
    try {
        copied = document.execCommand('copy');
    } catch {}
    area.remove();
    return copied;
}

// 复制按钮统一显示「复制」；成功后短暂显示「已复制」
export async function copyWithFeedback(button, text) {
    await copyText(text);
    button.textContent = '已复制';
    window.setTimeout(() => {
        button.textContent = '复制';
    }, RESET_MS);
}
