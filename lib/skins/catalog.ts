import type { FishSkin } from './types';

export const ROUND1_TREASURE_LEVELS = [2, 4, 6, 8, 10, 12, 14, 16, 18, 20, 22, 24, 26, 28, 30, 32, 34, 36, 38, 40] as const;
export const ROUND2_TREASURE_LEVELS = [] as const;

/**
 * 全部木鱼皮肤清单（新增 / 下架皮肤只需维护此文件）：
 * - 基础 / 典藏：纯净木鱼本体，无额外背光
 * - 史诗：木鱼本体 + 柔和单色氛围背光
 * - 传说：木鱼本体 + 宽幅双色呼吸光晕 + 专属敲击光波与微粒
 * - 至臻：木鱼本体 + 宽幅双色光晕 + 流转祥云彩光 + 专属敲击光波与微粒
 */
export const FISH_SKINS = [
  // 初始自带（唯一默认免费）
  {
    id: 'classic',
    name: '原木经典',
    tier: '基础',
    desc: '天然檀木，古朴温润',
    src: '/wooden-fish.png',
  },

  // 第 1 轮（7 关：第 2/6/12/18/25/33/40 关）
  {
    id: 'snow-jade',
    name: '寒山雪玉',
    tier: '史诗',
    desc: '冰种羊脂玉，淡墨山岚',
    src: '/wooden-fish-snow-jade.png',
    scene: {
      effect: 'glow',
      backdrop: 'radial-gradient(circle at 50% 50%, rgba(156, 197, 212, 0.24), transparent 68%)',
      accent: '#86b8ca',
      accentSoft: '#d2e8f0',
    },
  },
  {
    id: 'orchid-jade',
    name: '空谷幽兰',
    tier: '典藏',
    desc: '紫罗兰玉，银枝幽兰',
    src: '/skins/fish-orchid-jade.png?v=8',
  },
  {
    id: 'aurora',
    name: '极光幻璃',
    tier: '传说',
    desc: '极夜琉璃光，极光丝带流转',
    src: '/skins/fish-aurora.png?v=5',
    scene: {
      effect: 'aurora',
      backdrop: 'radial-gradient(circle at 50% 50%, rgba(74, 212, 178, 0.26) 0%, rgba(138, 112, 232, 0.16) 46%, transparent 72%)',
      accent: '#42cfa8',
      accentSoft: '#9b7ef5',
    },
  },
  {
    id: 'famille-rose',
    name: '粉彩百花',
    tier: '史诗',
    desc: '粉彩桃蝶，金边锦座',
    src: '/skins/fish-famille-rose.png?v=8',
    scene: {
      effect: 'glow',
      backdrop: 'radial-gradient(circle at 50% 50%, rgba(232, 178, 186, 0.22), transparent 68%)',
      accent: '#e09aa6',
      accentSoft: '#f6d8dc',
    },
  },
  {
    id: 'morning-dew',
    name: '朝露青荷',
    tier: '传说',
    desc: '碧水琉璃，青荷银露',
    src: '/skins/fish-morning-dew.png?v=7',
    scene: {
      effect: 'aurora',
      backdrop: 'radial-gradient(circle at 50% 50%, rgba(92, 206, 214, 0.26) 0%, rgba(164, 234, 238, 0.15) 46%, transparent 72%)',
      accent: '#62cad4',
      accentSoft: '#bef0f2',
    },
  },
  {
    id: 'sakura-crystal',
    name: '落樱琉璃',
    tier: '至臻',
    desc: '粉晶飞樱，珠帘莲座',
    src: '/skins/fish-sakura-crystal.png?v=8',
    scene: {
      effect: 'lotus',
      backdrop: 'radial-gradient(circle at 50% 50%, rgba(244, 158, 186, 0.30) 0%, rgba(252, 206, 224, 0.18) 46%, transparent 74%)',
      accent: '#f49eba',
      accentSoft: '#fce0ea',
    },
  },
  {
    id: 'lotus',
    name: '莲华仙境',
    tier: '至臻',
    desc: '羊脂金莲台，光莲灵萤环绕',
    src: '/skins/fish-lotus.png?v=7',
    scene: {
      effect: 'lotus',
      backdrop: 'radial-gradient(circle at 50% 50%, rgba(242, 190, 168, 0.30) 0%, rgba(246, 214, 158, 0.18) 46%, transparent 74%)',
      accent: '#e6b85c',
      accentSoft: '#f6b8c4',
    },
  },

  // 第 2 轮（3 关：第 14/27/40 关）
  {
    id: 'jade-magnolia',
    name: '玉兰凝香',
    tier: '典藏',
    desc: '冰青白玉，玉兰素穗',
    src: '/skins/fish-jade-magnolia.png?v=8',
  },
  {
    id: 'peach-pearl',
    name: '沧海明珠',
    tier: '传说',
    desc: '粉金珠母，银浪珠穗',
    src: '/skins/fish-peach-pearl.png?v=8',
    scene: {
      effect: 'prism',
      backdrop: 'radial-gradient(circle at 50% 50%, rgba(242, 192, 198, 0.26) 0%, rgba(252, 226, 206, 0.15) 46%, transparent 72%)',
      accent: '#f2c0c6',
      accentSoft: '#fce8dc',
    },
  },
  {
    id: 'prism-butterfly',
    name: '幻彩蝶梦',
    tier: '至臻',
    desc: '虹光蝶影，紫晶流苏',
    src: '/skins/fish-prism-butterfly.png?v=8',
    scene: {
      effect: 'prism',
      backdrop: 'radial-gradient(circle at 50% 50%, rgba(142, 186, 250, 0.30) 0%, rgba(206, 168, 250, 0.18) 46%, transparent 74%)',
      accent: '#8ebafa',
      accentSoft: '#cea8fa',
    },
  },

  // 第 3 轮及以后（每轮随机关卡藏宝 1 款）
  {
    id: 'white-camellia',
    name: '素雪山茶',
    tier: '至臻',
    desc: '凝脂白玉，素雪茶花流光',
    src: '/skins/fish-white-camellia.png?v=7',
    scene: {
      effect: 'prism',
      backdrop: 'radial-gradient(circle at 50% 50%, rgba(242, 236, 224, 0.34) 0%, rgba(196, 222, 240, 0.20) 46%, transparent 74%)',
      accent: '#d8ceb8',
      accentSoft: '#e4f0fa',
    },
  },
  {
    id: 'crane-cloud',
    name: '仙鹤祥云',
    tier: '传说',
    desc: '玉瓷祥云，白鹤青莲',
    src: '/skins/fish-crane-cloud.png?v=7',
    scene: {
      effect: 'aurora',
      backdrop: 'radial-gradient(circle at 50% 50%, rgba(142, 198, 224, 0.26) 0%, rgba(236, 226, 194, 0.15) 46%, transparent 72%)',
      accent: '#86c2de',
      accentSoft: '#efe6c6',
    },
  },
  {
    id: 'cloud-peony',
    name: '云裳牡丹',
    tier: '至臻',
    desc: '粉霞白玉，牡丹丝带',
    src: '/skins/fish-cloud-peony.png?v=8',
    scene: {
      effect: 'lotus',
      backdrop: 'radial-gradient(circle at 50% 50%, rgba(246, 178, 192, 0.30) 0%, rgba(254, 224, 230, 0.18) 46%, transparent 74%)',
      accent: '#f4a2b4',
      accentSoft: '#fde2e8',
    },
  },
  {
    id: 'moon-osmanthus',
    name: '月桂清露',
    tier: '传说',
    desc: '月白珠光，金桂流苏',
    src: '/skins/fish-moon-osmanthus.png?v=6',
    scene: {
      effect: 'sunburst',
      backdrop: 'radial-gradient(circle at 50% 50%, rgba(238, 202, 126, 0.26) 0%, rgba(252, 238, 196, 0.15) 46%, transparent 72%)',
      accent: '#e6be6a',
      accentSoft: '#faf0cc',
    },
  },
  {
    id: 'radiance',
    name: '霓裳梵光',
    tier: '至臻',
    desc: '七彩珠光环，棱镜星辉流转',
    src: '/skins/fish-radiance.png?v=8',
    scene: {
      effect: 'prism',
      backdrop: 'radial-gradient(circle at 50% 50%, rgba(232, 162, 245, 0.30) 0%, rgba(126, 206, 248, 0.18) 46%, transparent 74%)',
      accent: '#d88ef0',
      accentSoft: '#7bd8f8',
    },
  },
  {
    id: 'fairy-butterfly',
    name: '瑶池粉蝶',
    tier: '传说',
    desc: '彩蝶繁花，粉莲珠穗',
    src: '/skins/fish-fairy-butterfly.png?v=7',
    scene: {
      effect: 'prism',
      backdrop: 'radial-gradient(circle at 50% 50%, rgba(244, 176, 192, 0.26) 0%, rgba(248, 224, 186, 0.15) 46%, transparent 72%)',
      accent: '#f2acbe',
      accentSoft: '#fae2bc',
    },
  },
  {
    id: 'celestial-wisteria',
    name: '紫藤仙露',
    tier: '至臻',
    desc: '淡紫晶莹，紫藤珠帘',
    src: '/skins/fish-celestial-wisteria.png?v=7',
    scene: {
      effect: 'prism',
      backdrop: 'radial-gradient(circle at 50% 50%, rgba(192, 152, 236, 0.30) 0%, rgba(228, 206, 250, 0.18) 46%, transparent 74%)',
      accent: '#be92ec',
      accentSoft: '#e6d2fa',
    },
  },
  {
    id: 'peach-blossom',
    name: '十里桃花',
    tier: '至臻',
    desc: '桃晶飞瓣，粉莲飘带',
    src: '/skins/fish-peach-blossom.png?v=7',
    scene: {
      effect: 'lotus',
      backdrop: 'radial-gradient(circle at 50% 50%, rgba(248, 168, 178, 0.30) 0%, rgba(254, 218, 220, 0.18) 46%, transparent 74%)',
      accent: '#f6a4b0',
      accentSoft: '#fee0e4',
    },
  },
  {
    id: 'starlight-prism',
    name: '幻彩星穹',
    tier: '至臻',
    desc: '全息星尘粒子，冰青粉紫流光',
    src: '/skins/fish-starlight-prism.png?v=4',
    scene: {
      effect: 'prism',
      backdrop: 'radial-gradient(circle at 50% 50%, rgba(126, 218, 242, 0.30) 0%, rgba(196, 158, 244, 0.18) 46%, transparent 74%)',
      accent: '#7edaf2',
      accentSoft: '#d8aef6',
    },
  },
  {
    id: 'rainbow-chiffon',
    name: '霓裳羽衣',
    tier: '至臻',
    desc: '七彩珠光，霓裳仙带',
    src: '/skins/fish-rainbow-chiffon.png?v=8',
    scene: {
      effect: 'prism',
      backdrop: 'radial-gradient(circle at 50% 50%, rgba(220, 174, 246, 0.30) 0%, rgba(154, 222, 246, 0.18) 46%, transparent 74%)',
      accent: '#d8a6f6',
      accentSoft: '#9adcf6',
    },
  },
] as const satisfies readonly FishSkin[];

export type FishSkinId = (typeof FISH_SKINS)[number]['id'];
export const DEFAULT_FISH_SKIN: FishSkinId = 'classic';
