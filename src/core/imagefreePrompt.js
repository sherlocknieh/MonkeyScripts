// imagefree 生成器的提示词直传：Venice 代码块入口把代码文本塞进 URL hash，imagefree 页面读取后填进输入框。
// 用 hash 而不是 query：长提示词不会撞到服务器请求行长度上限，也不会出现在访问日志里。
export const PROMPT_HASH_KEY = 'nsfw_prompt';

const IMAGEFREE_ORIGIN = 'https://imagefree.org';
const IMAGEFREE_PATH = '/zh/';
const PROMPT_HASH_PREFIX = `#${PROMPT_HASH_KEY}=`;
// base64url 只含这些字符；纯文本里的中文和空格会被浏览器 percent-encode，不会命中
const BASE64URL_RE = /^[A-Za-z0-9_-]+$/;
// atob 成功不代表是文本，控制字符说明原值其实是纯文本
const CONTROL_CHAR_RE = /[\u0000-\u0008\u000B\u000C\u000E-\u001F]/;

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

function tryDecodeBase64Url(value) {
    try {
        const text = decodeBase64Url(value);
        // 无效 UTF-8 会变成替换字符，控制字符说明解出来的不是可读提示词
        if (text.includes('\uFFFD') || CONTROL_CHAR_RE.test(text)) return '';
        return text;
    } catch {
        return '';
    }
}

function decodePlainText(value) {
    // 浏览器会把 hash 里的中文和空格 percent-encode；手写链接也可能已经是编码后的
    try {
        return decodeURIComponent(value);
    } catch {
        return value;
    }
}

// 只认本脚本自己的 hash 格式；分享链接的 ?prompts= 与其它 hash 一律忽略。
// 兼容两种取值：base64url（脚本生成）与纯文本（如 #nsfw_prompt=你好）。
// 纯文本若恰好长得像合法 base64url 且能解出可读文本，会被当作 base64url（如 TWFu → Man）。
export function readImagefreePrompt(hash = window.location.hash) {
    if (!hash.startsWith(PROMPT_HASH_PREFIX)) return '';
    const value = hash.slice(PROMPT_HASH_PREFIX.length);
    if (!value) return '';
    if (value.length % 4 !== 1 && BASE64URL_RE.test(value)) {
        const decoded = tryDecodeBase64Url(value);
        if (decoded) return decoded;
    }
    return decodePlainText(value);
}
