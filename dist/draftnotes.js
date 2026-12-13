// DUGOUT v4.2: one-line scout notes for draft prospects (fiction; chosen from position and ratings).
import {idHash, hasBat, hasPitch} from './engine.js?v=44';

const PITCH = {
  stuff: {hi: ['直球尾勁好，球速還有上升空間', '速球壓得住打者，三振能力突出', '球威是同年齡層前段班'], lo: ['球速普通，要靠變化球過活', '直球缺乏壓迫感']},
  control: {hi: ['控球穩定，很少自己找麻煩', '能把球投進好球帶四個角落'], lo: ['控球起伏大，四壞球偏多', '投球節奏不穩，容易失控']},
  movement: {hi: ['變化球角度犀利，滑球是武器', '球的尾勁讓打者難以紮實擊中'], lo: ['變化球還很粗糙', '變化球轉速不足，容易被看穿']},
  stamina: {hi: ['體力充沛，有當先發的本錢'], lo: ['耐力不足，可能較適合後援']},
};
const BAT = {
  contact: {hi: ['擊球點穩定，很少被三振', '手眼協調佳，打擊技巧成熟'], lo: ['揮空偏多，打擊還要磨', '對變化球的應對很生疏']},
  power: {hi: ['擊球初速驚人，長打潛力十足', '拉打的力量是職業水準'], lo: ['長打力有限，偏向串連型', '力量還沒長出來']},
  eye: {hi: ['選球眼好，耐心等好球', '好球帶判斷成熟'], lo: ['太急著出棒，容易追壞球']},
  speed: {hi: ['腳程快，跑壘積極', '一壘到本壘的速度一流'], lo: ['腳程偏慢']},
  defense: {hi: ['守備範圍大，手套穩', '傳球臂力強，守備有職業水準'], lo: ['守備還不夠穩定，常有失誤']},
};
const pickOf = (xs, id, k) => xs[idHash(id, 'note|' + k) % xs.length];
/** A short note: the prospect's best tool, then his weakest one. */
export function scoutNote(p) {
  const table = hasPitch(p) && !hasBat(p) ? PITCH : BAT;
  const keys = Object.keys(table).filter(k => p.ratings[k] != null);
  if (!keys.length) return '';
  const sorted = [...keys].sort((a, b) => p.ratings[b] - p.ratings[a] || a.localeCompare(b));
  const best = sorted[0], worst = sorted[sorted.length - 1];
  return `${pickOf(table[best].hi, p.id, best)}；${pickOf(table[worst].lo, p.id, worst)}。`;
}
