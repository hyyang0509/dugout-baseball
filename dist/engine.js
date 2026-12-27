// DUGOUT simulation v4. Seeded randomness, browser-independent engine.
import {STORIES,STORY_BY_ID,RARITY_WEIGHT,RARITY_LABEL,traitsOf,TRAIT_LABELS,TRAIT_HINTS} from './stories.js?v=52';
export {STORIES,RARITY_LABEL,TRAIT_LABELS,TRAIT_HINTS};
import {formatFor,startPlayoffs,advancePlayoffs,seriesDone,seriesGame,migratePlayoffs,playoffPicture,teamAlive} from './postseason.js?v=52';
export const VERSION=5;
export const SEASON_GAMES=81;
// v2.7: more stories, shown less often (was .40).
export const EVENT_RATE=.25;
// Days before the same story can come back; legendary ones at most once a season.
export const STORY_COOLDOWN={common:20,uncommon:35,legendary:999};
export const seasonGames=s=>s.schedule.length;
// v4.4 season length. SEASON_GAMES is the half season every rate below was tuned on; a full season is each league's real length.
export const REAL_GAMES={MLB:162,NPB:143,KBO:144,CPBL:120};
export const SEASON_MODES={full:'完整球季',half:'半季'};
export const gamesFor=(league,mode)=>mode==='full'?REAL_GAMES[league]||SEASON_GAMES:SEASON_GAMES;
/** 1 in a half season, 81/162 in a full MLB one: keeps per-season totals (gate income, club events) at the tuned level. */
export const gameShare=s=>Math.min(1,SEASON_GAMES/seasonGames(s));
// Injuries are set in weeks. A season is about 26 weeks whatever its number of games.
const SEASON_WEEKS=26,SEASON_ENDING=999;
export const weekGames=s=>seasonGames(s)/SEASON_WEEKS;
export const isSeasonEnding=c=>(c?.injury||0)>=500;
/** Time left on the injured list, for display. */
export function injuryText(s,c){const n=c?.injury||0;if(!n)return '';if(isSeasonEnding(c))return '整季報銷';const w=n/weekGames(s);return w<1?`${n} 日`:`約 ${Math.round(w)} 週`;}
export const tradeDeadline=s=>Math.floor(seasonGames(s)*.76);
export const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
export function random(s){let x=s.rng|0;x^=x<<13;x^=x>>>17;x^=x<<5;s.rng=x>>>0;return s.rng/4294967296;}
export const hasBat=p=>p.ratings.contact!=null;
export const hasPitch=p=>p.ratings.stuff!=null;
export const batValue=p=>(p.ratings.contact||50)*.35+(p.ratings.power||50)*.35+(p.ratings.eye||50)*.2+(p.ratings.speed||50)*.1;
export const pitchValue=p=>(p.ratings.stuff||50)*.4+(p.ratings.control||50)*.3+(p.ratings.movement||50)*.3;
export function makeSchedule(ids,length=SEASON_GAMES){
 // The original 30-team layout only reaches 87 days; other lengths use the general round robin.
 if(ids.length!==30||length!==SEASON_GAMES)return roundRobinSchedule(ids,length);
 const ring=[...ids],rounds=[];
 for(let day=0;day<ids.length-1;day++){
  const games=[];for(let i=0;i<ring.length/2;i++){let a=ring[i],b=ring[ring.length-1-i];games.push(day%2?[a,b]:[b,a]);}
  rounds.push(games);ring.splice(1,0,ring.pop());
 }
 const base=[...rounds,...rounds.map(round=>round.map(([a,b])=>[b,a]))];
 // The first 58 rounds stay unchanged for old saves. Orient 23 more rounds
 // along an Euler circuit to give every team 40 or 41 home games overall.
 const extra=rounds.slice(0,SEASON_GAMES-base.length);
 const n=ids.length,dummy=n,adj=Array.from({length:n+1},()=>[]),used=[],index=new Map(ids.map((id,i)=>[id,i]));
 function add(a,b){const key=used.length;used.push(false);adj[a].push([b,key]);adj[b].push([a,key]);}
 for(const day of extra)for(const [a,b] of day)add(index.get(a),index.get(b));
 for(let i=0;i<n;i++)add(i,dummy);
 const stack=[dummy],path=[];
 while(stack.length){const v=stack.at(-1);while(adj[v].length&&used[adj[v].at(-1)[1]])adj[v].pop();if(!adj[v].length)path.push(stack.pop());else{const [w,key]=adj[v].pop();used[key]=true;stack.push(w);}}
 path.reverse();const directions=new Map();
 for(let i=1;i<path.length;i++){const a=path[i-1],b=path[i];if(a!==dummy&&b!==dummy)directions.set([a,b].sort((x,y)=>x-y).join(':'),[ids[a],ids[b]]);}
 return [...base,...extra.map(day=>day.map(([a,b])=>directions.get([index.get(a),index.get(b)].sort((x,y)=>x-y).join(':'))))];
}
// Round robin of any length, with Euler orientation balancing home/away.
function roundRobinSchedule(ids,length){
 if(ids.length<4||ids.length%2||new Set(ids).size!==ids.length)throw new Error('聯盟需有至少四支且偶數支不同球隊。');
 const ring=[...ids],rounds=[];
 for(let d=0;d<ids.length-1;d++){rounds.push(Array.from({length:ids.length/2},(_,i)=>[ring[i],ring.at(-1-i)]));ring.splice(1,0,ring.pop());}
 const days=Array.from({length},(_,i)=>rounds[i%rounds.length].map(pair=>[...pair]));
 const n=ids.length,adj=Array.from({length:n+1},()=>[]),edges=[],index=new Map(ids.map((id,i)=>[id,i]));
 function add(a,b,pair){const id=edges.length;edges.push({a,b,pair,used:false});adj[a].push(id);adj[b].push(id);}
 for(const day of days)for(const pair of day)add(index.get(pair[0]),index.get(pair[1]),pair);
 // Odd lengths need a dummy vertex to make every degree even; even lengths already are, and split home/away exactly.
 if(length%2)for(let i=0;i<n;i++)add(i,n,null);
 const stack=[{v:length%2?n:0}],tour=[];
 while(stack.length){const v=stack.at(-1).v;while(adj[v].length&&edges[adj[v].at(-1)].used)adj[v].pop();if(!adj[v].length)tour.push(stack.pop());else{const id=adj[v].pop(),e=edges[id];e.used=true;stack.push({v:e.a===v?e.b:e.a,edge:id});}}
 tour.reverse();for(let i=1;i<tour.length;i++){const e=edges[tour[i].edge];if(e.pair)e.pair.splice(0,2,ids[tour[i-1].v],ids[tour[i].v]);}
 return days;
}
export const FIELD_POSITIONS=['C','1B','2B','3B','SS','LF','CF','RF','DH'];
export const teamOf=(s,p)=>s.ownership?.[p.id]||p.team_id;
export const rosterFor=(s,data,id)=>data.players.filter(p=>teamOf(s,p)===id);
// ---- Positions: primary + familiar secondary spots. Every batter can also DH.
// Secondary spots follow the defensive spectrum; MLB keeps its observed positions too.
const DEF_SPOTS=['C','1B','2B','3B','SS','LF','CF','RF'];
const SECONDARY={C:['1B'],'1B':['LF','RF'],'2B':['SS','3B'],'3B':['1B','2B'],SS:['2B','3B'],LF:['RF','1B'],CF:['LF','RF'],RF:['LF','1B'],DH:['1B']};
// Defensive cost of a move: harder moves (toward C/SS/CF) cost more.
const MOVE_COST={C:12,SS:6,CF:6,'2B':4,'3B':3,'1B':1,LF:1,RF:1};
export function idHash(id,salt=''){let h=2166136261;for(const ch of String(id)+'|'+salt){h^=ch.codePointAt(0);h=Math.imul(h,16777619);}return h>>>0;}
function pickPrimary(p,options){
 // Spread generic IF/OF listings across spots: mostly a fixed per-player roll, nudged by range (defense + speed).
 const center=100+(LEAGUE_SCALE[p.league]?.shift||0),r=p.ratings;
 const roll=idHash(p.id,'primary')%100+((r.defense||50)+(r.speed||50)-center)*2.5;
 const infield=options.some(x=>['1B','2B','3B','SS'].includes(x));
 const order=infield?(roll>=75?['SS','2B','3B','1B']:roll>=50?['2B','SS','3B','1B']:roll>=25?['3B','1B','2B','SS']:['1B','3B','2B','SS']):(roll>=67?['CF','RF','LF']:roll>=33?['RF','LF','CF']:['LF','RF','CF']);
 return order.find(x=>options.includes(x))||options[0];
}
const positionMemo=new WeakMap();
export function positionProfile(p){
 let v=positionMemo.get(p);if(v)return v;
 if(!hasBat(p)){v={primary:'P',secondary:[],list:p.positions?.length?[...p.positions]:['P']};positionMemo.set(p,v);return v;}
 const listed=(p.positions||[p.position]).filter(x=>DEF_SPOTS.includes(x)||x==='DH');
 let primary=p.position;const specific=DEF_SPOTS.includes(primary)||primary==='DH';
 if(!specific){const fieldOpts=listed.filter(x=>DEF_SPOTS.includes(x));primary=fieldOpts.length?pickPrimary(p,fieldOpts):'DH';}
 // Specific listings keep every recorded spot; generic IF/OF group listings only keep the chosen spot.
 const observed=specific?listed.filter(x=>x!=='DH'&&x!==primary):[];
 const secondary=[...new Set([...observed,...(SECONDARY[primary]||[])])].filter(x=>x!==primary&&x!=='DH');
 v={primary,secondary,list:[...new Set([primary,...secondary,'DH'])]};positionMemo.set(p,v);return v;
}
export const positionsOf=p=>positionProfile(p).list;
/** Positions shown to the player: primary first, DH only when it is the primary job. */
export const positionLabel=p=>{if(!hasBat(p))return p.role||'P';const v=positionProfile(p);return v.secondary.length?`${v.primary}（${v.secondary.join('/')}）`:v.primary;};
export const primaryPosition=p=>positionProfile(p).primary;
/** Fielding rating at a spot: full at primary, small penalty at familiar spots, large when out of position. */
export function defenseAt(p,pos){
 const d=p.ratings.defense||45;if(pos==='DH')return null;const v=positionProfile(p);
 if(pos===v.primary)return d;if(v.secondary.includes(pos))return d-Math.ceil((MOVE_COST[pos]||2)/2);return d-10-(MOVE_COST[pos]||2);
}
export const OVR_DEF_WEIGHT={C:.3,SS:.3,CF:.28,'2B':.25,'3B':.22,LF:.15,RF:.17,'1B':.12};
/** Overall rating shown to players: hitting plus fielding at the primary spot, or pitching. */
export function ovr(p){
 const bat=hasBat(p)?(()=>{const pos=primaryPosition(p);if(pos==='DH')return batValue(p)-2;const w=OVR_DEF_WEIGHT[pos]??.15;return batValue(p)*(1-w)+(p.ratings.defense||45)*w;})():0;
 const arm=hasPitch(p)?(p.role==='SP'?pitchValue(p)*.92+(p.ratings.stamina||50)*.08:pitchValue(p)):0;
 return Math.round(Math.max(bat,arm));
}
/** Development ceiling: fixed per player, only meaningful for young players. */
/**
 * Replacement-rookie ceiling on the league's own 20–80 scale, read like a scouting "future value" (FV).
 * Real draft classes are mostly organisational depth: about 45% never become more than fringe players,
 * 30% top out as bench or bullpen arms, 16% as fringe-to-average regulars, 7% as solid regulars and
 * about 2% carry an all-star ceiling. u and v are uniform draws in [0,1).
 */
export function rookieFutureValue(u,v){return Math.floor(u<.45?38+v*4:u<.75?42+v*5:u<.91?47+v*4:u<.98?51+v*6:57+v*8);}
/** World-scale ceiling for a generated rookie: never below what he can already do. */
export function rookieCeiling(p,league,u,v){const fv=rookieFutureValue(u,v);return Math.max(league?worldRating(league,'contact',fv):fv,Math.round(overall(p))+1+Math.floor(v*3));}
/** v4.3.1 potential model; players generated earlier are recalibrated once when a save loads (world.js). */
export const ROOKIE_CEILING_MODEL=2;
export function developmentCeiling(p){return p.developmentPotential??clamp(Math.round(overall(p))+4+idHash(p.id,'pot')%9,45,80);}
export function potential(p,s){
 const now=ovr(p),age=playerAge(s,p),room=Math.max(0,developmentCeiling(p)-overall(p));
 return Math.round(now+(age<=24?room:age<=27?room*.5:0));
}
export function assignFielding(ids,data,preferred={},scores={},opts={}){
 const byId=Object.fromEntries(data.players.map(p=>[p.id,p]));
 const can=(id,pos)=>positionsOf(byId[id]).includes(pos)||(opts.emergency&&pos!=='C'&&hasBat(byId[id]));
 const fitScore=(id,pos)=>(scores[id]??batValue(byId[id]))-(pos==='DH'||pos===primaryPosition(byId[id])?0:positionsOf(byId[id]).includes(pos)?3:12);
 // Without manager preferences, take the best legal assignment outright (hitting plus fielding at each spot).
 if(!Object.keys(preferred).length){const pool=ids.map(id=>byId[id]).filter(p=>p&&hasBat(p)),v=p=>scores[p.id]??batValue(p);
  const best=(!opts.emergency&&bestNine(pool,v))||(!opts.strict&&bestNine(pool,v,true));if(best&&best.ids.length===Math.min(9,ids.length))return best.at;}
 const assigned={};
 const slots=[...FIELD_POSITIONS].sort((a,b)=>ids.filter(id=>can(id,a)).length-ids.filter(id=>can(id,b)).length);
 function place(pos,seen){
  const candidates=ids.filter(id=>can(id,pos)).sort((a,b)=>(preferred[b]===pos)-(preferred[a]===pos)||fitScore(b,pos)-fitScore(a,pos));
  for(const id of candidates){if(seen.has(id))continue;seen.add(id);const old=assigned[id];if(!old||place(old,seen)){assigned[id]=pos;return true;}}
  return false;
 }
 for(const pos of slots)if(!place(pos,new Set()))return opts.emergency||opts.strict?null:assignFielding(ids,data,preferred,scores,{emergency:true});
 // Without manager preferences, swap pairs while it improves total fielding (keeps a gold-glove SS off DH).
 if(!Object.keys(preferred).length){
  const value=(id,pos)=>pos==='DH'?0:(defenseAt(byId[id],pos)??0)*(1+(OVR_DEF_WEIGHT[pos]||.15));
  const chosen=Object.keys(assigned);
  for(let round=0,better=true;better&&round<20;round++){better=false;
   for(let i=0;i<chosen.length;i++)for(let j=i+1;j<chosen.length;j++){const a=chosen[i],b=chosen[j],pa=assigned[a],pb=assigned[b];
    if(!can(a,pb)||!can(b,pa))continue;
    if(value(a,pb)+value(b,pa)>value(a,pa)+value(b,pb)+.5){assigned[a]=pb;assigned[b]=pa;better=true;}}
  }
 }
 return assigned;
}
// Manager lineup tilts, in lineup-value points.
export function lineupBias(style,p,s){const r=p.ratings;
 if(style==='smallball')return ((r.speed||50)+(r.contact||50)-100)*.12;
 if(style==='slugger')return ((r.power||50)-50)*.2;
 if(style==='veteran')return playerAge(s,p)>=30?2.5:playerAge(s,p)<=24?-2:0;
 if(style==='analytics')return ((r.eye||50)-50)*.15;
 if(style==='youth')return playerAge(s,p)<=25?3:0;
 return 0;}
export function lineupValue(p,c={}){return batValue(p)*(1+(c.form||0)*.09)-Math.max(0,75-(c.energy??100))*.5;}
export function optimizeLineup(s,data,teamId){
 const style=teamId===s.teamId?s.teams[teamId].lineupBias:null;
 const ids=autoLineup(rosterFor(s,data,teamId),s.condition,style?p=>lineupBias(style,p,s):null);
 if(ids.length!==9)throw new Error('健康球員無法涵蓋九個守位，請補強名單。');
 s.teams[teamId].lineup=ids;s.teams[teamId].fielding=assignFielding(ids,data);return ids;
}
/** Best nine. `bias(p)` lets a manager's style tilt the choice (e.g. favour speed or power). */
/**
 * The nine hitters whose combined value is highest when each plays a position he can field
 * (hitting plus fielding, weighted like the overall rating; DH as hitting minus 2).
 * Exact search over which positions are filled (2^9 states), so a better player is never
 * left on the bench just to cover a spot. Null when the healthy roster cannot cover all nine
 * (with emergency, only when there is no catcher or fewer than nine hitters).
 */
function bestNine(pool,val,emergency=false){
 const P=FIELD_POSITIONS,full=(1<<P.length)-1,NEG=-Infinity;
 // emergency: anyone but a catcher may cover a spot he does not list, at a 12-point penalty (as assignFielding does).
 const fit=pool.map(p=>{const v=val(p),pos=positionsOf(p);return P.map(x=>{const listed=pos.includes(x);if(!listed&&!(emergency&&x!=='C'))return null;const w=OVR_DEF_WEIGHT[x]??.15;return (x==='DH'?v-2:v*(1-w)+(defenseAt(p,x)??45)*w)-(listed?0:12);});});
 let best=new Float64Array(full+1).fill(NEG);best[0]=0;const picks=[];
 for(let i=0;i<pool.length;i++){
  const next=Float64Array.from(best),pick=new Int8Array(full+1).fill(-1);
  for(let m=0;m<full;m++){if(best[m]===NEG)continue;
   for(let k=0;k<P.length;k++){const f=fit[i][k];if(f==null||m&(1<<k))continue;const t=m|(1<<k),v=best[m]+f;if(v>next[t]+1e-9){next[t]=v;pick[t]=k;}}}
  picks.push(pick);best=next;
 }
 if(best[full]===NEG)return null;
 const out=[],at={};for(let i=pool.length-1,m=full;i>=0&&m;i--){const k=picks[i][m];if(k>=0){out.push(pool[i].id);at[pool[i].id]=P[k];m^=1<<k;}}
 return {ids:out,at};
}
export function autoLineup(roster,condition={},bias=null){
 const val=p=>lineupValue(p,condition[p.id])+(bias?bias(p):0);
 const pool=roster.filter(p=>hasBat(p)&&!(condition[p.id]?.injury>0)).sort((a,b)=>val(b)-val(a));
 const nine=(bestNine(pool,val)||bestNine(pool,val,true))?.ids;
 if(nine){const byId=Object.fromEntries(pool.map(p=>[p.id,p]));return nine.sort((a,b)=>val(byId[b])-val(byId[a]));}
 const data={players:pool},byId=Object.fromEntries(pool.map(p=>[p.id,p]));
 const scores=Object.fromEntries(pool.map(p=>[p.id,val(p)]));
 const assignments=assignFielding(pool.map(p=>p.id),data,{},scores);
 return assignments?Object.keys(assignments).sort((a,b)=>val(byId[b])-val(byId[a])):[];
}
// New games open in 2027 with the end-of-2026 rosters. Saves without a year were 2026 saves (see migrateSeason).
export const START_YEAR=2027;
export function makeSeason(data,teamId,seed=Date.now(),games=SEASON_GAMES){
 const teams={};const condition={};
 for(const p of data.players)condition[p.id]={energy:100,injury:0,form:0,formDays:0};
 for(const t of data.teams){const roster=data.players.filter(p=>p.team_id===t.id);const pitchers=roster.filter(hasPitch).sort((a,b)=>(b.role==='SP')-(a.role==='SP')||pitchValue(b)-pitchValue(a));
 teams[t.id]={w:0,l:0,rs:0,ra:0,lineup:autoLineup(roster),rotation:pitchers.slice(0,5).map(p=>p.id)};}
 return migrateSeason({league:data.league||'MLB',...(data.world?{world:true}:{}),version:VERSION,dataVersion:data.generated_at,year:START_YEAR,teamId,rng:(seed>>>0)||1234567,day:0,phase:'regular',schedule:makeSchedule(data.teams.map(t=>t.id),games),teams,condition,batting:{},pitching:{},history:[],lastGame:null,event:null,eventLog:[],playoffs:null,champion:null,createdAt:new Date().toISOString()},data);
}
function batting(s,id){return s.batting[id]??=( {g:0,pa:0,ab:0,h:0,d:0,t:0,hr:0,rbi:0,bb:0,k:0,r:0,sf:0});}
function pitching(s,id){return s.pitching[id]??=({g:0,gs:0,w:0,l:0,sv:0,hld:0,bs:0,qs:0,outs:0,h:0,r:0,er:0,hr:0,bb:0,k:0,pitches:0});}
const inc=(o,k,n=1)=>{o[k]=(o[k]||0)+n;};
export function availableLineup(s,data,teamId){
 const roster=rosterFor(s,data,teamId);const healthy=roster.filter(p=>hasBat(p)&&!s.condition[p.id].injury);
 const old=s.teams[teamId].lineup.filter(id=>healthy.some(p=>p.id===id)&&s.condition[id].energy>=35);
 let wanted=[...new Set(old)];
 const ranked=[...healthy].sort((a,b)=>{
  const value=p=>batValue(p)-Math.max(0,65-s.condition[p.id].energy)*.45;
  return value(b)-value(a);
 });
 const candidateIds=[...wanted,...ranked.filter(p=>!wanted.includes(p.id)).map(p=>p.id)];
 const preferred=Object.fromEntries(Object.entries(s.teams[teamId].fielding||{}).filter(([id])=>wanted.includes(id)));
 const scores=Object.fromEntries(ranked.map(p=>[p.id,batValue(p)-Math.max(0,65-s.condition[p.id].energy)*.45]));
 let assignment=assignFielding(candidateIds,data,preferred,scores);
 // Prefer the manager's healthy nine when they can cover the field.
 if(wanted.length===9){const preferred=assignFielding(wanted,data,s.teams[teamId].fielding||{});if(preferred)assignment=preferred;}
 if(!assignment)throw new Error('健康打者無法涵蓋九個守位，請調整名單。');
 const selected=new Set(Object.keys(assignment));
 wanted=[...wanted.filter(id=>selected.has(id)),...Object.keys(assignment).filter(id=>!wanted.includes(id))];
 s.teams[teamId].lineup=wanted;s.teams[teamId].fielding=assignment;
 return wanted;
}
export function setLineup(s,data,teamId,ids){
 if(ids.length!==9||new Set(ids).size!==9)throw new Error('打線需要九名不同的球員。');
 if(ids.some(id=>!rosterFor(s,data,teamId).some(p=>p.id===id&&hasBat(p))||s.condition[id].injury))throw new Error('請選擇本隊健康打者。');
 const assignment=assignFielding(ids,data,s.teams[teamId].fielding||{});
 if(!assignment)throw new Error('這組打線無法涵蓋九個守位，請保留捕手及各守位球員。');
 s.teams[teamId].lineup=[...ids];s.teams[teamId].fielding=assignment;
}
export function setPosition(s,data,teamId,id,pos){
 const ids=availableLineup(s,data,teamId),map=s.teams[teamId].fielding,p=data.players.find(p=>p.id===id);
 if(!ids.includes(id)||!FIELD_POSITIONS.includes(pos)||!positionsOf(p).includes(pos))throw new Error('球員不具備這個守位。');
 const other=ids.find(pid=>map[pid]===pos),previous=map[id];
 if(other===id)return;
 if(other&&!positionsOf(data.players.find(p=>p.id===other)).includes(previous))throw new Error(`守位已被占用，無法直接互換。請先更換球員或使用自動打線。`);
 map[id]=pos;if(other)map[other]=previous;
}
export function chooseStarter(s,data,teamId,preferred=null){
 const roster=rosterFor(s,data,teamId).filter(p=>hasPitch(p)&&!s.condition[p.id].injury);
 let rotation=s.teams[teamId].rotation;
 // Spot starters (v4.4): the best healthy arms fill in while rotation members are hurt; s.teams keeps the real five.
 const up=rotation.filter(id=>roster.some(p=>p.id===id));
 if(up.length<5)rotation=[...up,...roster.filter(p=>!up.includes(p.id)).sort((a,b)=>(b.role==='SP')-(a.role==='SP')||pitchValue(b)-pitchValue(a)).slice(0,5-up.length).map(p=>p.id)];
 if(preferred&&roster.some(p=>p.id===preferred))return preferred;
 // A real rotation: whoever started longest ago goes next, if rested enough. Without this
 // the four best starters recovered to full first and the fifth starter never pitched.
 const ready=roster.filter(p=>rotation.includes(p.id)&&s.condition[p.id].energy>=70);
 if(ready.length)return ready.sort((a,b)=>(s.condition[a.id].lastStart??-99)-(s.condition[b.id].lastStart??-99)||rotation.indexOf(a.id)-rotation.indexOf(b.id))[0].id;
 return [...roster].sort((a,b)=>{
  const score=p=>s.condition[p.id].energy+pitchValue(p)*.3+(rotation.includes(p.id)?25:0);
  return score(b)-score(a);
 })[0]?.id;
}
function adjusted(s,p,key){const c=s.condition[p.id];return (p.ratings[key]||50)*(1+c.form*.09)*(c.energy<35?.86:1)*(1+((s.teams[teamOf(s,p)].morale??50)-50)*.001);}
/**
 * Outcome probabilities for one plate appearance (each is a share of all plate appearances).
 * Strikeouts, walks and home runs come first; the rest are balls in play, and the hit rate on
 * those (BABIP) depends on the batter's contact, power and speed against the pitcher's stuff and
 * movement and the fielders' defence. So a strikeout pitcher also allows fewer hits.
 */
export function plateOdds(s,batter,pitcher,defense=50){
 const b=key=>adjusted(s,batter,key),p=key=>adjusted(s,pitcher,key);
 const stuff=p('stuff'),control=p('control'),movement=p('movement'),contact=b('contact'),power=b('power'),eye=b('eye'),speed=b('speed');
 const k=clamp(.215*Math.pow(10,(stuff-contact)/95+(control-50)/500),.06,.45);
 const bb=clamp(.08*Math.pow(10,(eye-control)/85),.02,.2);
 const hr=clamp(.03*Math.pow(10,(power-movement)/75-(stuff-50)/400-(control-50)/400),.004,.12);
 const babip=clamp(.317+(contact-50)*.0022+(power-50)*.0008+(speed-50)*.0012-(movement-50)*.0022-(stuff-50)*.0008-(control-50)*.0008-(defense-50)*.0015,.2,.4);
 return {k,bb,hr,hit:Math.max(0,1-k-bb-hr)*babip,
  double:clamp(.195+(power-50)*.004+(speed-50)*.0015,.08,.32),triple:clamp(.02+(speed-50)*.0015,.003,.06)};
}
export function simulateGame(s,data,awayId,homeId,options={}){
 const byId=Object.fromEntries(data.players.map(p=>[p.id,p]));
 for(const id of [awayId,homeId])if(!(id===s.teamId&&s.manualLineup))optimizeLineup(s,data,id);
 const lineups=[availableLineup(s,data,awayId),availableLineup(s,data,homeId)];
 const fieldingDefense=side=>{const map=s.teams[[awayId,homeId][side]].fielding||{};const vals=lineups[side].filter(id=>map[id]&&map[id]!=='DH').map(id=>(defenseAt(byId[id],map[id])??50)*(s.condition[id].energy<35?.85:1));return vals.length?vals.reduce((a,b)=>a+b,0)/vals.length:50;};
 const teamDefense=[fieldingDefense(0),fieldingDefense(1)];
 const teamIds=[awayId,homeId],score=[0,0],innings=[[],[]],index=[0,0],hits=[0,0],errors=[0,0];
 const arms=teamIds.map(id=>chooseStarter(s,data,id,id===s.teamId?options.starter:null));
 if(arms.some(p=>!p))throw new Error('無健康投手可出賽。');
 for(const id of arms)s.condition[id].lastStart=s.day;
 const usedArms=[new Set(),new Set()],boxB={},boxP={},moments=[];
 const startEnergy={};const pitchedPA={};
 const bstat=id=>boxB[id]??=({id,team_id:teamOf(s,byId[id]),ab:0,h:0,r:0,rbi:0,hr:0,bb:0,k:0});
 const pstat=id=>boxP[id]??=({id,team_id:teamOf(s,byId[id]),outs:0,h:0,r:0,er:0,bb:0,k:0,pitches:0});
 // Pitcher appearances per side, for wins, losses, saves, holds and blown saves.
 const apps=[[],[]],goAhead=[null,null];
 const enter=(side,pid,lead)=>apps[side].push({id:pid,entry:lead,exit:null});
 const changePitcher=side=>{
  const current=arms[side],last=apps[side].at(-1);if(last&&last.id===current&&last.exit==null)last.exit=score[side]-score[1-side];const own=rosterFor(s,data,teamIds[side]).filter(p=>hasPitch(p)&&!s.condition[p.id].injury&&!usedArms[side].has(p.id)&&p.id!==current);
  own.sort((a,b)=>{const val=p=>pitchValue(p)+(p.role==='SP'?-16:5)+s.condition[p.id].energy*.4;return val(b)-val(a);});
  if(own.length)arms[side]=own[0].id;
 };
 const note=(inning,half,msg,importance)=>moments.push({inning,half,text:msg,importance,score:[...score]});
 for(let inning=1;inning<=60;inning++){
  for(let side=0;side<2;side++){
   if(side===1&&inning>=9&&score[1]>score[0]){innings[1].push(null);break;}
   const defense=1-side;let outs=0,runs=0,bases=[null,null,null],paGuard=0,phantomOuts=0;
   if(inning>=10)bases[1]={id:lineups[side][(index[side]+8)%9],pitcher:arms[defense],unearned:true};
   // A run is unearned when the runner reached on an error, scored on an error, or after the inning should have ended.
   const scored=(runner,batterId,errorPlay=false)=>{score[side]++;runs++;batting(s,runner.id).r++;bstat(runner.id).r++;pitching(s,runner.pitcher).r++;pstat(runner.pitcher).r++;
    if(!runner.unearned&&!errorPlay&&outs+phantomOuts<3){inc(pitching(s,runner.pitcher),'er');pstat(runner.pitcher).er++;}
    if(batterId){batting(s,batterId).rbi++;bstat(batterId).rbi++;}
    if(score[side]===score[defense]+1)goAhead[side]={win:arms[side],lose:runner.pitcher};};
   while(outs<3){
    if(++paGuard>200)throw new Error('單局模擬超過上限，未儲存本次結果。');
    let pid=arms[defense],pc=pstat(pid),pitcher=byId[pid];
    if(!usedArms[defense].has(pid)){usedArms[defense].add(pid);startEnergy[pid]=s.condition[pid].energy;pitching(s,pid).g++;enter(defense,pid,score[defense]-score[side]);if(usedArms[defense].size===1)inc(pitching(s,pid),'gs');}
    const limit=usedArms[defense].size===1?(s.teams[teamIds[defense]].starterLimit||85):27;
    if(pc.pitches>=limit||s.condition[pid].energy<20){changePitcher(defense);pid=arms[defense];pitcher=byId[pid];pc=pstat(pid);if(!usedArms[defense].has(pid)){usedArms[defense].add(pid);startEnergy[pid]=s.condition[pid].energy;pitching(s,pid).g++;enter(defense,pid,score[defense]-score[side]);}}
    const bid=lineups[side][index[side]++%9],batter=byId[bid],bs=batting(s,bid),pb=pitching(s,pid),gb=bstat(bid);bs.pa++;
    const odds=plateOdds(s,batter,pitcher,teamDefense[defense]);
    let roll=random(s),event='out';if(roll<odds.k)event='k';else if((roll-=odds.k)<odds.bb)event='bb';else if((roll-=odds.bb)<odds.hr)event='hr';else if((roll-=odds.hr)<odds.hit)event='hit';
    // Strikeouts and walks take more pitches, so a pitcher with good control goes deeper into games.
    const pitches=event==='k'?4+Math.floor(random(s)*4):event==='bb'?5+Math.floor(random(s)*3):2+Math.floor(random(s)*5);pc.pitches+=pitches;pb.pitches+=pitches;pitchedPA[pid]=(pitchedPA[pid]||0)+1;
    s.condition[pid].lastPlayed=s.day;s.condition[pid].energy=clamp(startEnergy[pid]-pc.pitches*(usedArms[defense].size===1?.79:1.8),0,100);
    const speedOf=id=>adjusted(s,byId[id],'speed');
    const runner={id:bid,pitcher:pid};const before=[...score];
    if(event==='bb'){
      bs.bb++;gb.bb++;pb.bb++;pc.bb++;
      if(bases[0]){if(bases[1]){if(bases[2])scored(bases[2],bid);bases[2]=bases[1];}bases[1]=bases[0];}bases[0]=runner;
    }else{
     bs.ab++;gb.ab++;
     if(event==='k'){outs++;pb.outs++;pc.outs++;bs.k++;gb.k++;pb.k++;pc.k++;}
     else if(event==='hr'||event==='hit'){
      bs.h++;gb.h++;pb.h++;pc.h++;hits[side]++;
      let distance=event==='hr'?4:random(s)<odds.double?2:random(s)<odds.triple?3:1;
      if(distance===4){bs.hr++;gb.hr++;inc(pb,'hr');}else if(distance===2)inc(bs,'d');else if(distance===3)inc(bs,'t');
      const next=[null,null,null];
      // Faster runners take the extra base more often.
      for(let b=2;b>=0;b--)if(bases[b]){let target=b+distance;const run=(speedOf(bases[b].id)-50)*.008;
       if(distance===1&&b===1&&random(s)<clamp(.55+run,.3,.85))target=3;
       else if(distance===1&&b===0&&!next[2]&&random(s)<clamp(.25+run,.08,.5))target=2;
       if(distance===2&&b===0&&random(s)<clamp(.4+run,.15,.7))target=3;
       if(target>=3)scored(bases[b],bid);else next[target]=bases[b];}
      if(distance===4)scored(runner,bid);else next[distance-1]=runner;bases=next;
      if(distance===4)note(inning,side,`${batter.name} 轟出${score[side]-before[side]}分全壘打`,4+(inning>=7?3:0));
     }else{
      const avgDefense=teamDefense[defense];
      if(random(s)<clamp(.013-(avgDefense-50)*.0003,.004,.025)){
       errors[defense]++;runner.unearned=true;const next=[runner,null,null];for(let b=2;b>=0;b--)if(bases[b]){if(b===2)scored(bases[b],null,true);else next[b+1]=bases[b];}bases=next;phantomOuts++;
      }else if(bases[0]&&outs<2&&random(s)<clamp(.16-(speedOf(bid)-50)*.004,.06,.26)){outs+=2;pb.outs+=2;pc.outs+=2;bases[0]=null;}
      else{if(bases[2]&&outs<2&&random(s)<.25){scored(bases[2],bid);bases[2]=null;bs.ab--;gb.ab--;inc(bs,'sf');}outs++;pb.outs++;pc.outs++;}
     }
    }
    if(score[side]>before[side]&&before[side]<=before[defense]&&score[side]>score[defense])note(inning,side,`${batter.name} 的打席讓球隊取得領先`,inning>=7?9:5);
    if(side===1&&inning>=9&&score[1]>score[0]){note(inning,side,`${batter.name} 完成再見一擊／推進得分！`,12);break;}
   }
   innings[side].push(runs);
   if(side===1&&inning>=9&&score[1]!==score[0])break;
  }
  if(inning>=9&&score[0]!==score[1])break;
  if(inning===60)throw new Error('比賽超過延長局數上限，請重試。');
 }
 for(let side=0;side<2;side++)for(const id of lineups[side]){const bl=batting(s,id),pos=s.teams[teamIds[side]].fielding?.[id];bl.g++;if(pos){bl.pos??={};bl.pos[pos]=(bl.pos[pos]||0)+1;}s.condition[id].energy=clamp(s.condition[id].energy-10,0,100);s.condition[id].lastPlayed=s.day;}
 const winner=score[0]>score[1]?awayId:homeId,loser=winner===awayId?homeId:awayId;
 const decisions=recordDecisions(s,apps,goAhead,score,winner===awayId?0:1,boxP);
 if(!options.postseason){s.teams[winner].w++;s.teams[loser].l++;for(let side=0;side<2;side++){s.teams[teamIds[side]].rs+=score[side];s.teams[teamIds[side]].ra+=score[1-side];}}
 const game={day:s.day,away:awayId,home:homeId,score,innings,hits,errors,winner,postseason:!!options.postseason,
  moments:moments.sort((a,b)=>b.importance-a.importance).slice(0,6).sort((a,b)=>a.inning-b.inning||a.half-b.half),batters:Object.values(boxB),pitchers:Object.values(boxP),lineups,decisions};
 return game;
}
// Official-style decisions, simplified: the pitcher of record at the final go-ahead run wins
// (a starter needs 5 innings, otherwise the longest winning reliever gets it); the pitcher charged
// with that run loses. Saves: the winning finisher who entered with a 1-3 run lead, or pitched 3+ innings.
// Holds and blown saves go to relievers who entered with a 1-3 run lead.
function recordDecisions(s,apps,goAhead,score,winSide,boxP){
 const loseSide=1-winSide,outsOf=id=>boxP[id]?.outs||0;
 for(let side=0;side<2;side++){const last=apps[side].at(-1);if(last&&last.exit==null)last.exit=score[side]-score[1-side];}
 const wApps=apps[winSide],starter=wApps[0];let win=goAhead[winSide]?.win;
 if(win===starter?.id&&outsOf(win)<15&&wApps.length>1)win=[...wApps.slice(1)].sort((a,b)=>outsOf(b.id)-outsOf(a.id))[0].id;
 const lose=goAhead[winSide]?.lose,closer=wApps.at(-1);
 let save=null;
 if(closer&&closer.id!==win&&wApps.length>1&&((closer.entry>=1&&closer.entry<=3&&outsOf(closer.id)>=1)||(closer.entry>=1&&outsOf(closer.id)>=9)))save=closer.id;
 if(win)inc(pitching(s,win),'w');if(lose)inc(pitching(s,lose),'l');if(save)inc(pitching(s,save),'sv');
 const holds=[],blown=[];
 for(let side=0;side<2;side++)apps[side].forEach((a,i)=>{
  if(i===0||a.entry<1||a.entry>3)return;
  if(a.exit<=0){blown.push(a.id);inc(pitching(s,a.id),'bs');}
  else if(a.id!==save&&a.id!==win&&outsOf(a.id)>=1&&a!==apps[side].at(-1)){holds.push(a.id);inc(pitching(s,a.id),'hld');}
 });
 for(let side=0;side<2;side++){const st=apps[side][0];if(st&&outsOf(st.id)>=18&&(boxP[st.id]?.er||0)<=3)inc(pitching(s,st.id),'qs');}
 return {win,lose,save,holds,blown};
}
export function standings(s){return Object.entries(s.teams).sort((a,b)=>(b[1].w/(b[1].w+b[1].l||1))-(a[1].w/(a[1].w+a[1].l||1))||((b[1].rs-b[1].ra)-(a[1].rs-a[1].ra))||a[0].localeCompare(b[0]));}
// ---- Postseason (see postseason.js). CPBL also keeps first- and second-half standings.
export const postseasonFormat=s=>formatFor(s.league||'MLB',Object.keys(s.teams));
export const halfBoundary=s=>Math.ceil(seasonGames(s)/2);
const usesHalves=s=>postseasonFormat(s)==='cpbl';
function recordHalves(s,games){
 if(!s.halves||!games.length)return;const half=games[0].day<halfBoundary(s)?'first':'second',rows=s.halves[half];
 for(const g of games){for(const [side,id] of [[0,g.away],[1,g.home]]){const r=rows[id]??={w:0,l:0,rs:0,ra:0};r.rs+=g.score[side];r.ra+=g.score[1-side];if(g.winner===id)r.w++;else r.l++;}}
}
/** A half season's standings (best first), same tie-breaks as the full table. */
export function halfStandings(s,half){const rows=s.halves?.[half]||{};return Object.keys(s.teams).map(id=>[id,rows[id]||{w:0,l:0,rs:0,ra:0}]).sort((a,b)=>(b[1].w/(b[1].w+b[1].l||1))-(a[1].w/(a[1].w+a[1].l||1))||((b[1].rs-b[1].ra)-(a[1].rs-a[1].ra))||a[0].localeCompare(b[0]));}
const halvesOrder=s=>usesHalves(s)&&s.halves?{first:halfStandings(s,'first').map(([id])=>id),second:s.day>halfBoundary(s)||s.phase!=='regular'?halfStandings(s,'second').map(([id])=>id):null}:null;
/** Who is in if the postseason started today: {seeds, notes, groups}. Second half champion is unknown before the half starts. */
export function currentPicture(s){if(s.playoffs)return {seeds:s.playoffs.seeds,notes:s.playoffs.notes||{},groups:s.playoffs.groups};const h=halvesOrder(s);return playoffPicture(postseasonFormat(s),standings(s).map(([id])=>id),h&&{first:h.first,second:h.second||h.first});}
export {seriesGame,seriesDone};
function recover(s,data){const focus=s.focusPlayers?.length?new Set(s.focusPlayers):null;for(const p of data.players){const c=s.condition[p.id];c.energy=clamp(c.energy+(hasPitch(p)?18:c.lastPlayed===s.day-1?5:16)*(focus?.has(p.id)?.95:1),0,100);if(c.injury){c.injury--;if(!c.injury)delete c.injuryName;}if(c.formDays>0){c.formDays--;if(!c.formDays)c.form=0;}}}
// ---- v4.4 injuries from playing. Every club, AI or user, rolls after each game for everyone who appeared.
// Tuned to about ten per club and season (tests/injuries-v44.test.js); the chance per game scales with the season length.
export const INJURY_RATE=.0075;
const INJURY_GRADES=[{id:'minor',share:.66,weeks:[1,2]},{id:'moderate',share:.27,weeks:[4,8]},{id:'season',share:.07}];
const INJURY_NAMES={
 bat:{minor:['腿後肌緊繃','手腕挫傷','背部緊繃','腳踝扭傷'],moderate:['腿後肌拉傷','腹斜肌拉傷','手指骨折','膝蓋韌帶扭傷'],season:['膝蓋十字韌帶撕裂','阿基里斯腱斷裂','肩膀脫臼']},
 pit:{minor:['前臂緊繃','肩膀疲勞','手指水泡','背部緊繃'],moderate:['手肘發炎','肩膀發炎','腹斜肌拉傷','旋轉肌拉傷'],season:['手肘韌帶撕裂','肩膀旋轉肌撕裂']}};
const POSITION_RISK={C:1.5,CF:1.15,SS:1.1,DH:.6};
/** Relative injury risk of one appearance: position or workload, age and fatigue. */
export function injuryRisk(s,p,{pos=null,pitches=null,starter=false}={}){
 const age=playerAge(s,p),energy=s.condition[p.id].energy;
 const load=pitches!=null?(starter?1.5+Math.max(0,pitches-70)*.03:.7+Math.max(0,pitches-20)*.03):POSITION_RISK[pos]??1;
 const years=1+Math.max(0,age-29)*.07-(age<=24?.15:0);
 // Pitchers always end tired, so their line is lower than the fielders'.
 const line=pitches!=null?25:55,tired=1+Math.max(0,line-energy)*.03;
 return load*years*tired;
}
/** The club can still field a legal nine with a bench and a staff without this player. */
function canLose(s,data,teamId,id){
 const left=rosterFor(s,data,teamId).filter(p=>p.id!==id&&!s.condition[p.id].injury),bats=left.filter(hasBat);
 return bats.length>=10&&left.filter(hasPitch).length>=8&&!!assignFielding(bats.map(p=>p.id),data);
}
function rollInjuries(s,data,games){
 // Own seeded stream (mulberry32). random() is a plain xorshift: after a tiny draw, which is what an injury is, its
 // next draws are tiny too, and that skewed the injury grades badly.
 s.injuryRng??=idHash(String(s.rng),'injury');
 const roll=()=>{s.injuryRng=(s.injuryRng+0x6D2B79F5)>>>0;let x=s.injuryRng;x=Math.imul(x^x>>>15,x|1);x^=x+Math.imul(x^x>>>7,x|61);return ((x^x>>>14)>>>0)/4294967296;};
 const byId=new Map(data.players.map(p=>[p.id,p])),rate=INJURY_RATE*gameShare(s),mine=[];
 for(const g of games)for(let side=0;side<2;side++){
  const teamId=side?g.home:g.away,fielding=s.teams[teamId].fielding||{},arms=g.pitchers.filter(x=>teamOf(s,byId.get(x.id))===teamId);
  const seen=[...arms.map((x,i)=>({id:x.id,kind:'pit',pitches:x.pitches,starter:i===0})),...g.lineups[side].filter(id=>!arms.some(x=>x.id===id)).map(id=>({id,kind:'bat',pos:fielding[id]}))];
  for(const x of seen){
   const p=byId.get(x.id),c=s.condition[x.id];if(roll()>=rate*injuryRisk(s,p,x)||c.injury)continue;
   let u=roll();const grade=INJURY_GRADES.find(k=>(u-=k.share)<0)||INJURY_GRADES[0],names=INJURY_NAMES[x.kind][grade.id];
   const name=names[Math.floor(roll()*names.length)],weeks=grade.weeks?grade.weeks[0]+roll()*(grade.weeks[1]-grade.weeks[0]):0;
   if(!canLose(s,data,teamId,x.id)){c.energy=clamp(c.energy-25,0,100);continue;}
   c.injury=grade.weeks?Math.max(1,Math.round(weeks*weekGames(s))):SEASON_ENDING;c.injuryName=name;
   const out=injuryText(s,c),hurt={p,teamId,grade:grade.id,title:`${p.name} 受傷：${name}`,text:grade.id==='season'?`${p.name} 在比賽中受傷，診斷為${name}，本季確定報銷，下一季才能歸隊（遊戲模擬）。`:`${p.name} 在比賽中受傷，診斷為${name}，預計休養${out}（遊戲模擬）。`};
   if(teamId===s.teamId)mine.push(hurt);
   else if(grade.id==='season')addNews(s,{category:'injury',teamIds:[teamId],playerIds:[p.id],title:hurt.title,text:hurt.text});
  }
 }
 // The user's worst new injury (moderate or longer) stops the day; the rest are news only.
 const rank=x=>x.grade==='season'?2:x.grade==='moderate'?1:0,big=!s.aiOnly&&!s.event&&s.phase!=='finished'&&!userSeasonOver(s)?[...mine].sort((a,b)=>rank(b)-rank(a))[0]:null;
 for(const x of mine){
  if(x===big&&rank(x)){s.event={type:'injury',teamId:x.teamId,player:x.p.id,participants:[x.p.id],grade:x.grade,title:x.title,text:x.text+'健康球員會自動遞補，也可以到自由球員市場補人。',choices:['安排治療與復健']};publishEvent(s,s.event);}
  else addNews(s,{category:'injury',teamIds:[x.teamId],playerIds:[x.p.id],title:x.title,text:x.text});
 }
}
export function findTradeProposal(s,data,fromTeam,opponent){
 if(s.phase!=='regular'||s.day>=tradeDeadline(s))return null;
 const userLocked=fromTeam===s.teamId?userLocks(s,data):[];
 const mine=rosterFor(s,data,fromTeam).filter(p=>!s.condition[p.id].injury&&!userLocked.includes(p.id)),theirs=rosterFor(s,data,opponent).filter(p=>!s.condition[p.id].injury);
 if(!mine.length||!theirs.length)return null;
 const blocked=new Set(untouchables(s,data,opponent));
 // The receiving club ranks our players by its own strategy; keep some randomness.
 const wanted=[...mine].map(p=>({p,v:strategyValue(s,data,opponent,p,null)*(.8+random(s)*.4)})).sort((a,b)=>b.v-a.v).map(x=>x.p);
 const targetStart=Math.floor(random(s)*theirs.length);
 for(let i=0;i<Math.min(8,wanted.length);i++){
  const give=wanted[i],receive=strategyValue(s,data,opponent,give,null);
  const options=theirs.filter(p=>!blocked.has(p.id)).sort((a,b)=>Math.abs(strategyValue(s,data,opponent,a,null)-receive)-Math.abs(strategyValue(s,data,opponent,b,null)-receive));
  for(let j=0;j<Math.min(4,options.length);j++){
   const get=options[(j+targetStart)%Math.min(4,options.length)];
   const cash=Math.max(0,Math.ceil((strategyValue(s,data,opponent,get,null)*1.05-strategyValue(s,data,opponent,give,get.id))*400000*(moneyScale(s)||1)/50000)*50000);
   const offer={fromTeam,targetTeam:opponent,giveId:give.id,getId:get.id,cash};
   if(evaluateTrade(s,data,offer).ok)return offer;
  }
 }
 return null;
}
export const AI_DEADLINE_WINDOW=20,AI_DEADLINE_RATE=.15;
function aiDeadlineTrade(s,data){
 const pick=kind=>{const ids=data.teams.map(t=>t.id).filter(id=>id!==s.teamId&&teamStrategy(s,data,id)===kind);return ids[Math.floor(random(s)*ids.length)];};
 const buyer=pick('contender'),seller=pick('rebuilding');if(!buyer||!seller)return null;
 const offer=findTradeProposal(s,data,buyer,seller);if(!offer)return null;
 executeTrade(s,data,offer);return offer;
}
export function makeEvent(s,data,forcedType=null){
 const own=rosterFor(s,data,s.teamId).filter(p=>!s.condition[p.id].injury);if(!own.length)return;
 const p=own[Math.floor(random(s)*own.length)],roll=random(s);
 const left=tradeDeadline(s)-s.day,frenzy=!forcedType&&s.phase==='regular'&&left>0&&left<=10&&random(s)<.45;
 const type=forcedType||(frenzy?(random(s)<.6?'trade_offer':'league_trade'):null)||(roll<.08?'injury':roll<.50?'story':roll<.56?'training':roll<.66?'clubhouse':roll<.72?'offfield':roll<.90?'trade_offer':roll<.97?'league_trade':'team');
 if(type==='story'){s.event=drawStory(s,data)||storyEvent(s,data,s.teamId,'clubhouse');return;}
 if(type==='trade_offer'||type==='league_trade'){
  const order={contender:0,balanced:1,rebuilding:2},others=data.teams.filter(t=>t.id!==s.teamId).sort((a,b)=>type==='league_trade'?order[teamStrategy(s,data,a.id)]-order[teamStrategy(s,data,b.id)]:0),start=type==='league_trade'?0:Math.floor(random(s)*others.length);
  for(let i=0;i<Math.min(5,others.length);i++){
   const from=type==='trade_offer'?s.teamId:others[(start+i)%others.length].id;
   const to=type==='trade_offer'?others[(start+i)%others.length].id:others[(start+i+1)%others.length].id;
   let offer=findTradeProposal(s,data,from,to);if(!offer)continue;
   // Sometimes the AI club bundles a contract it wants to shed (2-for-1).
   let dumpName='';
   if(type==='trade_offer'&&random(s)<.35){
    const dump=rosterFor(s,data,to).filter(p=>p.id!==offer.getId&&!s.condition[p.id].injury&&!(s.teams[to].lineup||[]).includes(p.id)&&!untouchables(s,data,to).includes(p.id)).sort((a,b)=>(contractYears(s,b)*salaryFor(s,b))-(contractYears(s,a)*salaryFor(s,a)))[0];
    if(dump){const two={...normOffer(offer),get:[offer.getId,dump.id]};let r=evaluateTrade(s,data,two);if(!r.ok&&r.neededCash>0&&r.neededCash<offer.cash+1){two.cash=r.neededCash;r=evaluateTrade(s,data,two);}if(!r.ok&&r.neededCash<=0&&r.reasons.length===1){two.cash=Math.max(0,r.neededCash);r=evaluateTrade(s,data,two);}if(r.ok){offer=r.offer;dumpName=dump.name;}}
   }
   const give=data.players.find(p=>p.id===offer.giveId),get=data.players.find(p=>p.id===offer.getId),a=data.teams.find(t=>t.id===from),b=data.teams.find(t=>t.id===to);
   const motive={contender:`${b.zh}（${STRATEGY_LABEL.contender}中）想補強即戰力，看上了 ${give.name}。`,rebuilding:`${b.zh}（${STRATEGY_LABEL.rebuilding}中）想累積年輕戰力，對 ${give.name} 很有興趣。`,balanced:`${b.zh} 想補強陣容弱點。`}[teamStrategy(s,data,b.id)];
   if(type==='trade_offer')s.event={type,player:p.id,title:`交易提案：${b.zh}`,text:`${motive}${b.zh} 提議用 ${get.name}${dumpName?`，外加 ${dumpName}（對方想甩掉的合約）`:''} 換取本隊 ${give.name}。${offer.cash?`本隊需附加 US$${offer.cash.toLocaleString('en-US')} 遊戲現金。`:'不附加現金。'}`,offer,choices:['接受交易','拒絕，保留目前陣容']};
   else{executeTrade(s,data,offer);s.event={type,player:p.id,title:'聯盟交易消息',text:`${a.zh} 送出 ${give.name}，向 ${b.zh} 換入 ${get.name}${offer.cash?`，另付 US$${offer.cash.toLocaleString('en-US')} 遊戲現金`:''}。雙方名單已更新，不影響你的球員。`,offer,choices:['確認消息']};}
   return;
  }
 }
 if(type==='injury'||type==='clubhouse'||type==='offfield')s.event=storyEvent(s,data,s.teamId,type);
 else if(type==='training')s.event={type,player:p.id,title:`${p.name} 申請額外訓練`,text:`${p.name} 想加練找回節奏。要安排加練，還是保留體力？`,choices:['加練：手感提升，體力 −12','休息：體力 +15']};
 else if(type==='team')s.event={type,player:p.id,title:`${p.name} 提議球團恢復日`,text:`${p.name} 向教練團提議安排團隊活動，也有人希望把時間留給個別恢復。`,choices:['團隊活動：三人手感提升','個別恢復：全隊體力 +8']};
 else s.event=storyEvent(s,data,s.teamId,'clubhouse');
}

export function resolveEvent(s,data,choice){
 const e=s.event;if(!e)return;
 if(!Number.isInteger(choice)||choice<0||choice>=e.choices.length)throw new Error('請選擇事件提供的選項。');
 const status=eventChoiceStatus(s,data,e,choice);if(!status.ok)throw new Error(status.reason);
 const c=s.condition[e.player];
 if(e.type==='trade_offer'&&choice===0)executeTrade(s,data,e.offer);
 if(e.type==='offfield'&&e.options)applyClubhouseChoice(s,data,e,choice);
 if(e.type==='offfield'&&!e.options){const club=s.teams[e.teamId||s.teamId];club.morale=clamp((club.morale??50)+(choice===0?3:1),0,100);s.fictionalCases??=[];s.fictionalCases.unshift({day:s.day,name:e.fictionalName,scenario:e.scenario,status:e.choices[choice]});}
 if(e.type==='clubhouse'){if(e.options)applyClubhouseChoice(s,data,e,choice);else{const club=s.teams[e.teamId||s.teamId];club.morale=clamp((club.morale??50)+(choice===0?12:6),0,100);for(const p of rosterFor(s,data,e.teamId||s.teamId))s.condition[p.id].energy=clamp(s.condition[p.id].energy+(choice===0?-4:4),0,100);}}
 if(e.type==='training'){if(choice===0){c.form=1;c.formDays=4;c.energy=clamp(c.energy-12,0,100);}else c.energy=clamp(c.energy+15,0,100);}
 if(e.type==='team'){const own=rosterFor(s,data,s.teamId);if(choice===0){const shuffled=[...own].sort((a,b)=>a.id.localeCompare(b.id));for(let i=0;i<3;i++){const p=shuffled.splice(Math.floor(random(s)*shuffled.length),1)[0];s.condition[p.id].form=1;s.condition[p.id].formDays=4;}}else for(const p of own)s.condition[p.id].energy=clamp(s.condition[p.id].energy+8,0,100);}
 if(!e.newsId)publishEvent(s,e);
 addNews(s,{day:s.day,category:'decision',teamIds:[e.teamId||s.teamId],title:`處理結果：${e.title}`,text:e.choices[choice]+(e.options?'。'+e.options[choice].description:''),playerIds:e.participants||[e.player].filter(Boolean),fictional:e.type==='offfield'});
 s.eventLog.unshift({day:s.day,title:e.title,text:e.text,choice:e.choices[choice]+(e.options?'。'+e.options[choice].description:'')});s.eventLog=s.eventLog.slice(0,40);s.event=null;
}
/** The user's club has no games left this season (missed the playoffs or was eliminated). */
export const userSeasonOver=s=>s.phase==='finished'||s.phase==='playoffs'&&!teamAlive(s.playoffs,s.teamId);
export function nextDay(s,data,options={}){
 if(s.phase==='finished'||s.event)return [];
 recover(s,data);for(const club of Object.values(s.teams)){club.morale??=50;club.morale+=Math.sign(50-club.morale);}
 const results=[];
 if(s.phase==='regular'){
  for(const [away,home] of s.schedule[s.day])results.push(simulateGame(s,data,away,home,options));
  recordHalves(s,results);
  s.day++;
  if(s.day>=s.schedule.length){s.playoffs=startPlayoffs(postseasonFormat(s),standings(s).map(([id])=>id),halvesOrder(s));s.phase='playoffs';}
 }else{
  const po=s.playoffs;
  for(const series of po.series){if(seriesDone(series))continue;const {away,home}=seriesGame(series);const game=simulateGame(s,data,away,home,{...options,postseason:true});game.series=series.label;series.wins[series.teams.indexOf(game.winner)]++;series.played++;results.push(game);}
  po.game++;s.day++;
  advancePlayoffs(po);
  if(po.champion){s.champion=po.champion;s.phase='finished';}
 }
 rollInjuries(s,data,results);
 settleDay(s,data,results);
 const own=results.find(g=>g.away===s.teamId||g.home===s.teamId);if(own)s.lastGame=own;
 if(!s.aiOnly)for(const fn of HOOKS.daily)fn(s,data,results);
 s.history.unshift(...results.map(({batters,pitchers,lineups,...rest})=>rest));s.history=s.history.slice(0,180);
 if(s.phase!=='finished'){
  // Once the user's club is out, the rest of the postseason plays without club events.
  if(!s.aiOnly&&!s.event&&!userSeasonOver(s)){
  for(const p of rosterFor(s,data,s.teamId)){if(!s.condition[p.id].formDays&&random(s)<.025){s.condition[p.id].form=random(s)<.5?-1:1;s.condition[p.id].formDays=3+Math.floor(random(s)*3);}}
  const due=dueStory(s,data);
  if(due){s.event=due;publishEvent(s,due);}
  else if(random(s)<EVENT_RATE*gameShare(s)){makeEvent(s,data);if(s.event)publishEvent(s,s.event);}
  }
  if(random(s)<.55*gameShare(s)){const clubs=data.teams.filter(t=>t.id!==s.teamId),id=clubs[Math.floor(random(s)*clubs.length)].id;const r=random(s);const e=storyEvent(s,data,id,r<.25?'injury':r<.85?'clubhouse':'offfield');if(e?.type==='clubhouse'||e?.type==='offfield'&&e.options){const available=e.options.map((o,i)=>i).filter(i=>eventChoiceStatus(s,data,e,i).ok),choice=available[Math.floor(random(s)*available.length)];applyClubhouseChoice(s,data,e,choice);e.text+=` 球團處理：${e.choices[choice]}。${e.options[choice].description}`;}publishEvent(s,e);}
 }
 // Deadline market (v4.0): in the last 20 days before the deadline, contenders buy from rebuilding clubs.
 if(s.phase==='regular'){const left=tradeDeadline(s)-s.day;if(left>0&&left<=AI_DEADLINE_WINDOW&&random(s)<AI_DEADLINE_RATE)aiDeadlineTrade(s,data);}
 if(s.phase==='regular'&&!s.aiOnly){const left=tradeDeadline(s)-s.day;
  if(left===7||left===1)addNews(s,{category:'trade',teamIds:[s.teamId],title:left===7?'交易截止倒數 7 天':'明天就是交易截止日',text:`爭冠球隊：${data.teams.filter(t=>teamStrategy(s,data,t.id)==='contender').map(t=>t.zh).join('、')}。重建球隊：${data.teams.filter(t=>teamStrategy(s,data,t.id)==='rebuilding').map(t=>t.zh).join('、')}。交易提案會更頻繁。`});
  if(left===0)addNews(s,{category:'trade',teamIds:[s.teamId],title:'交易截止，名單底定',text:'本季交易窗口關閉，各隊將以現有陣容拚戰到季末。'});}
 recordDailyNews(s,data,results);
 return results;
}

// Fictional contracts and finances. USD; one contract covers the current season.
// World mode: each league pays on its own scale (NPB about 30% of MLB, CPBL about 8%).
export const LEAGUE_PAY={MLB:1,NPB:.3,KBO:.15,CPBL:.08};
// Club revenue and running costs follow the same league scale (only in world mode, where players carry a league).
export const moneyScale=s=>s?.world?(LEAGUE_PAY[s.league]??1):1;
// League gaps (narrowed in v2.0 so players move between leagues more): NPB, then KBO, then CPBL.
export const LEAGUE_SCALE={MLB:{shift:0,spread:1},NPB:{shift:-6,spread:.94},KBO:{shift:-9,spread:.91},CPBL:{shift:-12,spread:.88}};
/** Display scale 1–100 for the 20–80 engine ratings: MLB stars ≈ 99, a league-average MLB regular ≈ 70. */
export const g100=v=>v==null||Number.isNaN(v)?'—':Math.max(1,Math.min(100,Math.round(70+(v-50)*1.6)));
export const g100delta=d=>d*1.6;
const SKILL_KEYS=['contact','power','eye','stuff','control','movement'],ATHLETIC_KEYS=['speed','defense'];
export function worldRating(league,key,value){const k=LEAGUE_SCALE[league]||LEAGUE_SCALE.MLB;if(SKILL_KEYS.includes(key))return clamp(Math.round(49+(value-49)*k.spread+k.shift),20,80);if(ATHLETIC_KEYS.includes(key))return clamp(Math.round(value+k.shift/2),20,80);return value;}
export function marketSalary(p){const value=hasPitch(p)&&!hasBat(p)?pitchValue(p):Math.max(hasBat(p)?batValue(p):0,hasPitch(p)?pitchValue(p):0);return Math.round((250000+Math.pow(Math.max(0,value-40),2)*15000+(p.role==='SP'?350000:0))/50000)*50000;}
export function salaryOf(p){const pay=LEAGUE_PAY[p.league]??1;const base=marketSalary(p);return pay===1?base:Math.max(30000,Math.round(base*pay/10000)*10000);}
/** Contract salary: locked when the deal is signed (s.salaries); falls back to today's market price. */
export function salaryFor(s,p){return s?.salaries?.[p.id]??salaryOf(p);}
export const contractYears=(s,p)=>s?.contracts?.[p.id]??1;
export function payroll(s,data,teamId){return rosterFor(s,data,teamId).reduce((sum,p)=>sum+salaryFor(s,p),0);}
// Luxury tax (v4.0): the league line is the median club payroll x LUXURY_MARGIN. Each new season the board funds
// payroll only up to the line; the club pays wages above it itself, plus a tax that grows in consecutive years.
export const LUXURY_MARGIN=1.35,LUXURY_RATES=[.3,.5];
export function luxuryLine(s,data){const pays=data.teams.map(t=>payroll(s,data,t.id)).sort((a,b)=>a-b),n=pays.length,mid=n%2?pays[(n-1)/2]:(pays[n/2-1]+pays[n/2])/2;return Math.round(mid*LUXURY_MARGIN/100000)*100000;}
export function luxuryTax(over,streak){return over>0&&streak>0?Math.round(over*LUXURY_RATES[Math.min(streak,LUXURY_RATES.length)-1]/10000)*10000:0;}
export function salaryFractionRemaining(s){const plan=s.salaryPlan||{start:0,end:seasonGames(s),fraction:1};return Math.max(0,plan.fraction*(plan.end-s.day)/Math.max(1,plan.end-plan.start));}
export function dailySalary(s,data,teamId){const plan=s.salaryPlan;return Math.round(payroll(s,data,teamId)*(plan?plan.fraction/Math.max(1,plan.end-plan.start):1/seasonGames(s)));}
export function remainingSalary(s,data,teamId){return Math.ceil(payroll(s,data,teamId)*salaryFractionRemaining(s));}
// Save compatibility: versions 1..VERSION load; newer saves come from a newer app.
export function saveVersionSupported(v){return Number.isInteger(v)&&v>=1&&v<=VERSION;}
// A refreshed roster may add players (migrateSeason backfills their condition), but a save
// that still references removed players cannot be restored safely.
export function missingSavePlayers(s,data){
 const ids=new Set(data.players.map(p=>p.id)),refs=new Set();
 for(const club of Object.values(s.teams||{})){for(const id of club?.lineup||[])refs.add(id);for(const id of club?.rotation||[])refs.add(id);for(const id of Object.keys(club?.fielding||{}))refs.add(id);}
 for(const id of Object.keys(s.ownership||{}))refs.add(id);
 for(const id of Object.keys(s.batting||{}))refs.add(id);
 for(const id of Object.keys(s.pitching||{}))refs.add(id);
 return [...refs].filter(id=>!ids.has(id));
}
export function migrateSeason(s,data){
 const oldLength=s.schedule.length;
 if(oldLength===58&&s.phase==='regular'){
  const full=makeSchedule(data.teams.map(t=>t.id));s.schedule=[...s.schedule,...full.slice(oldLength)];
  s.salaryPlan??={start:s.day,end:SEASON_GAMES,fraction:Math.max(0,oldLength-s.day)/oldLength};
  s.scheduleUpgrade={from:oldLength,to:SEASON_GAMES,day:s.day};
 }
 s.year??=2026;s.career??=[];
 migratePlayoffs(s.playoffs);
 // CPBL half seasons (v3.2). Older saves start the first half from their current record; past games cannot be split.
 if(usesHalves(s)&&!s.halves){s.halves={first:{},second:{}};for(const id of Object.keys(s.teams)){const t=s.teams[id];s.halves.first[id]={w:t.w,l:t.l,rs:t.rs,ra:t.ra};}}
 s.salaryPlan??={start:0,end:seasonGames(s),fraction:1};
 initializeNews(s,data);
 if(s.event?.type==='clubhouse'&&s.event.scenario&&!s.event.options)designClubhouseChoices(s.event,data);
 s.storyQueue??=[];s.storyRecent??=[];s.storyFlags??={};
 // v1.6 stats: earned runs and decisions. Older rows treat every run as earned; decisions count from the upgrade day.
 for(const row of Object.values(s.pitching||{}))if(row.er==null){row.er=row.r;s.decisionStatsFrom??=s.day;}
 s.version=VERSION;s.ownership??={};s.tradeLog??=[];s.finance??={};
 for(const t of data.teams){
  const club=s.teams[t.id],roster=rosterFor(s,data,t.id);club.morale??=50;club.fielding??=assignFielding(club.lineup,data)||{};
  if(!s.finance[t.id]){const wages=payroll(s,data,t.id),remaining=remainingSalary(s,data,t.id);const opening=Math.ceil(remaining+20000000*moneyScale(s));s.finance[t.id]={cash:opening,openingCash:opening,budget:Math.ceil((wages*1.18+3000000*moneyScale(s))/100000)*100000,ticketPrice:35,income:0,salaryCost:0,operatingCost:0,tradeCash:0,ledger:[],sinceDay:s.day};}
  club.rotation=club.rotation.filter(id=>roster.some(p=>p.id===id&&hasPitch(p)));
 }
 for(const p of data.players){s.condition[p.id]??={energy:100,injury:0,form:0,formDays:0};if(s.condition[p.id].lastPlayed==null&&s.day>0)s.condition[p.id].lastPlayed=s.day-1;}
 // Freeze historical box-score affiliations before any trades occur.
 if(s.lastGame){for(const b of s.lastGame.batters||[])b.team_id??=s.lastGame.lineups?.[0]?.includes(b.id)?s.lastGame.away:s.lastGame.home;for(const p of s.lastGame.pitchers||[])p.team_id??=data.players.find(q=>q.id===p.id)?.team_id;}
 return s;
}
function settleDay(s,data,games){
 const date=s.day;const byTeam=new Map();for(const g of games){byTeam.set(g.away,{g,home:false});byTeam.set(g.home,{g,home:true});}
 for(const t of data.teams){const f=s.finance[t.id],match=byTeam.get(t.id);const wage=date<=seasonGames(s)?dailySalary(s,data,t.id):0;let income=0,cost=0,attendance=0;
  if(match){const standing=s.teams[t.id],win=standing.w/(standing.w+standing.l||1);attendance=match.home?Math.round(homeAttendance(fanWinPct(standing),f.ticketPrice)*(t.id===s.teamId&&s.fans?1+clamp((s.fans.sentiment-50)/250,-.2,.2):1)):0;const m=moneyScale(s)*(match.g.postseason?1:gameShare(s));income=Math.round((150000+attendance*(f.ticketPrice+12))*m);cost=Math.round((match.home?180000:75000)*m);}
  f.cash+=income-wage-cost;f.income+=income;f.salaryCost+=wage;f.operatingCost+=cost;if(attendance){f.homeGames=(f.homeGames||0)+1;f.attendanceTotal=(f.attendanceTotal||0)+attendance;}
  f.ledger.unshift({day:date,type:'operations',label:match?(match.home?'主場賽事':'客場賽事'):'休賽日',income,salary:wage,cost,attendance,net:income-wage-cost});f.ledger=f.ledger.slice(0,90);
 }
}
// Demand falls exponentially with price; elasticity and baseline grow with winning, capped by capacity.
// Revenue per fan is price + concessions, so the best price sits inside the range and depends on the record.
export const STADIUM_CAPACITY=45000,CONCESSION_PER_FAN=12;
export function homeAttendance(win,price){const w=clamp(Number.isFinite(win)?win:.5,0,1),base=24000+w*16000,elasticity=40+w*20;return Math.round(clamp(base*Math.exp(-(price-35)/elasticity),3000,STADIUM_CAPACITY));}
// Fans judge the club on a smoothed record (10-10 prior) so one early loss does not empty the stadium.
export function fanWinPct(t){return ((t?.w||0)+10)/((t?.w||0)+(t?.l||0)+20);}
export function gateEstimate(s,teamId,price){const fans=homeAttendance(fanWinPct(s.teams[teamId]),price);return {attendance:fans,gate:Math.round(fans*(price+CONCESSION_PER_FAN)*moneyScale(s)*(s.phase==='regular'?gameShare(s):1))};}
export function setTicketPrice(s,teamId,price){if(!Number.isInteger(price)||price<15||price>80)throw new Error('票價需介於 US$15–80。');s.finance[teamId].ticketPrice=price;}
// ---- Front-office strategies: each AI club values players differently.
export const STRATEGY_LABEL={contender:'爭冠',rebuilding:'重建',balanced:'觀望'};
export const STRATEGY_HINT={contender:'想用潛力換即戰力，重視目前能力，較不在意薪資與年齡。',rebuilding:'想累積年輕球員、甩掉高薪老將，重視年齡與便宜合約。',balanced:'依價值交易，補強陣容弱點。'};
// Strategies and untouchables only change when the day, record or rosters change.
const tradeMemo=new WeakMap();
function memo(s,kind,teamId,compute){
 const key=`${s.year||2026}|${s.day}|${s.tradeLog?.length||0}|${Object.keys(s.ownership||{}).length}`;
 let m=tradeMemo.get(s);if(!m||m.key!==key){m={key,v:new Map()};tradeMemo.set(s,m);}
 const k=kind+'|'+teamId;if(!m.v.has(k))m.v.set(k,compute());return m.v.get(k);
}
export function teamStrategy(s,data,teamId){return memo(s,'strategy',teamId,()=>computeStrategy(s,data,teamId));}
function computeStrategy(s,data,teamId){
 const ids=Object.keys(s.teams),games=s.teams[teamId].w+s.teams[teamId].l;let order;
 if(games>=12)order=standings(s).map(([id])=>id);
 else{const strength=id=>{const r=rosterFor(s,data,id).map(p=>tradeValue(p,s)).sort((a,b)=>b-a).slice(0,14);return r.reduce((a,b)=>a+b,0);};order=[...ids].sort((a,b)=>strength(b)-strength(a)||a.localeCompare(b));}
 const rank=order.indexOf(teamId)/Math.max(1,ids.length-1);
 return rank<=.34?'contender':rank>=.66?'rebuilding':'balanced';
}
function bestPosition(p){return hasPitch(p)&&!hasBat(p)?(p.role==='SP'?'SP':'RP'):positionsOf(p).find(x=>x!=='DH')||'DH';}
function positionNeed(s,data,teamId,p,excludeId){
 // Bonus when the incoming player would start over the club's current option at his spot.
 const roster=rosterFor(s,data,teamId).filter(q=>q.id!==excludeId&&q.id!==p.id),pos=bestPosition(p);
 if(pos==='SP'||pos==='RP'){const arms=roster.filter(q=>hasPitch(q)&&(pos==='RP'||q.role==='SP')).map(pitchValue).sort((a,b)=>b-a),slot=arms[pos==='SP'?4:6]??0;return pitchValue(p)>slot+3?1.12:1;}
 const best=roster.filter(q=>hasBat(q)&&positionsOf(q).includes(pos)).map(batValue).sort((a,b)=>b-a)[0]??0;
 return batValue(p)>best+3?1.12:1;
}
export function strategyValue(s,data,teamId,p,excludeId){
 const base=tradeValue(p,s),age=playerAge(s,p),salary=salaryFor(s,p)/1000000,strategy=teamStrategy(s,data,teamId);
 // Contract: a cheap multi-year deal is an asset, an expensive long one for an older player a burden.
 const years=Math.min(4,contractYears(s,p)),scale=moneyScale(s)||1,surplus=(salaryOf(p)-salaryFor(s,p))/1000000/scale;
 const termValue=surplus*years*.8-(age>=32?Math.max(0,years-1)*base*.08:0)-(strategy==='rebuilding'?salary/scale*Math.max(0,years-1)*.4:0);
 let v=base;
 if(strategy==='contender')v=base*(age>=29?1.15:age<=24?.85:1)+salary*.25;
 else if(strategy==='rebuilding')v=base*(age<=25?1.3:age>=31?.6:1)-salary*.9;
 return Math.max(3,(v+termValue)*positionNeed(s,data,teamId,p,excludeId));
}
// Players the user marked as not for sale: AI clubs will not ask for them. Up to USER_LOCK_MAX.
export const USER_LOCK_MAX=3;
export function userLocks(s,data){const ids=new Set(rosterFor(s,data,s.teamId).map(p=>p.id));return (s.userUntouchables||[]).filter(id=>ids.has(id));}
export function setUserLock(s,data,id,on){
 const cur=userLocks(s,data);
 if(!on){s.userUntouchables=cur.filter(x=>x!==id);return {ok:true};}
 if(cur.includes(id))return {ok:true};
 if(!rosterFor(s,data,s.teamId).some(p=>p.id===id))return {ok:false,reason:'只能把本隊球員設為非賣品。'};
 if(cur.length>=USER_LOCK_MAX)return {ok:false,reason:`非賣品最多 ${USER_LOCK_MAX} 人，請先取消其他人。`};
 s.userUntouchables=[...cur,id];return {ok:true};
}
export function untouchables(s,data,teamId){return memo(s,'untouchable',teamId,()=>computeUntouchables(s,data,teamId));}
function computeUntouchables(s,data,teamId){
 const strategy=teamStrategy(s,data,teamId),roster=rosterFor(s,data,teamId);
 const pool=strategy==='rebuilding'?roster.filter(p=>playerAge(s,p)<=25):roster;
 const n=strategy==='balanced'?1:2;
 return pool.map(p=>({id:p.id,v:tradeValue(p,s)})).sort((a,b)=>b.v-a.v).slice(0,n).map(x=>x.id);
}
export function tradeValue(p,s){const raw=hasPitch(p)&&!hasBat(p)?pitchValue(p):Math.max(hasBat(p)?batValue(p):0,hasPitch(p)?pitchValue(p):0);const age=playerAge(s,p);return Math.max(5,(raw-35)*4*(age<=26?1.15:age>=35?.8:1)-salaryFor(s,p)/1000000*.3);}
// ---- Contract talks: a player's asking salary and his hidden floor (both stable for a season).
export function contractAsk(s,p,league=p.league){
 const base=salaryOf({...p,league}),age=playerAge(s,p),h=idHash(p.id,'ask'+(s.year||2026));
 const club=s.teams[teamOf(s,p)],mood=club?((club.morale??50)-50)/500:0;
 let factor=1+(h%16)/100+(age<=29?.05:age>=34?-.12:0);
 const b=s.batting?.[p.id],pi=s.pitching?.[p.id];
 if(b?.pa>=150){const ops=((b.h+b.bb)/Math.max(1,b.ab+b.bb))+((b.h+(b.d||0)+2*(b.t||0)+3*b.hr)/Math.max(1,b.ab));factor+=clamp((ops-.72)*.6,-.1,.15);}
 if(pi?.outs>=150){const era=(pi.er??pi.r)*27/pi.outs;factor+=clamp((4.2-era)*.04,-.1,.15);}
 factor*=1+honorBonus(s,p);
 const ask=Math.max(10000,Math.round(base*factor/10000)*10000),floor=Math.round(ask*(.86+((h>>>5)%8)/100-mood)/10000)*10000;
 return {ask,floor,market:base};
}
/** How a salary offer is likely to land, without revealing the exact floor. */
// v4.1 awards (records.js keeps s.honors in sync): MVP or best pitcher in the last two seasons +10%, other awards +5%.
export function honorBonus(s,p){return (s?.honors?.[p.id]||[]).reduce((m,a)=>Math.max(m,a.id==='mvp'||a.id==='pitcher'?.1:.05),0);}
export function offerOutlook(ask,floor,offer){return offer>=ask?'sure':offer>=floor?'likely':offer>=floor*.95?'maybe':'no';}
export const OUTLOOK_LABEL={sure:'一定接受',likely:'應該會接受',maybe:'看他心情',no:'幾乎不可能'};
/** In-season extension for a player in the last year of his deal. */
export function extensionCheck(s,data,id){
 const p=data.players.find(x=>x.id===id),reasons=[];
 if(!p||teamOf(s,p)!==s.teamId)return {ok:false,reasons:['這名球員不在你的名單上。']};
 if(!s.contracts)reasons.push('這個模式沒有合約年限。');
 else if(contractYears(s,p)>1)reasons.push(`他的合約還有 ${contractYears(s,p)} 年，明年再談。`);
 if(s.phase==='finished')reasons.push('球季已結束，請在休賽季的到期合約處理。');
 const talk=s.extensionTalks?.[id];if(talk&&s.day-talk<15)reasons.push(`上次談判破裂，${15-(s.day-talk)} 天後才能再談。`);
 return {ok:!reasons.length,reasons,player:p,...contractAsk(s,p,s.league)};
}
export function extendContract(s,data,id,{salary,years}){
 const c=extensionCheck(s,data,id);if(!c.ok)throw new Error(c.reasons.join('\n'));
 salary=Math.round(Number(salary)/10000)*10000;years=Number(years);
 if(!Number.isInteger(years)||years<1||years>5||!(salary>0))throw new Error('請輸入合理的年薪與 1 到 5 年。');
 const p=c.player;
 if(salary<c.floor){(s.extensionTalks??={})[id]=s.day;const club=s.teams[s.teamId];club.morale=clamp((club.morale??50)-2,0,100);
  addNews(s,{category:'decision',teamIds:[s.teamId],playerIds:[id],title:`${p.name} 拒絕提前續約`,text:`球團開出年薪 US$${salary.toLocaleString('en-US')}，他覺得太低。15 天後可以再談。`});return {ok:false,player:p};}
 s.contracts[id]=1+years;(s.pendingSalary??={})[id]=salary;
 addNews(s,{category:'trade',teamIds:[s.teamId],playerIds:[id],title:`提前續約：${p.name}`,text:`${years} 年延長合約，明年起年薪 US$${salary.toLocaleString('en-US')}。`});
 return {ok:true,player:p,salary,years};
}
// ---- Midseason free agents: generated depth/import options, refreshed weekly, signable until the deadline.
const FA_NAMES={
 KBO:['艾德華','布雷迪','卡麥隆','德瑞克','馬汀尼','羅德斯','柯林頓','魏斯特','安德魯','費南多','葛瑞森','雷克斯'],
 CPBL:['艾德華','布雷迪','卡麥隆','德瑞克','馬汀尼','羅德斯','柯林頓','魏斯特','安德魯','費南多','葛瑞森','雷克斯'],
 NPB:['エドワーズ','ブレイディ','キャメロン','デレク','マルティネス','ロドリゲス','クリントン','ウェスト','アンドリュース','フェルナンド','グレイソン','レックス'],
 MLB:['Eddie Ward','Brady Cole','Cam Ferris','Derek Lunt','Manny Ortiz','Rod Sayer','Clint Moody','Wes Barlow','Drew Hale','Fernando Ruiz','Gray Tolliver','Rex Dunham'],
};
export const freeAgentDeadline=tradeDeadline;
export function freeAgentPool(s,data){
 const week=Math.floor(s.day/7),league=s.league||data.players[0]?.league||'MLB';
 if(s.faPool?.week===week&&s.faPool.teamId===s.teamId)return s.faPool.players.filter(p=>!data.players.some(q=>q.id===p.id));
 const all=data.players.filter(p=>p.team_id!=='FA'),byOvr=list=>[...list].sort((a,b)=>overall(b)-overall(a));
 const pitchers=byOvr(all.filter(p=>hasPitch(p)&&!hasBat(p))),batters=byOvr(all.filter(p=>hasBat(p)&&!hasPitch(p)));
 const imports=league!=='MLB',band=(list,i)=>{const lo=imports?0:.35,hi=imports?.18:.75,k=idHash(s.teamId,`fa${week}|${i}`);return list[Math.floor(list.length*(lo+(k%1000)/1000*(hi-lo)))]||list[0];};
 const players=[];
 for(let i=0;i<6;i++){
  const t=band(i<4?pitchers:batters,i),h=idHash(`${s.teamId}|${week}|${i}`,'fa'),id=`fa:${league}:${s.year||2026}:${week}:${i}`;
  const ratings=Object.fromEntries(Object.entries(t.ratings).map(([k,v],j)=>[k,clamp(Math.round(v+((h>>>(j*3))%7)-3+(imports?1:0)),20,80)]));
  const names=FA_NAMES[league]||FA_NAMES.MLB,name=names[(idHash(s.teamId,'fanames'+week)+i)%names.length];
  const p={id,name,source_name:name,team_id:'FA',league,origin:'INTL',position:t.position,positions:[...(t.positions||[t.position])],role:t.role,ratings,birth_date:`${(s.year||2026)-26-(h%8)}-06-01`,jersey_number:'—',status:'Active',simulated:true,bats:t.bats,throws:t.throws};
  p.ask=Math.round(salaryOf(p)*1.1/10000)*10000;players.push(p);
 }
 s.faPool={week,teamId:s.teamId,players};
 return players;
}
export function signCheck(s,data,id){
 const p=freeAgentPool(s,data).find(x=>x.id===id),reasons=[];
 if(!p)return {ok:false,reasons:['這名球員已不在市場上。']};
 const league=s.league;
 if(s.phase!=='regular'||s.day>=freeAgentDeadline(s))reasons.push(`季中簽約截止（第 ${freeAgentDeadline(s)} 日）${league==='CPBL'?'，相當於中職的 8/31 洋將大限':league==='KBO'?'，相當於韓職 8/15 的外籍球員替換期限':''}。`);
 const roster=rosterFor(s,data,s.teamId),lim=FOREIGN_LIMIT[league];
 if(lim&&isImport(p,league)&&importCount(roster,league)>=lim)reasons.push(`洋將名額已滿（每隊最多 ${lim} 人），先釋出一名洋將。`);
 if(roster.length>=100)reasons.push('名單已滿 100 人。');
 const f=s.finance[s.teamId],owed=Math.round(p.ask*salaryFractionRemaining(s));
 if(payroll(s,data,s.teamId)+p.ask>f.budget)reasons.push('簽下後薪資會超過預算。');
 if(f.cash-owed<remainingSalary(s,data,s.teamId))reasons.push('現金不足以支付剩餘球季薪資。');
 return {ok:!reasons.length,reasons,player:p,owed};
}
/** Signs a pool player for the rest of the season. Returns the new player; callers must rebuild `data` from s.playerPool. */
export function signFreeAgent(s,data,id){
 const c=signCheck(s,data,id);if(!c.ok)throw new Error(c.reasons.join('\n'));
 const p={...c.player,team_id:s.teamId};delete p.ask;
 s.playerPool??=data.players.slice();s.playerPool.push(p);
 s.ownership[p.id]=s.teamId;s.condition[p.id]={energy:100,injury:0,form:0,formDays:0};
 (s.contracts??={})[p.id]=1;(s.salaries??={})[p.id]=c.player.ask;
 s.faPool.players=s.faPool.players.filter(x=>x.id!==id);
 addNews(s,{category:'trade',teamIds:[s.teamId],playerIds:[p.id],title:`季中簽約：${p.name}`,text:`簽下${isImport(p,s.league)?'洋將':'自由球員'} ${p.name}（遊戲生成的虛構球員），本季年薪 US$${c.player.ask.toLocaleString('en-US')}，合約到季末。`});
 return p;
}
// ---- Releasing a player: the club pays the rest of this season's salary now; he becomes a free agent.
/** opts.controlled: an offseason auto-renewal (club-controlled player) can be let go before his new deal starts. */
export function releaseCheck(s,data,id,opts={}){
 const p=data.players.find(x=>x.id===id),reasons=[];
 if(!p||teamOf(s,p)!==s.teamId)return {ok:false,reasons:['這名球員不在你的名單上。']};
 if(s.phase==='finished'&&!s.offseasonTrades)reasons.push('球季已結束，請進入休賽季再處理。');
 if(s.phase==='finished'&&contractYears(s,p)<=1&&!opts.controlled)reasons.push('他的合約今年到期，請在休賽季的「到期合約」選擇放走。');
 const roster=rosterFor(s,data,s.teamId).filter(x=>x.id!==id),healthy=roster.filter(x=>!s.condition[x.id].injury);
 if(roster.length<26)reasons.push('名單至少要保留 26 人。');
 if(!assignFielding(healthy.filter(hasBat).map(x=>x.id),data)||healthy.filter(hasPitch).length<9)reasons.push('釋出後無法組成完整陣容（九個守位、至少 9 名投手）。');
 if(s.event?.participants?.includes(id))reasons.push('請先處理和他有關的事件。');
 const pay=salaryFor(s,p),owed=Math.round(pay*(s.phase==='finished'?0:salaryFractionRemaining(s))+pay*Math.max(0,contractYears(s,p)-1));
 if(s.finance[s.teamId].cash<owed)reasons.push('現金不足以付清剩餘薪資。');
 return {ok:!reasons.length,reasons,owed,player:p};
}
export function releasePlayer(s,data,id,opts={}){
 const r=releaseCheck(s,data,id,opts);if(!r.ok)throw new Error(r.reasons.join('\n'));
 const f=s.finance[s.teamId],p=r.player;
 f.cash-=r.owed;f.salaryCost+=r.owed;f.ledger.unshift({day:s.day,type:'release',label:`釋出 ${p.name}（付清剩餘合約）`,income:0,salary:r.owed,cost:0,attendance:0,net:-r.owed});f.ledger=f.ledger.slice(0,90);
 s.ownership[id]='FA';(s.released??=[]).unshift({day:s.day,id,name:p.name,owed:r.owed});
 const club=s.teams[s.teamId];
 if(club.lineup.includes(id)){club.lineup=autoLineup(rosterFor(s,data,s.teamId),s.condition);club.fielding=assignFielding(club.lineup,data);}
 club.rotation=(club.rotation||[]).filter(x=>x!==id);
 if(playerTraits(s,p).includes('leader')){club.morale=clamp((club.morale??50)-5,0,100);}
 addNews(s,{category:'trade',teamIds:[s.teamId],playerIds:[id],title:`釋出 ${p.name}`,text:`${data.teams.find(t=>t.id===s.teamId).zh} 釋出 ${p.name}，付清剩餘合約 US$${r.owed.toLocaleString('en-US')}。他將以自由球員身分等待其他球隊。`});
 for(const fn of HOOKS.release||[])fn(s,data,p,r.owed);
 return r;
}
// ---- Trades v3: up to 3 players each way, cash either way (positive: proposer pays; negative: the other club pays).
// Foreign-player limits (world mode sets p.origin). Kept here so trades and releases can check them.
export const FOREIGN_LIMIT={NPB:10,KBO:4,CPBL:6};const HOME_OF={JPN:'NPB',KOR:'KBO',TWN:'CPBL',INTL:'MLB'};
export const isImport=(p,league)=>!!league&&league!=='MLB'&&!!p.origin&&HOME_OF[p.origin]!==league;
export const importCount=(players,league)=>players.filter(p=>isImport(p,league)).length;
// Hooks other modules install (GM layer): daily updates and the user's trade price.
// Shared through globalThis so cache-busted imports (engine.js?v=N) still see one hook list.
export const HOOKS=globalThis.__dugoutHooks??={daily:[],beforeTrade:[],release:[],userTradeMarkup:null};
export const TRADE_MAX_PLAYERS=3,TRADE_CASH_LIMIT=20000000,CASH_PER_VALUE=400000;
export function normOffer(o){
 const list=(arr,one)=>[...new Set((arr&&arr.length?arr:one?[one]:[]).filter(Boolean))];
 const give=list(o.give,o.giveId),get=list(o.get,o.getId);
 return {fromTeam:o.fromTeam,targetTeam:o.targetTeam,give,get,cash:Number(o.cash||0),giveId:give[0],getId:get[0]};
}
// A package is worth its best piece plus diminishing credit for the rest (stars beat quantity).
const PACKAGE_WEIGHTS=[1,.55,.3];
export function packageValue(values){return [...values].sort((a,b)=>b-a).reduce((sum,v,i)=>sum+v*(PACKAGE_WEIGHTS[i]??.2),0);}
export function evaluateTrade(s,data,input){
 const offer=normOffer(input),{targetTeam,give:giveIds,get:getIds,cash}=offer,my=offer.fromTeam||s.teamId;
 const find=id=>data.players.find(p=>p.id===id),gives=giveIds.map(find),gets=getIds.map(find),reasons=[];
 const offseason=s.phase==='finished'&&!!s.offseasonTrades;
 if(!offseason&&(s.phase!=='regular'||s.day>=tradeDeadline(s)))reasons.push(`交易窗口未開：例行賽前 ${tradeDeadline(s)} 日與休賽季可以交易。`);
 if(!gives.length&&!(cash>0)||!gets.length&&!(cash<0))return {ok:false,reasons:[!gives.length?'只買人時必須由本隊付現金。':'只賣人時必須由對方付現金。'],neededCash:0,offer};
 if(!s.teams[targetTeam]||targetTeam===my||gives.some(p=>!p||teamOf(s,p)!==my)||gets.some(p=>!p||teamOf(s,p)!==targetTeam))return {ok:false,reasons:['球員所屬已改變，請重新選擇。'],neededCash:0,offer};
 if(offseason&&s.contracts&&[...gives,...gets].some(p=>contractYears(s,p)<=1))reasons.push('合約到期的球員在休賽季不能交易，請在合約清單處理。');
 if(s.league==='CPBL'&&s.phase!=='finished'&&[...gives,...gets].some(p=>isImport(p,'CPBL')))reasons.push('中職規定：洋將同一年度內不得轉換球隊（季中不能交易洋將）。');
 if(gives.length>TRADE_MAX_PLAYERS||gets.length>TRADE_MAX_PLAYERS)return {ok:false,reasons:[`每邊最多 ${TRADE_MAX_PLAYERS} 名球員。`],neededCash:0,offer};
 if(!Number.isSafeInteger(cash)||Math.abs(cash)>TRADE_CASH_LIMIT||cash%10000)return {ok:false,reasons:['交易現金需為 1 萬美元的倍數，且不超過 2,000 萬美元。'],neededCash:0,offer};
 if([...gives,...gets].some(p=>s.condition[p.id].injury))reasons.push('此版本不開放交易傷兵。');
 if(s.event?.type==='clubhouse'&&s.event.participants?.some(id=>giveIds.includes(id)||getIds.includes(id)))reasons.push('請先處理更衣室事件，再交易相關球員。');
 const sal=list=>list.reduce((a,p)=>a+salaryFor(s,p),0),delta=sal(gets)-sal(gives),myPayroll=payroll(s,data,my)+delta,otherPayroll=payroll(s,data,targetTeam)-delta;
 const myRemaining=Math.ceil(myPayroll*salaryFractionRemaining(s)),otherRemaining=Math.ceil(otherPayroll*salaryFractionRemaining(s));
 if(myPayroll>s.finance[my].budget)reasons.push('交易後本季薪資超過你的薪資預算。');
 if(otherPayroll>s.finance[targetTeam].budget)reasons.push('對方球隊無法容納交易後薪資。');
 if(cash>0&&s.finance[my].cash-cash<myRemaining)reasons.push('支付現金後不足以保留剩餘球季薪資。');
 if(cash<0&&s.finance[targetTeam].cash+cash<otherRemaining)reasons.push('對方現金不足，付不出這筆錢。');
 const locked=targetTeam!==s.teamId?untouchables(s,data,targetTeam):[];
 for(const p of gets)if(locked.includes(p.id))reasons.push(`${data.teams.find(t=>t.id===targetTeam).zh} 將 ${p.name} 列為非賣品。`);
 const receive=packageValue(gives.map(p=>strategyValue(s,data,targetTeam,p,getIds[0]??null))),lose=packageValue(gets.map(p=>strategyValue(s,data,targetTeam,p,null)));
 const markup=my===s.teamId&&HOOKS.userTradeMarkup?HOOKS.userTradeMarkup(s):1,perValue=CASH_PER_VALUE*(moneyScale(s)||1),offered=receive+cash/perValue,wanted=lose*1.05*markup;
 // Positive: what we must add; negative: the most the other club would pay us on top.
 const step=perValue>=400000?50000:10000,balance=(wanted-receive)*perValue,neededCash=balance>0?Math.ceil(balance/step)*step:-Math.floor(-balance/step)*step;
 if(offered<wanted)reasons.push(neededCash>0?`對方認為價值不足，這組球員約需由本隊附加 US$${neededCash.toLocaleString('en-US')}。`:`對方最多只願意付 US$${(-neededCash).toLocaleString('en-US')}。`);
 for(const id of [my,targetTeam]){
  const out=id===my?giveIds:getIds,inn=id===my?gets:gives;
  const roster=rosterFor(s,data,id).filter(p=>!out.includes(p.id)).concat(inn),healthy=roster.filter(p=>!s.condition[p.id].injury);
  const limit=FOREIGN_LIMIT[s.league],before=importCount(rosterFor(s,data,id),s.league),after=importCount(roster,s.league);
  if(limit&&after>limit&&after>before)reasons.push(`${id===my?'本隊':'對方'}交易後洋將 ${after} 人，超過每隊 ${limit} 人上限。`);
  if(!assignFielding(healthy.filter(hasBat).map(p=>p.id),data)||healthy.filter(hasPitch).length<9)reasons.push(id===my?'本隊交易後無法組成完整陣容（九個守位、至少 9 名投手）。':'對方交易後無法組成完整陣容。');
 }
 return {ok:reasons.length===0,reasons,neededCash,delta,myPayroll,otherPayroll,remainingCash:s.finance[my].cash-cash,myRemaining,offered,wanted,offer};
}
// Counteroffers: alternatives the AI club would accept, built from the rejected draft.
export function tradeCounters(s,data,input){
 const offer=normOffer(input),my=offer.fromTeam||s.teamId,target=offer.targetTeam,current=evaluateTrade(s,data,offer);if(current.ok||!offer.get.length)return [];
 if(current.reasons.some(r=>/非賣品|所屬已改變|截止|傷兵/.test(r)))return [];
 const settle=o=>{const r=evaluateTrade(s,data,o);if(r.ok)return r.offer;if(r.neededCash&&Math.abs(r.neededCash)<=TRADE_CASH_LIMIT){const withCash={...r.offer,cash:Math.max(r.neededCash,-TRADE_CASH_LIMIT)};const again=evaluateTrade(s,data,withCash);if(again.ok)return again.offer;}return null;};
 const cashText=o=>o.cash>0?`，本隊附加 US$${o.cash.toLocaleString('en-US')}`:o.cash<0?`，對方付 US$${(-o.cash).toLocaleString('en-US')}`:'（不加現金）';
 const name=id=>data.players.find(p=>p.id===id).name,out=[];
 const same=settle({...offer,cash:Math.min(offer.cash,0)});if(same&&same.cash!==offer.cash)out.push({label:`照原組合${cashText(same)}`,offer:same});
 const pickBest=(list,build,label)=>{let best=null;for(const p of list){const o=settle(build(p));if(o&&(!best||o.cash<best.o.cash||o.cash===best.o.cash&&tradeValue(p,s)<tradeValue(best.p,s)))best={p,o};}if(best)out.push({label:label(best.p,best.o),offer:best.o});};
 const mine=rosterFor(s,data,my).filter(p=>!offer.give.includes(p.id)&&!s.condition[p.id].injury&&!(my===s.teamId&&userLocks(s,data).includes(p.id)));
 if(offer.give.length<TRADE_MAX_PLAYERS)pickBest(mine,p=>({...offer,give:[...offer.give,p.id],cash:0}),(p,o)=>`對方要求再加上本隊的 ${p.name}${cashText(o)}`);
 if(offer.get.length>1)for(const id of offer.get){const o=settle({...offer,get:offer.get.filter(x=>x!==id),cash:0});if(o){out.push({label:`拿掉 ${name(id)}${cashText(o)}`,offer:o});break;}}
 const first=data.players.find(p=>p.id===offer.get[0]);if(!first)return out.slice(0,3);
 const theirs=rosterFor(s,data,target).filter(p=>!offer.get.includes(p.id)&&!s.condition[p.id].injury&&hasBat(p)===hasBat(first)&&hasPitch(p)===hasPitch(first));
 pickBest(theirs,p=>({...offer,get:[p.id,...offer.get.slice(1)],cash:0}),(p,o)=>`把 ${first.name} 改成對方的 ${p.name}${cashText(o)}`);
 return out.slice(0,3);
}
export function executeTrade(s,data,input){
 const result=evaluateTrade(s,data,input);if(!result.ok)throw new Error(result.reasons.join('\n'));
 const offer=result.offer,{give,get,targetTeam,cash}=offer,my=offer.fromTeam||s.teamId;
 if(my===s.teamId||targetTeam===s.teamId)for(const fn of HOOKS.beforeTrade||[])fn(s,data,offer);
 for(const id of give)s.ownership[id]=targetTeam;for(const id of get)s.ownership[id]=my;
 s.finance[my].cash-=cash;s.finance[my].tradeCash-=cash;s.finance[targetTeam].cash+=cash;s.finance[targetTeam].tradeCash+=cash;
 for(const id of [my,targetTeam]){
  const outgoing=id===my?give:get,incoming=(id===my?get:give).filter(pid=>hasBat(data.players.find(p=>p.id===pid)));
  let k=0;const ids=s.teams[id].lineup.map(pid=>outgoing.includes(pid)?incoming[k++]:pid).filter(Boolean);
  const assignment=ids.length===9&&new Set(ids).size===9?assignFielding(ids,data,s.teams[id].fielding):null;
  if(assignment){s.teams[id].lineup=ids;s.teams[id].fielding=assignment;}else{s.teams[id].lineup=autoLineup(rosterFor(s,data,id),s.condition);s.teams[id].fielding=assignFielding(s.teams[id].lineup,data);}
  s.teams[id].rotation=rosterFor(s,data,id).filter(hasPitch).sort((a,b)=>(b.role==='SP')-(a.role==='SP')||pitchValue(b)-pitchValue(a)).slice(0,5).map(p=>p.id);
 }
 s.tradeLog.unshift({day:s.day,fromTeam:my,targetTeam,give:[...give],get:[...get],giveId:give[0],getId:get[0],cash});
 const find=id=>data.players.find(p=>p.id===id);
 if(my===s.teamId||targetTeam===s.teamId){
  const own=my===s.teamId?my:targetTeam,outs=(own===my?give:get).map(find),inns=(own===my?get:give).map(find),club=s.teams[own];
  const reactions=[];
  for(const pOut of outs)if(playerTraits(s,pOut).includes('leader')){club.morale=clamp((club.morale??50)-6,0,100);reactions.push(`送走更衣室領袖 ${pOut.name}，球隊氣氛 −6`);}
  const promised=s.storyFlags?.promised_no_trade;
  if(promised!=null&&s.day-promised<=30){club.morale=clamp((club.morale??50)-10,0,100);delete s.storyFlags.promised_no_trade;reactions.push('違背「不交易」承諾，球員對球團失去信任，球隊氣氛 −10');}
  const ranks=rosterFor(s,data,own).map(p=>tradeValue(p,s)).sort((a,b)=>b-a);
  for(const pIn of inns)if(tradeValue(pIn,s)>=(ranks[2]??0)){club.morale=clamp((club.morale??50)+4,0,100);reactions.push(`明星新援 ${pIn.name} 加入，球隊氣氛 +4`);}
  if(reactions.length)addNews(s,{category:'decision',teamIds:[own],playerIds:[...give,...get],title:'更衣室對交易的反應',text:reactions.join('；')+'。'});
 }
 const names=ids=>ids.map(id=>find(id).name).join('、'),club=id=>data.teams.find(t=>t.id===id).zh;
 const money=cash>0?`，${club(my)} 另付 US$${cash.toLocaleString('en-US')} 遊戲現金`:cash<0?`，${club(targetTeam)} 另付 US$${(-cash).toLocaleString('en-US')} 遊戲現金`:'';
 addNews(s,{category:'trade',teamIds:[my,targetTeam],playerIds:[...give,...get],title:`交易成交：${club(my)} ↔ ${club(targetTeam)}`,text:`${club(my)} 送出 ${names(give)}，換入 ${club(targetTeam)} 的 ${names(get)}${money}。`});return result;
}

// Season newspaper: snapshots survive trades, save reloads and the short game history.
export function addNews(s,item){
 s.news??=[];s.newsSeq=(s.newsSeq||0)+1;
 const entry={id:s.newsSeq,day:s.day,category:'clubhouse',teamIds:[],playerIds:[],...item};s.news.unshift(entry);return entry.id;
}
function publishEvent(s,e){
 if(!e)return;
 e.newsId=addNews(s,{category:e.type==='trade_offer'?'proposal':e.type==='league_trade'?'trade':e.type==='team'||e.type==='training'?'training':e.type,teamIds:e.offer?[e.offer.fromTeam,e.offer.targetTeam]:[e.teamId||s.teamId],playerIds:e.participants||[e.player].filter(Boolean),title:e.title,text:e.text,fictional:e.type==='offfield'});
}
export const STORY_SCENARIOS={
 clubhouse:['argument','meeting','coach','role','music','welcome','prank','bus'],
 injury:['bathroom','luggage','cooking','sneeze','pet','sleep'],
 offfield:['curfew','late','interview','social']
};
// v4.5 historical greats are real people, some of them no longer living: they never appear in off-field stories.
export const isLegend=p=>String(p?.id||'').startsWith('legend:');
function storyEvent(s,data,teamId,type,forcedScenario){
 const roster=rosterFor(s,data,teamId).filter(p=>!s.condition[p.id].injury&&!isLegend(p)),p=roster[Math.floor(random(s)*roster.length)];
 if(!p)return null;
 const other=roster.filter(q=>q.id!==p.id),q=other[Math.floor(random(s)*other.length)]||p;
 const list=STORY_SCENARIOS[type],scenario=forcedScenario||list[Math.floor(random(s)*list.length)];
 const e={type,teamId,player:p.id,participants:[p.id],scenario};
 if(type==='offfield'){
  // Minor, non-criminal discipline stories with roster players. Crimes are never attributed to real people.
  const fine=Math.max(1000,Math.round(10000*(moneyScale(s)||1)/1000)*1000),pl=(id,energy=0,form=0,days=0)=>({id,energy,form,days});
  const stories={
   curfew:[`${p.name} 違反門禁`,`${p.name} 客場住宿時過了門禁才回飯店，隔天被教練團發現。隊友在看球團怎麼處理。`,[{label:'依隊規罰款，並公開說明',morale:6,teamEnergy:0,players:[pl(p.id,0,-1,3)],income:fine},{label:'私下約談，不對外公開',morale:2,teamEnergy:0,players:[pl(p.id,0,1,2)]},{label:'全隊門禁提早一小時',morale:7,teamEnergy:-5,players:[]}]],
   late:[`${p.name} 練習遲到`,`${p.name} 今天練習遲到半小時，說是鬧鐘沒響。這已經不是第一次了。`,[{label:'罰他賽前加練',morale:5,teamEnergy:0,players:[pl(p.id,-14)]},{label:'記一次警告就好',morale:-2,teamEnergy:0,players:[pl(p.id,0,1,2)]},{label:`請 ${q.name} 以隊長身分處理`,morale:6,teamEnergy:0,players:[pl(q.id,-4)]}]],
   interview:[`${p.name} 採訪失言`,`${p.name} 賽後受訪時抱怨球團的調度，報導一出，媒體和球迷議論紛紛。`,[{label:'要求他公開道歉',morale:6,teamEnergy:0,players:[pl(p.id,0,-1,3)]},{label:'私下溝通，對外低調處理',morale:2,teamEnergy:0,players:[]},{label:'球團發聲明力挺球員',morale:-4,teamEnergy:0,players:[pl(p.id,0,1,4)]}]],
   social:[`${p.name} 社群發文惹議`,`${p.name} 在社群和酸民筆戰，截圖被轉到各大論壇。`,[{label:'要求刪文並上媒體訓練課',morale:5,teamEnergy:-2,players:[pl(p.id,0,-1,2)]},{label:'暫停他的社群帳號一週',morale:3,teamEnergy:0,players:[]},{label:'不干涉，讓他自己處理',morale:-5,teamEnergy:0,players:[pl(p.id,0,1,2)]}]],
  };
  const [title,text,options]=stories[scenario];
  Object.assign(e,{participants:[p.id],title:`場外：${title}`,text,options:options.map(o=>({...o,players:o.players.filter(x=>x.energy||x.form)}))});
  describeOptions(e,data);e.choices=e.options.map(o=>o.label);return e;
 }
 if(type==='injury'){
  const stories={bathroom:['浴室滑倒','在飯店浴室滑倒，腳踝扭傷'],luggage:['搬行李拉傷','搬行李箱時拉傷背部'],cooking:['備餐小意外','在住處切水果時割傷手指'],sneeze:['打噴嚏閃到腰','打噴嚏時突然閃到腰'],pet:['追寵物扭傷','追逐跑出門的寵物時扭傷手腕'],sleep:['落枕無法轉頭','睡醒後嚴重落枕，暫時無法正常訓練']};
  const [title,text]=stories[scenario];const days=3+Math.floor(random(s)*5);
  const remaining=roster.filter(x=>x.id!==p.id);
  const viable=!!assignFielding(remaining.filter(hasBat).map(x=>x.id),data)&&remaining.some(hasPitch);
  if(viable)s.condition[p.id].injury=days;else s.condition[p.id].energy=clamp(s.condition[p.id].energy-8,0,100);
  return {...e,title:`${p.name}：${title}`,text:`${p.name} ${text}。${viable?`醫療團隊建議休養 ${days} 個比賽日，健康球員將自動遞補。`:'檢查後無須進傷兵名單，體力 −8，持續觀察。'}`,choices:['安排醫療照護並追蹤恢復']};
 }
 const stories={argument:[`${p.name} 與 ${q.name} 在更衣室吵架`,`${p.name} 與 ${q.name} 對場上配合有不同看法，賽後在更衣室提高音量爭論。隊友希望教練團出面協調。`],meeting:[`${p.name} 召開全隊會議`,`${p.name} 主動召集隊友，在更衣室討論近期表現與接下來的目標。大家等你決定會議要談多深。`],coach:[`${p.name} 與教練意見不合`,`${p.name} 對教練安排的打擊或投球訓練提出異議，雙方在訓練場爭論。需要釐清溝通方式與球員角色。`],role:[`${p.name} 希望增加出賽機會`,`${p.name} 走進教練室，要求說明未來的輪休與出賽規劃。${q.name} 願意協助溝通。`],music:[`${p.name} 與 ${q.name} 的音樂之爭`,`${p.name} 想在更衣室播放搖滾樂，${q.name} 卻希望安靜準備。兩人為音量互不相讓。`],welcome:[`${p.name} 主動帶隊友融入球隊`,`${p.name} 邀請 ${q.name} 與幾名隊友一起聚餐，提議讓全隊更熟悉彼此。`],prank:[`${p.name} 的玩笑讓 ${q.name} 不開心`,`${p.name} 把 ${q.name} 的置物櫃貼滿便利貼，原本想活絡氣氛，對方卻覺得準備時間被打斷。`],bus:[`${p.name} 在巴士上發起球隊問答`,`${p.name} 在客場巴士上發起問答，${q.name} 一路答錯成為笑點。隊友希望把這份熱絡延續到球場。`]};
 const [title,text]=stories[scenario];return designClubhouseChoices({...e,participants:['meeting','coach'].includes(scenario)?[p.id]:[p.id,q.id],title:`更衣室：${title}`,text},data);
}
// Explicit scenario entry point for deterministic content checks.
export function makeStoryEvent(s,data,teamId,type,scenario){return storyEvent(s,data,teamId,type,scenario);}
function recordDailyNews(s,data,games){
 if(!games.length)return;
 const club=id=>data.teams.find(t=>t.id===id).zh;
 addNews(s,{category:'scores',teamIds:games.flatMap(g=>[g.away,g.home]),title:`第 ${s.day} 日全聯盟賽果`,text:`${games.length} 場比賽結束。`,scores:games.map(g=>({away:g.away,home:g.home,score:g.score,winner:g.winner,postseason:g.postseason}))});
 const bats=games.flatMap(g=>g.batters).sort((a,b)=>b.hr-a.hr||b.h-a.h||b.rbi-a.rbi),best=bats[0];
 if(best){const p=data.players.find(p=>p.id===best.id);addNews(s,{category:'performance',teamIds:[best.team_id],playerIds:[p.id],title:`單日焦點：${p.name} ${best.hr>=2?`${best.hr} 轟爆發`:best.h>=4?`${best.h} 安猛打`:`貢獻 ${best.rbi} 分打點`}`,text:`${club(best.team_id)} 的 ${p.name} 今日 ${best.ab} 打數 ${best.h} 安打、${best.hr} 支全壘打、${best.rbi} 分打點。`});}
 const biggest=[...games].sort((a,b)=>Math.abs(b.score[0]-b.score[1])-Math.abs(a.score[0]-a.score[1]))[0];
 if(Math.abs(biggest.score[0]-biggest.score[1])>=8)addNews(s,{category:'performance',teamIds:[biggest.away,biggest.home],title:`大比分之戰：${club(biggest.winner)} 拿下勝利`,text:`${club(biggest.away)} ${biggest.score[0]}：${biggest.score[1]} ${club(biggest.home)}。`});
 if(s.day===seasonGames(s))addNews(s,{category:'milestone',teamIds:s.playoffs.seeds,title:`例行賽落幕，${s.playoffs.seeds.length} 隊晉級季後賽`,text:s.playoffs.seeds.map(id=>`${club(id)}（${s.playoffs.notes?.[id]||'晉級'}）`).join('、')+`。首輪：${s.playoffs.roundLabel}。`});
 if(s.champion)addNews(s,{category:'milestone',teamIds:[s.champion],title:`${club(s.champion)} 奪下總冠軍`,text:'本季最後一戰落幕，冠軍球團正式誕生。'});
}
function initializeNews(s,data){
 if(s.news)return;
 s.news=[];s.newsSeq=0;s.newsSinceDay=s.day;
 for(const event of [...(s.eventLog||[])].reverse())addNews(s,{day:event.day,category:'decision',teamIds:[s.teamId],title:event.title,text:event.text+' 處理：'+event.choice});
 const byDay=new Map();for(const game of [...(s.history||[])].reverse()){const day=game.day+1;if(!byDay.has(day))byDay.set(day,[]);byDay.get(day).push(game);}
 for(const [day,games] of byDay)addNews(s,{day,category:'scores',teamIds:games.flatMap(g=>[g.away,g.home]),title:`第 ${day} 日已留存賽果`,text:'由舊存檔保留的賽事補入；更新前未保留的新聞無法回溯。',scores:games.map(g=>({away:g.away,home:g.home,score:g.score,winner:g.winner,postseason:g.postseason}))});
 if(s.event)publishEvent(s,s.event);
}

// Scenario-specific decisions. Every displayed consequence is applied by the engine.
function designClubhouseChoices(e,data){
 const p=e.participants?.[0]||e.player,q=e.participants?.[1]||p;
 const name=id=>data.players.find(p=>p.id===id)?.name||'球員';
 const player=(id,energy=0,form=0,days=0)=>({id,energy,form,days});
 const option=(label,morale,teamEnergy=0,players=[],cost=0)=>({label,morale,teamEnergy,players,cost});
 const both=(energy,form=0,days=0)=>[...new Set([p,q])].map(id=>player(id,energy,form,days));
 const catalog={
 argument:[option('讓兩人面對面檢討配合',5,0,both(-8,1,2)),option(`要求 ${name(p)} 道歉，確立紀律`,9,0,[player(p,0,-1,3)]),option('先分開冷靜，今天取消檢討',-6,6)],
 meeting:[option(`授權 ${name(p)} 主持閉門會議`,9,-6,[player(p,0,1,3)]),option('教練帶全隊做影片檢討',4,-10,[player(p,0,1,5)]),option('把會議延後，今天先恢復體力',-4,12)],
 coach:[option('支持教練的原定訓練，要求照表執行',8,0,[player(p,-4,-1,3)]),option(`替 ${name(p)} 設計個別訓練`,-3,0,[player(p,-12,1,4)]),option('暫停爭論，讓球員休息一天',-5,0,[player(p,20)])],
 role:[option(`安排 ${name(p)} 專項加練爭取機會`,2,0,[player(p,-14,1,4)]),option(`請 ${name(q)} 陪同說明輪休規劃`,7,0,both(-6)),option('維持競爭原則，不做出賽承諾',4,0,[player(p,0,-1,2)])],
 music:[option('設置安靜準備時段，請大家戴耳機',7,0,[player(p,0,-1,1)]),option('每天由不同球員輪流選歌',4,-4,both(0,1,2)),option('自費改善休息區，分開音樂與安靜空間',10,3,[],40000)],
 welcome:[option('球團買單，安排全隊聚餐',11,-5,[],60000),option(`讓 ${name(p)} 與 ${name(q)} 小組聚餐`,4,0,both(-6,1,3)),option('把聚餐留到休賽日，今晚先休息',-2,10)],
 prank:[option(`請 ${name(p)} 清理置物櫃並道歉`,8,0,[player(p,-8),player(q,0,1,2)]),option('把惡作劇改成自願參加的小活動',4,-5,both(0,1,2)),option('即刻禁止更衣室惡作劇',9,0,[player(p,0,-1,3)])],
 bus:[option('讓問答繼續，大家一起參與',7,-6,both(0,1,2)),option('改成戰術問答，由教練帶討論',3,-9,[player(p,0,1,4)]),option('結束活動，把車程留給睡眠',-3,12)]
 };
 const options=catalog[e.scenario];if(!options)return e;
 e.options=options;describeOptions(e,data);e.choices=options.map(o=>o.label);return e;
}
function describeOptions(e,data){
 const name=id=>data.players.find(p=>p.id===id)?.name||'球員',signed=n=>(n>0?'+':'−')+Math.abs(n);
 for(const o of e.options){const parts=[];if(o.morale||!o.players?.length&&!o.teamEnergy&&!o.cost&&!o.income)parts.push(`球隊氣氛 ${signed(o.morale||0)}`);if(o.teamEnergy)parts.push(`全隊體力 ${signed(o.teamEnergy)}`);
  for(const x of o.players){if(x.injury)parts.push(`${name(x.id)} 休養 ${x.injury} 日`);if(x.energy)parts.push(`${name(x.id)} 體力 ${signed(x.energy)}`);if(x.form)parts.push(`${name(x.id)} ${x.form>0?'火熱':'低潮'} ${x.days} 日`);}
  if(o.cost)parts.push(`支出 US$${o.cost.toLocaleString('en-US')}`);if(o.income)parts.push(`收入 US$${o.income.toLocaleString('en-US')}`);
  if(o.follow)parts.push('之後可能有後續發展');if(o.note)parts.push(o.note);
  o.description=parts.join('；');}
 return e;
}
export function eventChoiceStatus(s,data,e,index){
 const o=e?.options?.[index];if(!o)return {ok:true};const teamId=e.teamId||s.teamId;
 if(o.cost&&s.finance[teamId].cash-o.cost<remainingSalary(s,data,teamId))return {ok:false,reason:'可動用現金不足，需保留剩餘球季薪資。'};
 if(o.players.some(x=>!s.condition[x.id]||!rosterFor(s,data,teamId).some(p=>p.id===x.id)))return {ok:false,reason:'相關球員已離隊，請選擇全隊處理方案。'};
 return {ok:true};
}
function applyClubhouseChoice(s,data,e,index){
 const o=e.options[index],teamId=e.teamId||s.teamId,club=s.teams[teamId];
 club.morale=clamp((club.morale??50)+o.morale,0,100);
 for(const p of rosterFor(s,data,teamId)){const c=s.condition[p.id];c.energy=clamp(c.energy+o.teamEnergy,0,100);}
 for(const x of o.players){const c=s.condition[x.id];c.energy=clamp(c.energy+x.energy,0,100);if(x.form){c.form=x.form;c.formDays=x.days+1;}}
 if(o.cost){const f=s.finance[teamId];f.cash-=o.cost;f.operatingCost+=o.cost;f.ledger.unshift({day:s.day,type:'clubhouse',label:e.choices[index],income:0,salary:0,cost:o.cost,attendance:0,net:-o.cost});f.ledger=f.ledger.slice(0,90);}
 // Story extras: injuries only when the roster stays legal, income, follow-up chains, flags.
 for(const x of o.players){if(!x.injury)continue;const c=s.condition[x.id],remaining=rosterFor(s,data,teamId).filter(p=>p.id!==x.id&&!s.condition[p.id].injury);
  if(assignFielding(remaining.filter(hasBat).map(p=>p.id),data)&&remaining.some(hasPitch))c.injury=Math.max(c.injury||0,x.injury);else c.energy=clamp(c.energy+10,0,100);}
 if(o.income){const f=s.finance[teamId];f.cash+=o.income;f.income+=o.income;f.ledger.unshift({day:s.day,type:'story',label:e.choices[index],income:o.income,salary:0,cost:0,attendance:0,net:o.income});f.ledger=f.ledger.slice(0,90);}
 if(o.follow&&teamId===s.teamId)s.storyQueue=[...(s.storyQueue||[]),{id:o.follow.id,day:s.day+o.follow.in,cast:e.cast||{}}];
 if(o.flag)s.storyFlags={...(s.storyFlags||{}),[o.flag]:s.day};
 // v4.2: a rookie who broke through gets a guaranteed +1 at the next rollover.
 if(e.story==='rookie_breakthrough'&&teamId===s.teamId&&e.cast?.q)s.breakthrough=[...new Set([...(s.breakthrough||[]),e.cast.q])];
}

// ---- Story deck: context-weighted, rarity-tiered events with follow-up chains.
export function playerTraits(s,p){return traitsOf(p,p.birth_date?playerAge(s,p):null);}
function storyContext(s,data,teamId){
 const roster=rosterFor(s,data,teamId).filter(p=>!s.condition[p.id].injury&&!isLegend(p));
 let streak=0;for(const g of s.history){if(g.away!==teamId&&g.home!==teamId)continue;const won=g.winner===teamId;if(!streak)streak=won?1:-1;else if(won===(streak>0))streak+=won?1:-1;else break;}
 const club=s.teams[teamId];
 return {league:data.league||s.league||'MLB',roster,streak,rank:standings(s).findIndex(([id])=>id===teamId)+1,teams:data.teams.length,day:Math.round(s.day*gameShare(s)),games:club.w+club.l,cash:s.finance[teamId]?.cash||0,morale:club.morale??50,flags:s.storyFlags||{},
  random:()=>random(s),pick:list=>list&&list.length?list[Math.floor(random(s)*list.length)]:null,name:id=>data.players.find(p=>p.id===id)?.name||'球員',
  traits:p=>playerTraits(s,p),age:p=>playerAge(s,p),form:p=>s.condition[p.id]?.form||0,energy:p=>s.condition[p.id]?.energy??100};
}
function buildStory(s,data,tpl,cast,teamId=s.teamId){
 const c=storyContext(s,data,teamId);cast=cast||(tpl.cast?tpl.cast(c):{});
 if(!cast||Object.values(cast).some(p=>!p))return null;
 const built=tpl.build(c,cast);if(!built?.options?.length)return null;
 const ids=[...new Set(Object.values(cast).map(p=>p.id))];
 const e={type:'clubhouse',story:tpl.id,rarity:tpl.rarity,teamId,player:ids[0]||null,participants:ids,cast:Object.fromEntries(Object.entries(cast).map(([k,p])=>[k,p.id])),title:built.title,text:built.text,options:built.options};
 describeOptions(e,data);e.choices=e.options.map(o=>o.label);return e;
}
function drawStory(s,data){
 const c=storyContext(s,data,s.teamId);if(!c.roster.length)return null;
 const recent=new Set(s.storyRecent||[]),last=s.storyLast||{},year=s.year||START_YEAR;
 const cooled=t=>{const l=last[t.id];return !l||l.y!==year||s.day-l.d>=(t.cooldown??STORY_COOLDOWN[t.rarity]??20);};
 const pool=STORIES.filter(t=>!t.followOnly&&!recent.has(t.id)&&cooled(t)&&(!t.leagues||t.leagues.includes(c.league))).map(t=>({t,w:(t.weight?t.weight(c):1)*RARITY_WEIGHT[t.rarity]})).filter(x=>x.w>0);
 for(let tries=0;tries<4&&pool.length;tries++){
  const total=pool.reduce((a,x)=>a+x.w,0);let r=random(s)*total,i=0;for(;i<pool.length-1;i++){r-=pool[i].w;if(r<=0)break;}
  const e=buildStory(s,data,pool[i].t,null);if(e){s.storyRecent=[pool[i].t.id,...(s.storyRecent||[])].slice(0,12);s.storyLast={...last,[pool[i].t.id]:{y:year,d:s.day}};return e;}pool.splice(i,1);
 }
 return null;
}
function dueStory(s,data){
 const queue=s.storyQueue||[],i=queue.findIndex(x=>x.day<=s.day);if(i<0)return null;
 const [item]=queue.splice(i,1),tpl=STORY_BY_ID[item.id];if(!tpl)return null;
 const roster=rosterFor(s,data,s.teamId),cast={};
 for(const [k,id] of Object.entries(item.cast||{})){const p=roster.find(p=>p.id===id);if(!p)return null;cast[k]=p;}
 const e=buildStory(s,data,tpl,cast);if(e)e.chain=true;return e;
}
// Deterministic entry point for content checks.
export function makeStory(s,data,id,cast){const tpl=STORY_BY_ID[id];return tpl?buildStory(s,data,tpl,cast||null):null;}

// Franchise continuity. The base snapshot stays immutable; evolving rosters
// are saved with the franchise and rehydrated before loading player IDs.
export const playerAge=(s,p)=>(s.year||2026)-Number(p.birth_date?.slice(0,4)||1998);
export function seasonData(base,s){return s?.playerPool?{...base,players:s.playerPool}:base;}
export const overall=p=>Math.max(hasBat(p)?batValue(p):0,hasPitch(p)?pitchValue(p):0);
// Generated names follow the league's country and never reuse a real player's name.
const ROOKIE_NAMES={
 NPB:[['佐藤','鈴木','高橋','田中','伊藤','渡邊','山本','中村','小林','加藤','吉田','山田','佐佐木','山口','松本','井上','木村','清水'],['翔太','大輝','拓海','健太','蓮','悠真','陽斗','湊','颯太','優斗','大和','隼人','航','健斗','涼介','直樹']],
 KBO:[['金','李','朴','崔','鄭','姜','趙','尹','張','林','韓','吳','申','徐','權','黃'],['民','瑞','道','時','柱','夏','智','俊','建','賢','承','在','東','炫','泰','允'],['俊','宇','浩','赫','碩','元','秀','勳','振','鎬','奎','煥','植','永','珉','皙']],
 CPBL:[['林','陳','吳','張','黃','李','王','劉','楊','周','許','郭','蔡','鄭','謝','江'],['宇','柏','承','子','昱','宥','俊','奕','澤','冠','哲','以','景','恩','睿','曜'],['安','翔','恩','辰','廷','豪','宇','軒','凱','宏','霖','佑','睿','衡','翰','傑']],
 MLB:[['Jake','Tyler','Mason','Ethan','Logan','Ryan','Caleb','Owen','Luis','Carlos','Diego','José','Brandon','Austin','Cole','Hunter','Wyatt','Brody','Declan','Rafael'],['Miller','Johnson','Davis','Garcia','Rodriguez','Martinez','Wilson','Anderson','Thomas','Moore','Hernandez','Lopez','Clark','Lewis','Walker','Young','Hollis','Pruitt','Valdez','Kessler']],
};
export function rookieName(s,league,taken){
 const parts=ROOKIE_NAMES[league]||ROOKIE_NAMES.CPBL,pick=xs=>xs[Math.floor(random(s)*xs.length)];
 let name='';
 for(let i=0;i<12;i++){name=parts.map(pick).join(league==='MLB'?' ':'');if(!taken?.has(name))break;}
 taken?.add(name);
 return name;
}
function rookie(s,template,teamId,year,serial,taken,retired=null){
 const league=template.league,name=rookieName(s,league,taken);
 const age=18+Math.floor(random(s)*5),ratings={};
 // Rookie ratings are drawn on the league's own scale, then put on the world scale.
 for(const key of Object.keys(template.ratings)){const v=clamp(36+Math.floor(random(s)*17),20,80);ratings[key]=league?worldRating(league,key,v):v;}
 const id=`sim:${year}:${teamId}:${serial}`;
 const p={id,name:`${name}*`,team_id:teamId,...(league?{league,origin:{NPB:'JPN',KBO:'KOR',CPBL:'TWN'}[league]||'INTL'}:{}),position:hasBat(template)?primaryPosition(template):template.position,positions:[...positionsOf(template)],role:template.role,ratings,birth_date:`${year-age}-07-01`,bats:template.bats||'R',throws:template.throws||'R',jersey_number:rookieNumber(s,retired?.[teamId]),status:'Active',simulated:true,rookieYear:year,ceilingModel:ROOKIE_CEILING_MODEL};
 p.developmentPotential=rookieCeiling(p,league,random(s),random(s));
 return p;
}
// Retired numbers (v4.1) are never handed to a new player; with none retired this draws exactly as before.
export function rookieNumber(s,avoid){let no=String(10+Math.floor(random(s)*80));for(let i=0;avoid?.length&&avoid.includes(no)&&i<12;i++)no=String(10+Math.floor(random(s)*80));if(avoid?.includes(no))for(let n=10;n<100;n++)if(!avoid.includes(String(n))){no=String(n);break;}return no;}
// v4.2 growth: bloom moves the peak growth years; old players without bloom grow as "normal".
function developmentGrowth(p,age){
 const bloom=p.bloom||'normal';
 const shift=bloom==='early'?(age>=19&&age<=22?1:age>=23?-1:0):bloom==='late'?(age<=21?-1:age>=23&&age<=26?1:0):0;
 return {young:age<=25||(bloom==='late'&&age<=26),shift};
}
/** Extra +1s for players 25 and under: playing time, focus training, a story breakthrough. Never above the potential. */
function growthBonus(old,grow,p,age,deltas,{focus,boost}){
 const cap=p.developmentPotential,grind=traitsOf(p,age).includes('grinder')?.1:0;
 const bump=n=>{for(let i=0;i<n;i++){const ks=Object.keys(p.ratings).filter(k=>p.ratings[k]<cap&&p.ratings[k]<80);if(!ks.length)return;const k=ks[Math.floor(random(grow)*ks.length)];p.ratings[k]++;deltas[k]=(deltas[k]||0)+1;}};
 const b=old.batting?.[p.id],pt=old.pitching?.[p.id];
 if(((b?.pa||0)*gameShare(old)>=200||(pt?.outs||0)*gameShare(old)>=150)&&random(grow)<.7+grind)bump(1);
 if(focus&&random(grow)<.6+grind)bump(1+Math.floor(random(grow)*2));
 if(boost)bump(1);
}
export function advanceSeason(previous,base,opts={}){
 if(previous.phase!=='finished'||!previous.champion)throw new Error('請先完成本季冠軍賽，再進入下一季。');
 // Work on a clone: failures must leave the completed season intact.
 const old=structuredClone(previous),data=seasonData(base,old),year=(old.year||2026)+1;
 const changes=[],retirees=[],newcomers=[];let players=[],serial=0;
 const taken=new Set([...base.players,...data.players].map(p=>p.name.replace(/（.*）$|\*$/,'')));
 const clubName=id=>base.teams.find(t=>t.id===id).zh;
 // v4.2 draft mode: drafted players replace the retiree rookies and the two yearly rookies per club.
 const drafting=Array.isArray(opts.draftees);
 // Growth bonuses draw from their own seeded stream so the season stream stays as before.
 const grow={rng:idHash(`${old.year||2026}|${old.league||''}|${old.teamId||''}`,'grow')||1};
 const focus=new Set(old.focusPlayers||[]),boost=new Set(old.breakthrough||[]),turns=[];
 for(const original of data.players){
  const p=structuredClone(original),teamId=teamOf(old,p),age=year-Number(p.birth_date?.slice(0,4)||1998);p.team_id=teamId;
  // Lock generic IF/OF listings to the spot chosen from this season's ratings, so aging never reshuffles positions.
  if(hasBat(p)&&!DEF_SPOTS.includes(p.position)&&p.position!=='DH'){p.position=primaryPosition(original);p.positions=[...positionsOf(original)];}
  const retireChance=age>=45?1:age>=37?Math.min(.85,.10+(age-37)*.09):0;
  if(retireChance&&random(old)<retireChance){
   retirees.push({id:p.id,name:p.name,teamId,age,no:p.jersey_number||null});if(drafting)continue;
   const next=rookie(old,p,teamId,year,++serial,taken,opts.retiredNumbers);players.push(next);newcomers.push({id:next.id,name:next.name,teamId,age:year-Number(next.birth_date.slice(0,4)),position:positionsOf(next).join('/')});continue;
  }
  const before=overall(p),deltas={};p.developmentPotential??=clamp(Math.round(before)+4+Math.floor(random(old)*9),45,80);
  const growth=developmentGrowth(p,age);
  for(const [key,value] of Object.entries(p.ratings)){
   let delta;if(age<=25)delta=Math.floor(random(old)*4);else if(age<=30)delta=Math.floor(random(old)*3)-1;else if(age<=34)delta=-Math.floor(random(old)*3);else delta=-1-Math.floor(random(old)*4);
   if(growth.young){delta=Math.max(age<=25?0:-1,delta+growth.shift);if(value>=p.developmentPotential)delta=Math.min(0,delta);else delta=Math.min(delta,p.developmentPotential-value);}
   if(key==='speed'&&age>=31)delta=Math.min(delta,-1);
   const next=clamp(value+delta,20,80);p.ratings[key]=next;deltas[key]=next-value;
  }
  if(age<=25)growthBonus(old,grow,p,age,deltas,{focus:focus.has(p.id),boost:boost.has(p.id)});
  if(age>=21&&age<=23){const u=random(grow);if(u<.13){const d=3+Math.floor(random(grow)*4),up=u<.08;p.developmentPotential=clamp(p.developmentPotential+(up?d:-d),40,80);if(teamId===old.teamId)turns.push({name:p.name,up});}}
  players.push(p);changes.push({id:p.id,name:p.name,teamId,age,before:Math.round(before),after:Math.round(overall(p)),deltas});
 }
 if(drafting){
  for(const x of opts.draftees){const p=structuredClone(x);players.push(p);newcomers.push({id:p.id,name:p.name,teamId:p.team_id,age:year-Number(p.birth_date.slice(0,4)),position:positionsOf(p).join('/'),drafted:true});}
  // Retirements can open holes: the offseason fills them and trims oversized AI clubs.
  if(opts.settle)players=opts.settle(players,year)||players;
 }
 // Keep every club supplied with young talent without unbounded roster growth.
 else for(const t of base.teams){
  const pool=players.filter(p=>p.team_id===t.id),source=data.players.filter(p=>teamOf(old,p)===t.id);
  for(let i=0;i<2&&pool.length<42;i++){
   const candidates=source.filter(i===0?hasBat:hasPitch),template=candidates[Math.floor(random(old)*candidates.length)];
   if(!template)throw new Error(`${t.zh} 缺少新人守位範本。`);
   const next=rookie(old,template,t.id,year,++serial,taken,opts.retiredNumbers);pool.push(next);players.push(next);newcomers.push({id:next.id,name:next.name,teamId:t.id,age:year-Number(next.birth_date.slice(0,4)),position:positionsOf(next).join('/')});
  }
 }
 const nextData={...base,players},next=makeSeason(nextData,old.teamId,old.rng,opts.games??Math.max(SEASON_GAMES,seasonGames(old)));
 next.year=year;next.playerPool=players;next.createdAt=previous.createdAt;if(old.assistant)next.assistant={...old.assistant,hiredDay:0};for(const k of ['gm','board','fans','manager','userUntouchables','focusPlayers'])if(old[k])next[k]=old[k];
 const ranked=standings(old),rank=ranked.findIndex(([id])=>id===old.teamId)+1;
 const leaders=Object.entries(old.batting).filter(([id])=>data.players.some(p=>p.id===id)).sort((a,b)=>b[1].hr-a[1].hr).slice(0,5).map(([id,stats])=>({id,name:data.players.find(p=>p.id===id).name,hr:stats.hr,avg:stats.ab?Number((stats.h/stats.ab).toFixed(3)):0}));
 if(old.teamId)next.career=[...(old.career||[]),{year:old.year||2026,champion:old.champion,teamId:old.teamId,rank,record:{w:old.teams[old.teamId].w,l:old.teams[old.teamId].l},games:seasonGames(old),standings:ranked.map(([id,t])=>({id,w:t.w,l:t.l,rs:t.rs,ra:t.ra})),leaders,endingCash:old.finance[old.teamId].cash}];
 for(const t of base.teams){
  const f=next.finance[t.id],previousCash=old.finance[t.id].cash,wages=payroll(next,nextData,t.id),grant=Math.max(0,Math.ceil(wages+20000000*moneyScale(next)-previousCash));
  f.openingCash=previousCash;f.cash=previousCash+grant;f.income=grant;f.ticketPrice=old.finance[t.id].ticketPrice;f.ledger=[{day:0,type:'funding',label:`${year} 球季董事會補助`,income:grant,salary:0,cost:0,attendance:0,net:grant}];
 }
 next.offseason={from:old.year||2026,to:year,changes,retirees,newcomers};
 for(const t of turns)addNews(next,{category:'team',teamIds:[old.teamId],title:t.up?`${t.name} 開竅了`:`${t.name} 陷入撞牆期`,text:t.up?`教練團認為 ${t.name} 這個冬天突然找到感覺，未來發展上限提高（遊戲模擬）。`:`${t.name} 練習成果停滯，教練團下修了他的未來發展上限（遊戲模擬）。`});
 addNews(next,{category:'milestone',teamIds:[next.teamId],title:`${year} 新球季開幕`,text:`${clubName(old.champion)} 以衛冕冠軍身分迎接新球季。全聯盟 ${retirees.length} 人模擬退役、${newcomers.length} 位虛構新人加入。球員年齡與能力已更新；前季交易後的所屬延續。`});
 for(const t of base.teams){const retired=retirees.filter(p=>p.teamId===t.id),fresh=newcomers.filter(p=>p.teamId===t.id);if(retired.length||fresh.length)addNews(next,{category:'milestone',teamIds:[t.id],title:`${clubName(t.id)} 休賽季名單異動`,text:`${retired.length?'模擬退役：'+retired.map(p=>p.name+'（'+p.age+'歲）').join('、')+'。':''}新人報到：${fresh.map(p=>p.name+' · '+p.position).join('、')}。`});}
 return next;
}
