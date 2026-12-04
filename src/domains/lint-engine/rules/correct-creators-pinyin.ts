import { defineRule } from "../../../services/lint/rule-base";
import { capitalizeFirstLetter } from "../../../utils/str";

export const CorrectCreatorsPinyin = defineRule({
  id: "correct-creators-pinyin",
  scope: "field",
  targetItemField: "creators",

  apply({ item }) {
    const creators = item.getCreators();
    let changed = false;
    const newCreators = creators.map((c) => {
      const updated = correctCreatorPinyin({ ...c });
      if (updated.firstName !== c.firstName || updated.lastName !== c.lastName) {
        changed = true;
      }
      return updated;
    });
    if (changed) {
      item.setCreators(newCreators);
    }
  },
});

/* eslint-disable antfu/consistent-list-newline */
const WESTERN_NAMES = new Set([
  "alice", "tina", "nina", "lina", "mina", "dana", "shane", "faye", "celine", "marine",
  "bale", "gale", "dale", "gene", "rose", "diane", "anne",
  "mike", "luke", "kate", "pete", "june", "jane", "lane", "kane", "dane", "zane", "jude",
  "alan", "owen", "sean", "dean", "maya", "mika", "kana", "hana", "kenji", "yuji", "shinji", "koji",
  "susan", "megan", "karen", "dylan", "milan", "aria", "mila", "lila", "elena", "sara", "tara",
  "lara", "clara", "laura", "paula", "maria", "julia", "diana", "fiona", "lisa", "rita", "mona", "lena", "nora",
]);

const CHINESE_COMPOUND_SURNAMES = new Set([
  "ouyang", "shangguan", "situ", "sima", "zhuge", "dugu", "murong", "huangfu", "yuchi",
  "gongsun", "zhangsun", "zhongsun", "xuanyuan", "linghu", "dongfang", "nangong", "ximen",
  "baili", "dongguo", "duanmu", "wuma", "gongyang", "tantai", "gongye", "zongzheng", "puyang",
  "chunyu", "chanyu", "taishu", "shentu", "zhongli", "yuwen", "xianyu", "sikong", "luqiu", "lvqiu",
]);
/* eslint-enable antfu/consistent-list-newline */

function isChinesePinyinSurname(lastName: string): boolean {
  const cleaned = lastName.trim().toLowerCase().replace(/\s+/g, "");
  if (!cleaned)
    return false;
  return isValidPinyinSegment(cleaned) || CHINESE_COMPOUND_SURNAMES.has(cleaned);
}

export function correctCreatorPinyin(creator: _ZoteroTypes.Item.Creator) {
  if (creator.fieldMode !== 0)
    return creator;

  if (!creator.firstName || !creator.lastName)
    return creator;

  if (WESTERN_NAMES.has(creator.firstName.trim().toLowerCase()))
    return creator;

  if (!isChinesePinyinSurname(creator.lastName))
    return creator;

  if (/[\s.-]/.test(creator.firstName))
    return creator;

  const firstNamePinyin = splitPinyin(creator.firstName);
  if (firstNamePinyin.length > 0) {
    creator.firstName = firstNamePinyin[0];
  }
  return creator;
}

// prettier-ignore
const pinyinArray = [
  "ba pa ma fa da ta na la ga ka ha za ca sa zha cha sha a",
  "bo po mo fo o",
  "me de te ne le ge ke he ze ce se zhe che she re e",
  "bai pai mai dai tai nai lai gai kai hai zai cai sai zhai chai shai ai",
  "bei pei mei fei dei tei nei lei gei kei hei zei zhei shei ei",
  "bao pao mao dao tao nao lao gao kao hao zao cao sao zhao chao shao rao ao",
  "pou mou fou dou tou nou lou gou kou hou zou cou sou zhou chou shou rou ou",
  "ban pan man fan dan tan nan lan gan kan han zan can san zhan chan shan ran an",
  "bang pang mang fang dang tang nang lang gang kang hang zang cang sang zhang chang shang rang ang",
  "ben pen men fen den nen gen ken hen zen cen sen zhen chen shen ren en",
  "beng peng meng feng deng teng neng leng geng keng heng zeng ceng seng zheng cheng sheng reng eng",
  "dong tong nong long gong kong hong zong cong song zhong chong rong",
  "bu pu mu fu du tu nu lu gu ku hu zu cu su zhu chu shu ru wu",
  "gua kua hua zhua chua shua rua wa",
  "duo tuo nuo luo guo kuo huo zuo cuo suo zhuo chuo shuo ruo wo",
  "guai kuai huai zhuai chuai shuai wai",
  "dui tui gui kui hui zui cui sui zhui chui shui rui wei",
  "duan tuan nuan luan guan kuan huan zuan cuan suan zhuan chuan shuan ruan wan",
  "guang kuang huang zhuang chuang shuang wang",
  "dun tun nun lun gun kun hun zun cun sun zhun chun shun run wen",
  "weng",
  "bi pi mi di ti ni li zi ci si zhi chi shi ri ji qi xi yi",
  "dia lia jia qia xia ya",
  "bie pie mie die tie nie lie jie qie xie ye",
  "biao piao miao diao tiao niao liao jiao qiao xiao yao",
  "miu diu niu liu jiu qiu xiu you",
  "bian pian mian dian tian nian lian jian qian xian yan",
  "niang liang jiang qiang xiang yang",
  "bin pin min nin lin jin qin xin yin",
  "bing ping ming ding ting ning ling jing qing xing ying",
  "jiong qiong xiong yong",
  "nü lü nv lv ju qu xu yu",
  "nüe lüe nve lve jue que xue yue",
  "juan quan xuan yuan",
  "jun qun xun yun",
].flatMap(item => item.split(" ").filter(Boolean));

const pinyinSet = new Set(pinyinArray);

export function splitPinyin(inputPinyin: string): string[] {
  const result: string[] = [];
  backtrack(inputPinyin, 0, [], result);
  return result.sort((a, b) => a.length - b.length);
}

function isValidPinyinSegment(segment: string): boolean {
  return pinyinSet.has(segment);
}

function backtrack(pinyin: string, start: number, currentSegments: string[], result: string[]) {
  if (start === pinyin.length) {
    result.push(currentSegments.join(" "));
    return;
  }

  // Chinese names rarely exceed 2 syllables for given name or 2 syllables for surname
  if (currentSegments.length >= 2) {
    return;
  }

  // 如果当前字符是空格，优先以空格分词
  if (pinyin[start] === " ") {
    backtrack(pinyin, start + 1, currentSegments, result);
    return;
  }

  for (let end = Math.min(pinyin.length, start + 6); end >= start + 1; end--) {
    const segment = pinyin.substring(start, end);
    if (isValidPinyinSegment(segment.toLowerCase())) {
      currentSegments.push(capitalizeFirstLetter(segment));
      backtrack(pinyin, end, currentSegments, result);
      currentSegments.pop();
    }
  }
}
