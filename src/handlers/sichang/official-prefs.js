// 官方账号里已经存了 TTS 默认音色和语速（/api/me/preferences），
// 脚本之前用自己的默认值，和官网不一致。这里只做一次同步：
// - 用户没手动选过音色时，采用官方默认音色；
// - 手动「合成语音」沿用官方语速，官方朗读请求本来就带自己的 rate。
import { PREFERENCES_PATH, VOICE_STORE_KEY } from './constants.js';
import { requestJson } from './conversation-api.js';
import { VOICE_LABELS } from './voices.js';

const MIN_RATE = 0.5;
const MAX_RATE = 2;

function matchVoice(name) {
    const raw = String(name || '').trim();
    if (!raw) return '';
    if (VOICE_LABELS.has(raw)) return raw;
    for (const [id, label] of VOICE_LABELS) {
        if (label === raw || label.startsWith(raw) || label.includes(raw)) return id;
    }
    return '';
}

export function createOfficialPrefs(host) {
    let cancelled = false;

    async function apply() {
        let preferences;
        try {
            preferences = await requestJson(PREFERENCES_PATH);
        } catch {
            return;
        }
        if (cancelled) return;
        const tts = preferences?.tts;
        if (!tts) return;

        let saved = null;
        try {
            saved = localStorage.getItem(VOICE_STORE_KEY);
        } catch {}
        // 已手动选过音色就不覆盖，只填补默认值
        if (!saved && tts.defaultVoice) {
            const voice = matchVoice(tts.defaultVoice);
            const options = host.ui?.voice?.options;
            if (voice && options && [...options].some(option => option.value === voice)) {
                host.ui.voice.value = voice;
            }
        }

        const rate = Number(tts.rate);
        if (Number.isFinite(rate) && rate > 0) {
            host.synthesisRate = Math.min(MAX_RATE, Math.max(MIN_RATE, rate));
        }
    }

    apply();
    return {
        api: {},
        dispose: () => {
            cancelled = true;
        },
    };
}
