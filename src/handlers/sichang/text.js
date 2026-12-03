// 文本切分与展示格式化：都是不碰 DOM、不碰音频状态的纯函数。
import { MAX_SEGMENT_CHARS } from './constants.js';

export function formatDuration(seconds) {
    const total = Math.max(0, Math.round(seconds));
    return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}

export function formatSegmentDuration(seconds) {
    if (seconds < 10) return `${seconds.toFixed(1)}s`;
    return formatDuration(seconds);
}

export function previewText(text) {
    // 只做标记清理和空白压缩，不按长度截断；显示宽度交给各行的 CSS 换行处理
    return text.replace(/\[[^\]]{1,10}\]/g, '').replace(/\s+/g, ' ').trim();
}

// 语音只该念正文：图片和裸网址整段去掉，Markdown 链接只留文字，HTML 标签不念。
// 纯函数，切分、重生成和「生成」按钮可用性都复用这一套规则，避免各处漏清理。
export function cleanSpeechText(text) {
    return String(text || '')
        // 图片连说明一起删：![说明](地址) 和引用式的 ![说明][id]
        .replace(/!\[[^\]]*\]\((?:<[^>]*>|[^()]|\([^()]*\))*\)/g, '')
        .replace(/!\[[^\]]*\]\[[^\]]*\]/g, '')
        .replace(/<img\b[^>]*>/gi, '')
        // 自动链接和 HTML 标签，先于裸网址处理，免得尖括号被当成标签的一部分
        .replace(/<(?:https?|ftp):\/\/[^>\s]*>/gi, '')
        // Markdown 引用式链接的定义行 [id]: 地址，整行删掉
        .replace(/^\s{0,3}\[[^\]]+\]:\s*\S+.*$/gm, '')
        .replace(/<br\s*\/?>/gi, '\n')
        // Markdown 链接保留文字、丢掉圆括号里的地址（地址允许一层嵌套括号和尖括号）
        .replace(/\[([^\]]*)\]\((?:<[^>]*>|[^()]|\([^()]*\))*\)/g, '$1')
        .replace(/\[([^\]]*)\]\[[^\]]*\]/g, '$1')
        // 裸网址整段删掉，但保留紧跟其后的句末标点，别把两句并成一句。
        // 只吃 ASCII 地址字符，遇到中文、括号和引号就停，避免把后文一起吞掉
        .replace(/(?:https?|ftp):\/\/[a-z0-9\-._~:/?#@!$&'*+,;=%]+|www\.[a-z0-9\-._~:/?#@!$&'*+,;=%]+/gi, url => {
            const trimmed = url.replace(/[.,;:!?]+$/, '');
            return url.slice(trimmed.length);
        })
        .replace(/<\/?[a-z][^>]*>/gi, '')
        // 删掉图片/网址后留下的连续空格收成一个，并去掉中文标点前的空格
        .replace(/[ \t]{2,}/g, ' ')
        .replace(/[ \t]+([，。；：！？、])/g, '$1');
}

// 先按句末标点和换行切开，再把短句攒到接近上限，避免一句话被硬生生截断
export function splitText(text) {
    const normalized = cleanSpeechText(text).replace(/\r/g, '').trim();
    if (!normalized) return [];
    const parts = normalized.split(/(?<=[。！？!?；;…\n])/).filter(part => part.trim());
    const chunks = [];
    let current = '';
    const flush = () => {
        if (current.trim()) chunks.push(current.trim());
        current = '';
    };
    for (let part of parts) {
        while (part.length > MAX_SEGMENT_CHARS) {
            flush();
            chunks.push(part.slice(0, MAX_SEGMENT_CHARS));
            part = part.slice(MAX_SEGMENT_CHARS);
        }
        if (current.length + part.length > MAX_SEGMENT_CHARS) flush();
        current += part;
    }
    flush();
    return chunks;
}

export function splitInHalf(text) {
    if (text.length < 40) return null;
    const middle = Math.floor(text.length / 2);
    // 尽量在标点处断开，找不到就硬切
    const before = text.lastIndexOf('，', middle);
    const cut = before > text.length * 0.3 ? before + 1 : middle;
    return [text.slice(0, cut), text.slice(cut)];
}
