// v4.5 historical greats (歷史名將). Real retired players who may join the offseason free-agent market at their peak,
// only in worlds that opted in. Names, birth years, bats/throws, positions, numbers and honors were checked against
// published sources (docs/LEGENDS.md). Ratings (world scale, 20-80) and the age they appear at are GAME ESTIMATES.
import {idHash} from './engine.js?v=52';

const ORIGIN = {MLB: 'INTL', NPB: 'JPN', KBO: 'KOR', CPBL: 'TWN'};
const LIST_URL = {
  MLB: 'https://en.wikipedia.org/wiki/List_of_members_of_the_Baseball_Hall_of_Fame',
  NPB: 'https://baseball-museum.or.jp/hall-of-famers/list/search/',
  KBO: 'https://www.gukjenews.com/news/articleView.html?idxno=2554504',
  CPBL: 'https://zh.wikipedia.org/wiki/台灣棒球名人堂',
};
const HONOR = {MLB: y => `美國棒球名人堂（${y} 年）`, NPB: y => `日本野球殿堂（${y} 年）`, KBO: n => `KBO 40 週年傳奇 40 人（第 ${n} 名）`, CPBL: y => typeof y === 'number' ? `台灣棒球名人堂（${y} 年）` : y};

// [key, name, born, bats, throws, positions, number, peak age, honor, ratings]
// Batters: contact, power, eye, speed, defense. Pitchers: stuff, control, movement, stamina.
const ROWS = {
  MLB: [
    ['ruth', 'Babe Ruth', 1895, 'L', 'L', 'RF LF', '3', 25, 1936, [70, 80, 80, 48, 50]],
    ['mays', 'Willie Mays', 1931, 'R', 'R', 'CF', '24', 33, 1979, [68, 75, 66, 66, 76]],
    ['aaron', 'Hank Aaron', 1934, 'R', 'R', 'RF LF CF', '44', 28, 1982, [70, 75, 62, 58, 63]],
    ['twilliams', 'Ted Williams', 1918, 'L', 'R', 'LF RF', '9', 28, 1966, [77, 76, 80, 42, 47]],
    ['gehrig', 'Lou Gehrig', 1903, 'L', 'L', '1B', '4', 25, 1939, [73, 78, 76, 48, 55]],
    ['jrobinson', 'Jackie Robinson', 1919, 'R', 'R', '2B 3B 1B LF', '42', 31, 1962, [70, 57, 70, 68, 68]],
    ['mantle', 'Mickey Mantle', 1931, 'S', 'R', 'CF', '7', 24, 1974, [69, 78, 78, 68, 60]],
    ['schmidt', 'Mike Schmidt', 1949, 'R', 'R', '3B 1B', '20', 25, 1995, [56, 78, 72, 56, 74]],
    ['bench', 'Johnny Bench', 1947, 'R', 'R', 'C', '5', 25, 1989, [62, 78, 66, 48, 78]],
    ['henderson', 'Rickey Henderson', 1958, 'R', 'L', 'LF CF', '24', 30, 2009, [65, 60, 77, 80, 62]],
    ['ripken', 'Cal Ripken Jr.', 1960, 'R', 'R', 'SS 3B', '8', 23, 2007, [66, 71, 64, 47, 73]],
    ['griffey', 'Ken Griffey Jr.', 1969, 'L', 'L', 'CF RF', '24', 27, 2016, [64, 79, 63, 60, 72]],
    ['wjohnson', 'Walter Johnson', 1887, 'R', 'R', 'SP', '', 25, 1936, [74, 74, 70, 80]],
    ['gibson', 'Bob Gibson', 1935, 'R', 'R', 'SP', '45', 33, 1981, [74, 67, 72, 80]],
    ['koufax', 'Sandy Koufax', 1935, 'R', 'L', 'SP', '32', 28, 1972, [79, 67, 70, 80]],
    ['rjohnson', 'Randy Johnson', 1963, 'R', 'L', 'SP', '51', 36, 2015, [80, 62, 68, 80]],
    ['pedro', 'Pedro Martinez', 1971, 'R', 'R', 'SP', '45', 27, 2015, [77, 71, 69, 72]],
    ['rivera', 'Mariano Rivera', 1969, 'R', 'R', 'RP', '42', 34, 2019, [64, 73, 74, 30]],
  ],
  NPB: [
    ['oh', '王貞治', 1940, 'L', 'L', '1B', '1', 32, 1994, [64, 77, 77, 45, 58]],
    ['nagashima', '長嶋茂雄', 1936, 'R', 'R', '3B', '3', 26, 1988, [67, 67, 60, 60, 64]],
    ['nomura', '野村克也', 1935, 'R', 'R', 'C', '19', 28, 1989, [57, 71, 58, 40, 65]],
    ['harimoto', '張本勳', 1940, 'L', 'L', 'LF', '10', 31, 1990, [72, 63, 65, 57, 42]],
    ['kyamamoto', '山本浩二', 1946, 'R', 'R', 'CF LF', '8', 33, 2008, [62, 70, 65, 53, 62]],
    ['kinugasa', '衣笠祥雄', 1947, 'R', 'R', '3B 1B', '3', 36, 1996, [58, 65, 54, 57, 62]],
    ['fukumoto', '福本豐', 1947, 'L', 'L', 'CF LF', '7', 32, 2002, [62, 53, 64, 80, 70]],
    ['ochiai', '落合博滿', 1953, 'R', 'R', '1B 3B 2B', '6', 32, 2011, [71, 73, 72, 41, 52]],
    ['furuta', '古田敦也', 1965, 'R', 'R', 'C', '27', 27, 2015, [65, 57, 58, 45, 75]],
    ['tatsunami', '立浪和義', 1969, 'L', 'R', '2B 3B SS', '3', 27, 2019, [63, 53, 61, 55, 62]],
    ['ichiro', '鈴木一朗', 1973, 'L', 'R', 'RF CF', '51', 22, 2025, [76, 57, 60, 71, 72]],
    ['hmatsui', '松井秀喜', 1974, 'L', 'R', 'CF RF LF', '55', 27, 2018, [65, 74, 73, 48, 55]],
    ['kaneda', '金田正一', 1933, 'L', 'L', 'SP', '34', 24, 1988, [72, 59, 65, 80]],
    ['inao', '稻尾和久', 1937, 'R', 'R', 'SP', '24', 21, 1993, [64, 71, 67, 80]],
    ['hyamada', '山田久志', 1948, 'R', 'R', 'SP', '17', 29, 2006, [60, 65, 63, 78]],
    ['murata', '村田兆治', 1949, 'R', 'R', 'SP', '29', 27, 2005, [67, 57, 61, 80]],
    ['higashio', '東尾修', 1950, 'R', 'R', 'SP', '21', 25, 2010, [56, 64, 63, 80]],
    ['nomo', '野茂英雄', 1968, 'R', 'R', 'SP', '11', 23, 2014, [74, 49, 62, 78]],
    ['ksasaki', '佐佐木主浩', 1968, 'R', 'R', 'RP', '22', 29, 2014, [72, 60, 63, 30]],
    ['msaito', '齋藤雅樹', 1965, 'R', 'R', 'SP', '11', 24, 2016, [62, 68, 67, 80]],
  ],
  KBO: [
    ['sundy', '宣銅烈', 1963, 'R', 'R', 'SP', '18', 27, 1, [69, 62, 65, 76]],
    ['choidw', '崔東原', 1958, 'R', 'R', 'SP', '11', 27, 2, [66, 64, 63, 80]],
    ['leejb', '李鍾範', 1970, 'R', 'R', 'SS CF RF LF', '7', 26, 3, [65, 61, 58, 76, 65]],
    ['leesy', '李承燁', 1976, 'L', 'L', '1B', '36', 26, 4, [61, 75, 65, 43, 56]],
    ['songjw', '宋津宇', 1966, 'L', 'L', 'SP', '21', 25, 5, [57, 62, 61, 76]],
    ['janghj', '張孝祚', 1956, 'L', 'L', 'RF LF', '10', 28, 6, [71, 53, 66, 55, 54]],
    ['yangjh', '梁埈赫', 1969, 'L', 'L', '1B RF LF', '10', 28, 7, [67, 65, 68, 48, 45]],
    ['koods', '具臺晟', 1969, 'L', 'L', 'RP', '15', 28, 8, [67, 61, 64, 40]],
    ['leekc', '李強喆', 1966, 'R', 'R', 'SP', '19', 25, 9, [60, 59, 62, 78]],
    ['jangjh', '張鍾勳', 1968, 'R', 'R', '1B SS', '35', 23, 10, [58, 71, 61, 47, 51]],
    ['leems', '李萬洙', 1958, 'R', 'R', 'C 1B', '22', 26, 12, [61, 67, 55, 39, 57]],
    ['jungmc', '鄭珉哲', 1972, 'L', 'R', 'SP', '23', 21, 13, [61, 61, 60, 76]],
    ['kimtk', '金泰均', 1982, 'R', 'R', '1B', '52', 33, 14, [67, 61, 69, 35, 49]],
    ['parkyt', '朴龍澤', 1979, 'L', 'R', 'LF CF RF', '33', 30, 15, [66, 56, 56, 57, 49]],
    ['kimys', '金龍洙', 1960, 'R', 'R', 'RP', '41', 34, 16, [60, 64, 62, 40]],
    ['parkko', '朴勍完', 1972, 'R', 'R', 'C', '26', 28, 23, [54, 67, 60, 40, 72]],
    ['kimjb', '金在博', 1954, 'R', 'R', 'SS 2B', '7', 30, 31, [62, 51, 57, 65, 71]],
  ],
  CPBL: [
    ['kuoyc', '郭源治', 1956, 'R', 'R', 'SP', '', 32, 2019, [63, 59, 61, 72]],
    ['chencf', '陳金鋒', 1977, 'R', 'R', 'LF RF', '52', 30, 2023, [60, 69, 63, 47, 49]],
    ['pengcm', '彭政閔', 1978, 'R', 'R', '1B RF', '23', 26, 2026, [67, 57, 65, 47, 55]],
    ['huangpy', '黃平洋', 1962, 'R', 'R', 'SP', '23', 29, '1991 年防禦率王、台灣棒球名人堂候選人', [60, 57, 58, 78]],
    ['hsiehch', '謝長亨', 1962, 'R', 'R', 'SP', '18', 32, '中職首位百勝投手、台灣棒球名人堂候選人', [53, 63, 58, 74]],
    ['lomc', '羅敏卿', 1966, 'L', 'L', '1B', '9', 30, '中職 2001 年 MVP、台灣棒球名人堂候選人', [63, 56, 55, 42, 47]],
    ['wangkh', '王光輝', 1964, 'R', 'R', '1B', '26', 30, '中職 1990 年打擊王、台灣棒球名人堂候選人', [62, 57, 53, 44, 54]],
    ['chenyh', '陳義信', 1963, 'R', 'R', 'SP', '17', 30, '中職 1993、1994 年 MVP', [58, 60, 60, 80]],
    ['changts', '張泰山', 1976, 'R', 'R', '3B', '49', 28, '中職 2003 年 MVP、首位兩千安打', [61, 62, 50, 54, 51]],
    ['linyy', '林恩宇', 1981, 'R', 'R', 'SP', '', 25, '中職 2005、2006 年 MVP', [63, 59, 59, 76]],
    ['kaokc', '高國慶', 1978, 'R', 'R', '1B 3B', '68', 30, '中職 2007 年 MVP', [62, 56, 51, 42, 56]],
    ['lincs', '林智勝', 1982, 'R', 'R', 'SS 2B', '31', 33, '中職 2015 年 MVP', [59, 67, 56, 53, 51]],
    ['panwl', '潘威倫', 1982, 'R', 'R', 'SP', '18', 25, '中職生涯勝投紀錄（149 勝）', [54, 66, 60, 74]],
    ['kaokh', '高國輝', 1985, 'R', 'R', 'LF', '28', 30, '中職單季全壘打紀錄（39 轟，2015 年）', [56, 70, 52, 48, 52]],
    ['tsengcc', '曾智偵', 1959, 'R', 'R', 'C', '22', 38, '統一獅 22 號退休背號', [57, 55, 55, 38, 69]],
    ['huangcy', '黃忠義', 1967, 'R', 'R', '2B', '17', 34, '中職 2000 年打擊王、興農牛 17 號退休背號', [61, 49, 53, 55, 63]],
    ['huangkl', '黃甘霖', 1975, 'R', 'R', 'CF LF', '53', 25, '中職 1999–2003 年盜壘王', [61, 45, 56, 78, 65]],
    ['lincc', '林仲秋', 1958, 'R', 'R', '1B', '', 35, '中職四屆全壘打王', [54, 66, 53, 45, 50]],
    ['yehcc', '葉君璋', 1972, 'R', 'R', 'C', '27', 29, '2005 年台灣大賽 MVP', [57, 53, 55, 42, 71]],
    ['linyp', '林岳平', 1982, 'R', 'R', 'RP', '17', 28, '退役時的中職生涯救援紀錄（129 次）', [59, 57, 60, 35]],
  ],
};

const BAT = ['contact', 'power', 'eye', 'speed', 'defense'], PITCH = ['stuff', 'control', 'movement', 'stamina'];
export const LEGENDS = Object.entries(ROWS).flatMap(([league, rows]) => rows.map(([key, name, born, bats, throws, pos, number, peak, honor, r]) => {
  const spots = pos.split(' '), pitcher = spots[0] === 'SP' || spots[0] === 'RP';
  return {id: `legend:${league.toLowerCase()}:${key}`, league, name, born, bats, throws, role: pitcher ? spots[0] : null, positions: pitcher ? ['P'] : [...spots, 'DH'],
    number, peak, honor: HONOR[league](honor), url: league === 'CPBL' && typeof honor !== 'number' ? `https://zh.wikipedia.org/wiki/${name}` : LIST_URL[league], ratings: Object.fromEntries((pitcher ? PITCH : BAT).map((k, i) => [k, r[i]]))};
}));
export const LEGEND_BY_ID = Object.fromEntries(LEGENDS.map(l => [l.id, l]));

// Appearance: about one per league every four years, never more than two of a league's greats active at once.
export const LEGEND_CHANCE = 0.25, LEGEND_MAX_ACTIVE = 2;
// Shown at 25-30: near the real peak, with some prime seasons left whoever signs them.
export const legendAge = l => Math.max(25, Math.min(30, l.peak));

/** The player record of a great entering the market in the given offseason. */
export function legendPlayer(l, year) {
  return {id: l.id, name: l.name, team_id: 'FA', league: l.league, origin: ORIGIN[l.league], position: l.positions[0], positions: [...l.positions], role: l.role,
    ratings: {...l.ratings}, birth_date: `${year - legendAge(l)}-07-01`, bats: l.bats, throws: l.throws, jersey_number: l.number, status: 'Active',
    source_name: l.name, source_url: l.url, ratings_source: 'game_estimate'};
}

// mulberry32: neighbouring seeds (one per year) give independent rolls, which a rare event needs.
function mulberry(a) {
  return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

/** Greats who join this offseason's market: [{league, player}]. Pure; the same world and year always give the same answer. */
export function drawLegends(w, datas) {
  if (!w.legends) return [];
  const active = new Set(Object.values(datas).flatMap(d => d.players.map(p => p.id))), used = new Set(w.legendsUsed || []), out = [];
  for (const league of Object.keys(ROWS)) {
    const r = mulberry(idHash(`${w.records?.seed || w.createdAt || ''}|${w.year}|${league}`, 'legend')), roll = r(), which = r();
    const mine = LEGENDS.filter(l => l.league === league);
    if (roll >= LEGEND_CHANCE || mine.filter(l => active.has(l.id)).length >= LEGEND_MAX_ACTIVE) continue;
    const open = mine.filter(l => !active.has(l.id) && !used.has(l.id));
    if (open.length) out.push({league, player: legendPlayer(open[Math.floor(which * open.length)], w.year)});
  }
  return out;
}
