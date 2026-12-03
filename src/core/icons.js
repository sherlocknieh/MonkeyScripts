// 插件图标统一放 src/assets/icons，这里按用途命名导出原始 SVG 文本。
// 图标都用 currentColor，跟随按钮文字色；?raw 让 Vite 直接内联进产物，运行时不发请求。
// 新增图标：在 assets/icons 下加文件，再在这里登记一个键，不要在业务模块里内联 SVG。
import play from '../assets/icons/play.svg?raw';
import pause from '../assets/icons/pause.svg?raw';
import regen from '../assets/icons/regen.svg?raw';
import chevron from '../assets/icons/chevron.svg?raw';
import download from '../assets/icons/download.svg?raw';
import close from '../assets/icons/close.svg?raw';
import synth from '../assets/icons/synth.svg?raw';
import waiting from '../assets/icons/waiting.svg?raw';
import openExternal from '../assets/icons/open-external.svg?raw';
import plus from '../assets/icons/plus.svg?raw';
import clone from '../assets/icons/clone.svg?raw';
import fork from '../assets/icons/fork.svg?raw';
import merge from '../assets/icons/merge.svg?raw';

export const ICONS = {
    play,
    pause,
    regen,
    chevron,
    download,
    close,
    synth,
    waiting,
    openExternal,
    plus,
    clone,
    fork,
    merge,
};
