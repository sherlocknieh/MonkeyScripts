// imagefree 生成器的提示词直传：Venice 代码块入口把代码文本塞进 URL hash，imagefree 页面读取后填进输入框。
// 用 hash 而不是 query：长提示词不会撞到服务器请求行长度上限，也不会出现在访问日志里。
export const PROMPT_HASH_KEY = 'nsfw_prompt';

const IMAGEFREE_ORIGIN = 'https://imagefree.org';
const IMAGEFREE_PATH = '/zh/';
const PROMPT_HASH_PREFIX = `#${PROMPT_HASH_KEY}=`;

// base64url 比 encodeURIComponent 短得多（中文 3 字节只占 4 个字符），也不需要在 hash 里再转义
function encodeBase64Url(text) {
    const bytes = new TextEncoder().encode(text);
    let binary = '';
    for (const byte of bytes) binary += String.fromCharCode(byte);
    return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function decodeBase64Url(value) {
    const base64 = value.replace(/-/g, '+').replace(/_/g, '/');
    const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4);
    const binary = atob(padded);
    return new TextDecoder().decode(Uint8Array.from(binary, char => char.charCodeAt(0)));
}

export function buildImagefreePromptUrl(prompt) {
    return `${IMAGEFREE_ORIGIN}${IMAGEFREE_PATH}${PROMPT_HASH_PREFIX}${encodeBase64Url(prompt)}`;
}

// 只认本脚本自己的 hash 格式；分享链接的 ?prompts= 与其它 hash 一律忽略
export function readImagefreePrompt(hash = window.location.hash) {
    if (!hash.startsWith(PROMPT_HASH_PREFIX)) return '';
    const value = hash.slice(PROMPT_HASH_PREFIX.length);
    if (!value) return '';
    try {
        return decodeBase64Url(value);
    } catch {
        return '';
    }
}
