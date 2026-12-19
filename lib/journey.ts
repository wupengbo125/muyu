// 西游取经：40 关固定配置，耗时单位小时，累计目标逐关相加（共 365 小时）。
export interface JourneyLevel {
  id: number;
  name: string;
  hours: number;
  summary: string;
  image: string;
}

const raw: [string, number, string][] = [
  ['五行山收悟空', 7, '唐僧揭去五行山封条，收下压了五百年的孙悟空。'],
  ['观音院失袈裟', 13, '观音院老僧贪图袈裟，黑风山妖风卷走宝贝。'],
  ['黑风山斗熊罴怪', 8, '悟空化作仙丹，钻进黑熊精腹中逼它还袈裟。'],
  ['高老庄收八戒', 5, '高老庄招亲的猪妖，原是贬下凡的天蓬元帅。'],
  ['浮屠山遇乌巢禅师', 11, '乌巢禅师授《心经》，一路持诵，心魔渐息。'],
  ['黄风岭', 7, '黄风怪一口三昧神风，吹得行者睁不开眼。'],
  ['流沙河收沙僧', 13, '流沙河八百里弱水，卷帘大将皈依，师徒四人聚齐。'],
  ['四圣试禅心', 6, '黎山老母与三菩萨化作母女，试师徒禅心。'],
  ['五庄观人参果', 10, '偷吃人参果、推倒果树，观音净瓶救活仙根。'],
  ['三打白骨精', 12, '白骨精三变人形，悟空三打，唐僧一纸贬书。'],
  ['宝象国黄袍怪', 7, '黄袍怪摄走百花羞，八戒沙僧败阵，行者回身降妖。'],
  ['平顶山莲花洞', 9, '金角银角五件宝贝，悟空装天、换葫芦、骗绳索。'],
  ['乌鸡国', 5, '国王魂魄托梦，井底捞尸，一粒还魂丹救回真君。'],
  ['火云洞红孩儿', 13, '圣婴大王三昧真火，观音天罡刀化作莲台收服。'],
  ['黑水河', 7, '鼍龙占河，西海龙王太子摩昂擒妖还河。'],
  ['车迟国斗法', 11, '求雨、坐禅、隔板猜物、砍头剖腹，三仙尽败。'],
  ['通天河', 6, '灵感大王索童男童女，观音鱼篮收金鱼。'],
  ['金兜山青牛精', 13, '独角兕大王金刚镯收尽兵器，老君芭蕉扇收回。'],
  ['女儿国', 8, '西梁女国子母河，落胎泉解胎，女王愿以国相托。'],
  ['琵琶洞蝎子精', 10, '蝎子精倒马毒桩，昴日星官一唱降妖。'],
  ['真假美猴王', 5, '六耳猕猴假冒行者，谛听不敢言，如来识破。'],
  ['火焰山借芭蕉扇', 12, '三调芭蕉扇，一扇熄火，二扇生风，三扇下雨。'],
  ['祭赛国金光寺', 7, '佛宝舍利被盗，碧波潭九头虫夺宝，悟空夺回。'],
  ['小雷音寺黄眉怪', 9, '假佛祖黄眉童子金铙扣人，弥勒收归座下。'],
  ['朱紫国', 13, '国王病相思，悟空行医，揭榜医龙马，救回金圣宫。'],
  ['盘丝洞七蜘蛛精', 6, '七仙姑濯垢泉，悟空变鹰叼衣，掀翻盘丝洞。'],
  ['黄花观百眼魔君', 11, '百眼金光罩人，毗蓝婆菩萨绣针破金光。'],
  ['狮驼岭三魔王', 7, '青狮白象大鹏三妖据岭，如来亲至收鹏。'],
  ['比丘国救儿童', 13, '国丈要小儿心肝，寿星收白鹿，狐狸精现形。'],
  ['无底洞老鼠精', 8, '金鼻白毛老鼠精摄僧，李靖哪吒押回天庭。'],
  ['灭法国', 5, '国王杀僧，悟空夜剃满朝头发，国王悔悟改国号。'],
  ['凤仙郡求雨', 10, '郡侯推倒斋供，米山面山金锁，悟空劝善回天。'],
  ['玉华州收徒传艺', 12, '三王子拜师，兵器被黄狮精盗，太乙救苦收九灵。'],
  ['金平府犀牛精', 7, '三犀牛假佛偷油，四木禽星角木蛟等擒妖。'],
  ['天竺国玉兔精', 13, '玉兔假公主抛绣球，太阴星君收归月宫。'],
  ['铜台府地灵县', 6, '寇员外斋僧遇害，悟空走地府，还魂昭雪。'],
  ['凌云渡脱胎换骨', 9, '无底船渡凌云，唐僧脱去凡胎，见佛真身。'],
  ['灵山取得真经', 11, '大雷音寺拜佛，阿傩伽叶索人事，无字真经换有字。'],
  ['通天河老鼋问寿', 7, '老鼋驮经回东土，问寿未答，经书落水晒经石。'],
  ['返回东土、功德圆满', 13, '真经送抵长安，师徒受封，八部天龙各归本位。'],
];

export const JOURNEY_HOURS = raw.reduce((sum, [, hours]) => sum + hours, 0); // 365
export const JOURNEY_CYCLE_SECONDS = JOURNEY_HOURS * 3600;
export const JOURNEY_LEVELS: JourneyLevel[] = raw.map(([name, hours, summary], index) => ({
  id: index + 1,
  name,
  hours,
  summary,
  image: `/journey/${String(index + 1).padStart(2, '0')}.jpg`,
}));
export const JOURNEY_LEVEL_COUNT = JOURNEY_LEVELS.length;

// 每关的累计目标（秒）。
export const JOURNEY_TARGETS: number[] = (() => {
  let total = 0;
  return raw.map(([, hours]) => (total += hours * 3600));
})();

export interface JourneyState {
  seconds: number;
  roundsCompleted: number;
  round: number;
  roundCleared: number;
  totalCleared: number;
  roundSeconds: number;
  current: JourneyLevel;
  currentTarget: number;
  currentDone: number;
  nextAt: number;
  levelRemain: number;
  /** 是否至少完整走完过一轮（roundsCompleted > 0） */
  completed: boolean;
}

export function journeyState(seconds: number): JourneyState {
  const value = Math.max(0, Math.floor(seconds));
  const roundsCompleted = Math.floor(value / JOURNEY_CYCLE_SECONDS);
  const round = roundsCompleted + 1;
  const roundSeconds = value % JOURNEY_CYCLE_SECONDS;
  let roundCleared = 0;
  while (roundCleared < JOURNEY_TARGETS.length && roundSeconds >= JOURNEY_TARGETS[roundCleared]) {
    roundCleared += 1;
  }
  const totalCleared = roundsCompleted * JOURNEY_LEVEL_COUNT + roundCleared;
  const current = JOURNEY_LEVELS[roundCleared];
  const base = roundCleared > 0 ? JOURNEY_TARGETS[roundCleared - 1] : 0;
  const target = JOURNEY_TARGETS[roundCleared];
  const currentTarget = target - base;
  const currentDone = Math.max(0, Math.min(roundSeconds - base, currentTarget));
  const levelRemain = Math.max(0, target - roundSeconds);
  return {
    seconds: value,
    roundsCompleted,
    round,
    roundCleared,
    totalCleared,
    roundSeconds,
    current,
    currentTarget,
    currentDone,
    nextAt: target,
    levelRemain,
    completed: roundsCompleted > 0,
  };
}

/** 根据 1-based 累计通关数反查所在轮次与关卡。 */
export function levelAtTotalCleared(totalCleared: number): { round: number; level: JourneyLevel } {
  const idx = Math.max(1, Math.floor(totalCleared)) - 1;
  const round = Math.floor(idx / JOURNEY_LEVEL_COUNT) + 1;
  const level = JOURNEY_LEVELS[idx % JOURNEY_LEVEL_COUNT];
  return { round, level };
}

/** 32-bit FNV-1a 哈希：将用户标识转为跨端一致的轻量数字种子。 */
export function hashSeed(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function hm(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds / 60));
  const hours = Math.floor(total / 60);
  const minutes = total % 60;
  if (hours > 0) return minutes > 0 ? `${hours} 小时 ${minutes} 分` : `${hours} 小时`;
  return `${minutes} 分`;
}
