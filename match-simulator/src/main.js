import './style.css';
import { db } from './db.js';

const $ = (selector) => document.querySelector(selector);
const DEFAULT_TACTIC = {formation:'4-2-3-1', style:'balanced', press:'medium', build:'short', width:'balanced', line:'standard'};
const state = {
  minute:0, home:'HOME FC', away:'AWAY FC', hs:0, as:0, status:'setup',
  events:[], injury:null, matchId:null, half:1, lastMatchPlayed:[],
  teams:{HOME:{players:[],bench:[]},AWAY:{players:[],bench:[]}},
  tactics:{HOME:{...DEFAULT_TACTIC},AWAY:{...DEFAULT_TACTIC}},
  stats:{shots:[0,0],sot:[0,0],corners:[0,0],offsides:[0,0],yellow:[0,0],red:[0,0],possession:[50,50]},
  playerStats:{}, unavailable:{HOME:[],AWAY:[]}, startedAt:null
};
const clamp=(n,min,max)=>Math.max(min,Math.min(max,n));
const pick=(arr)=>arr[Math.floor(Math.random()*arr.length)];
const rand=(min,max)=>Math.random()*(max-min)+min;
const esc=(value)=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const posGroup=(p)=>({GK:'GK',CB:'DEF',LB:'DEF',RB:'DEF',LWB:'DEF',RWB:'DEF',DM:'MID',CDM:'MID',CM:'MID',AM:'MID',CAM:'MID',LM:'MID',RM:'MID',LW:'ATT',RW:'ATT',ST:'ATT',CF:'ATT'}[(p||'').toUpperCase()]||'MID');

function parsePlayers(text, team, started) {
  return text.split('\n').map(line=>line.trim()).filter(Boolean).map((line,index)=>{
    const parts=line.split('|').map(x=>x.trim());
    const name=parts[0]||'Unknown Player';
    const pos=(parts[1]||(['GK','CB','CB','LB','RB','DM','CM','AM','LW','RW','ST'][index]||'CM')).toUpperCase();
    const ovr=clamp(Number(parts[2])||72,40,99);
    const age=clamp(Number(parts[3])||26,16,45);
    const condition=clamp(Number(parts[4])||90,30,100);
    const player={name,position:pos,ovr,age,condition,team,started,injuryProne:Number(parts[5])||0};
    return player;
  });
}
function playerKey(team,name){return team+':'+name;}
function ensureStats(player){
  const key=playerKey(player.team,player.name);
  if(!state.playerStats[key])state.playerStats[key]={player:player.name,team:player.team,position:player.position,started:player.started,minutes_played:0,goals:0,assists:0,shots:0,shots_on_target:0,saves:0,tackles:0,interceptions:0,yellow_cards:0,red_cards:0,rating:6.0,injury_note:null};
  return state.playerStats[key];
}
function active(team){return state.teams[team].players.filter(p=>!state.unavailable[team].includes(p.name));}
function teamName(team){return team==='HOME'?state.home:state.away;}
function average(players,group){const list=players.filter(p=>!group||posGroup(p.position)===group);return list.length?list.reduce((s,p)=>s+p.ovr*(.86+p.condition*.0015),0)/list.length:70;}
function tacticEdge(team){
  const t=state.tactics[team];let edge=0;
  if(t.style==='possession')edge+=1.8;if(t.style==='counter')edge+=1.3;if(t.style==='direct')edge+=.5;
  if(t.press==='high')edge+=.8;if(t.press==='low')edge-=.4;
  if(t.build==='short')edge+=.7;if(t.build==='direct')edge+=.2;
  return edge;
}
function playerRisk(p){
  let risk=p.age<=21?10:p.age<=29?25:p.age<=35?35:40;
  if(!p.started)risk-=10;
  if(state.lastMatchPlayed.includes(p.name))risk+=3;
  return clamp(risk+p.injuryProne,1,65);
}
function pushEvent(kind,text,team=null,player=null,secondary=null,data={}){
  const item={kind,text,team,player,secondary,minute:state.minute,data};
  state.events.unshift(item);
  void persistEvent(item);
  return item;
}
async function persistMatch(){
  if(!db)return;
  const payload={
    home_team:state.home,away_team:state.away,
    competition:$('#competition')?.value||'Super League',
    round_label:$('#round')?.value||'1R',venue:$('#venue')?.value||'NFTA ARENA',
    status:state.status,minute:state.minute,home_score:state.hs,away_score:state.as,
    home_lineup:{players:state.teams.HOME.players,bench:state.teams.HOME.bench},
    away_lineup:{players:state.teams.AWAY.players,bench:state.teams.AWAY.bench},
    home_tactics:state.tactics.HOME,away_tactics:state.tactics.AWAY,
    mom:state.mom||null,match_stats:state.stats
  };
  let result;
  if(state.matchId)result=await db.from('live_matches').update(payload).eq('id',state.matchId);
  else {const {data,error}=await db.from('live_matches').insert(payload).select('id').single();result={error};if(!error)state.matchId=data.id;}
  if(result?.error)console.error('Match save failed',result.error);
}
async function persistEvent(item){
  if(!db||!state.matchId)return;
  const {error}=await db.from('live_match_events').insert({
    match_id:state.matchId,minute:item.minute,team:item.team?teamName(item.team):null,
    event_type:item.kind,player:item.player,secondary_player:item.secondary,
    description:item.text,data:item.data
  });
  if(error)console.error('Event save failed',error);
}
async function persistPlayerStats(){
  if(!db||!state.matchId)return;
  const rows=Object.values(state.playerStats).map(s=>({
    match_id:state.matchId,team:teamName(s.team),player_name:s.player,position:s.position,
    started:s.started,minutes_played:s.minutes_played,goals:s.goals,assists:s.assists,
    shots:s.shots,shots_on_target:s.shots_on_target,saves:s.saves,tackles:s.tackles,
    interceptions:s.interceptions,yellow_cards:s.yellow_cards,red_cards:s.red_cards,
    rating:Number(s.rating.toFixed(1)),injury_note:s.injury_note
  }));
  if(rows.length){const {error}=await db.from('live_match_player_stats').upsert(rows,{onConflict:'match_id,team,player_name'});if(error)console.error('Player stats save failed',error);}
}
function addChatMessage(role,text){
  const host=$('#chatMessages');if(!host)return;
  const item=document.createElement('div');item.className='chatBubble '+role;
  const label=document.createElement('b');label.textContent=role==='user'?'나':'NFTA 어시스턴트';
  const body=document.createElement('p');body.textContent=text;
  item.append(label,body);host.append(item);host.scrollTop=host.scrollHeight;
}
function chatReply(text){addChatMessage('assistant',text);syncContext();}
function handleChatMessage(raw){
  addChatMessage('user',raw);
  const t=raw.trim(),firstLine=t.split(/[.\n]/)[0];
  const explicitHome=t.match(/홈(?:팀)?\s*[:：]\s*([^\n,]+)/i),explicitAway=t.match(/(?:원정|어웨이)(?:팀)?\s*[:：]\s*([^\n,]+)/i);
  const match=firstLine.match(/([^,]+?)\s*(?:vs\.?|\s대\s|과|와)\s*([^,]+?)(?:\s*(?:경기|매치|만들어|시뮬레이션|진행).*)?$/i);
  let changed=[];
  if(explicitHome||explicitAway||match){
    const h=(explicitHome?.[1]||match?.[1]||'').trim().replace(/(경기|매치|만들어줘|만들어)$/,'').trim();
    const a=(explicitAway?.[1]||match?.[2]||'').trim().replace(/(경기|매치|만들어줘|만들어)$/,'').trim();
    if(h&&a&&h.length<45&&a.length<45){state.home=h;state.away=a;$('#home').value=h;$('#away').value=a;changed.push(h+' vs '+a+' 경기 대진');}
  }
  const homeForm=t.match(/(?:홈|home)[^\n]{0,24}?(4-2-3-1|4-3-3|4-4-2|3-4-2-1|3-5-2|5-3-2)/i)||t.match(new RegExp(state.home.replace(/[.*+?^${}()|[\]\\]/g,'\\const homeForm=t.match(/(?:홈|home|'+state.home+')\s*(?:팀)?[^\n]{0,24}?(4-2-3-1|4-3-3|4-4-2|3-4-2-1|3-5-2|5-3-2)/i);')+'[^\\n]{0,24}?(4-2-3-1|4-3-3|4-4-2|3-4-2-1|3-5-2|5-3-2)','i'));
  const awayForm=t.match(/(?:원정|어웨이|away)[^\n]{0,24}?(4-2-3-1|4-3-3|4-4-2|3-4-2-1|3-5-2|5-3-2)/i)||t.match(new RegExp(state.away.replace(/[.*+?^${}()|[\]\\]/g,'\\const awayForm=t.match(/(?:원정|어웨이|away|'+state.away+')\s*(?:팀)?[^\n]{0,24}?(4-2-3-1|4-3-3|4-4-2|3-4-2-1|3-5-2|5-3-2)/i);')+'[^\\n]{0,24}?(4-2-3-1|4-3-3|4-4-2|3-4-2-1|3-5-2|5-3-2)','i'));
  if(homeForm){state.tactics.HOME.formation=homeForm[1];$('#homeFormation').value=homeForm[1];changed.push('홈 포메이션 '+homeForm[1]);}
  if(awayForm){state.tactics.AWAY.formation=awayForm[1];$('#awayFormation').value=awayForm[1];changed.push('원정 포메이션 '+awayForm[1]);}
  if(/점유율|포제션|빌드업 축구/i.test(t)){const side=/원정|어웨이/.test(t)&&!/홈/.test(t)?'AWAY':'HOME';state.tactics[side].style='possession';$('#'+side.toLowerCase()+'Style').value='possession';changed.push((side==='HOME'?'홈':'원정')+' 점유율 전술');}
  if(/역습|카운터/i.test(t)){const side=/홈/.test(t)&&!/원정|어웨이/.test(t)?'HOME':'AWAY';state.tactics[side].style='counter';$('#'+side.toLowerCase()+'Style').value='counter';changed.push((side==='HOME'?'홈':'원정')+' 역습 전술');}
  if(/압박.*(?:낮|줄|내려)|낮은 압박|로우 블록/i.test(t)){const side=/양 팀|둘 다|모두/.test(t)?'BOTH':/홈/.test(t)&&!/원정/.test(t)?'HOME':'AWAY';for(const x of side==='BOTH'?['HOME','AWAY']:[side]){state.tactics[x].press='low';$('#'+x.toLowerCase()+'Press').value='low';}changed.push(side==='BOTH'?'양 팀 압박 강도 낮춤':(side==='HOME'?'홈':'원정')+' 압박 강도 낮춤');}
  if(/압박.*(?:높|강)|강한 압박|하이 프레스/i.test(t)){const side=/양 팀|둘 다|모두/.test(t)?'BOTH':/원정|어웨이/.test(t)&&!/홈/.test(t)?'AWAY':'HOME';for(const x of side==='BOTH'?['HOME','AWAY']:[side]){state.tactics[x].press='high';$('#'+x.toLowerCase()+'Press').value='high';}changed.push(side==='BOTH'?'양 팀 높은 압박 적용':(side==='HOME'?'홈':'원정')+' 높은 압박 적용');}
  if(/새 경기|경기 만들어|경기 생성|매치 생성/i.test(t)){
    if(state.status==='live'||state.status==='paused_injury'){chatReply('현재 진행 중인 경기가 있어요. 기존 경기를 유지하려면 먼저 종료한 뒤 새 경기를 만들어주세요.');return;}
    $('#create').click();changed.push('새 경기 생성');
  }
  if(/선발|선수 명단|스쿼드/.test(t)&&/\|/.test(t)){
    const homeBlock=t.match(/홈(?:팀)?\s*(?:선발|명단)?\s*[:：]\s*([\s\S]*?)(?=원정|어웨이|$)/i);
    const awayBlock=t.match(/(?:원정|어웨이)(?:팀)?\s*(?:선발|명단)?\s*[:：]\s*([\s\S]*)$/i);
    if(homeBlock)$('#homePlayers').value=homeBlock[1].trim();
    if(awayBlock)$('#awayPlayers').value=awayBlock[1].trim();
    if(homeBlock||awayBlock){try{saveLineups();changed.push('선수 명단 등록 시도');}catch(e){}}
  }
  if(/전술 적용|설정 적용/.test(t)){applyTactics();changed.push('전술 설정 저장');}
  if(/다음 장면|다음 주요 장면|계속 진행|진행해/.test(t)&&state.status==='live'){nextMajorMoment();changed.push('다음 주요 장면 진행');}
  if(/하프타임|전반 종료/.test(t)&&state.status==='live'){$('#half').click();changed.push('하프타임 진입');}
  if(/후반 시작|후반전 시작/.test(t)&&state.status==='halftime'){$('#second').click();changed.push('후반전 시작');}
  if(/경기 종료|풀타임|종료해/.test(t)&&['live','halftime','paused_injury'].includes(state.status)){finishMatch();changed.push('경기 종료 처리');}
  const sub=t.match(/(?:교체|바꿔|투입)\s*[:：]?\s*([^,→>]+)\s*(?:->|→|에서|대신|OUT.*IN)\s*([^,]+)?/i);
  if(sub&&state.status==='live'){
    const outName=sub[1].trim(),inName=(sub[2]||'').trim();
    const side=['HOME','AWAY'].find(x=>state.teams[x].players.some(p=>p.name.includes(outName)));
    const incoming=side&&state.teams[side].bench.find(p=>p.name.includes(inName));
    const outgoing=side&&state.teams[side].players.find(p=>p.name.includes(outName));
    if(incoming&&outgoing){state.teams[side].players=state.teams[side].players.filter(p=>p!==outgoing);state.teams[side].bench=state.teams[side].bench.filter(p=>p!==incoming);incoming.started=false;state.teams[side].players.push(incoming);pushEvent('sub',outgoing.name+' OUT · '+incoming.name+' IN. 감독의 전술적 교체입니다.',side,outgoing.name,incoming.name);void persistMatch();changed.push(outgoing.name+' → '+incoming.name+' 교체');}
  }
  if(/상황 요약|경기 상황|현재 스코어|현재 경기/.test(t)){
    const status=({setup:'경기 준비 단계',live:'경기 진행 중',halftime:'하프타임',paused_injury:'부상으로 중단',finished:'경기 종료'})[state.status];
    chatReply(state.home+' '+state.hs+' - '+state.as+' '+state.away+' · '+state.minute+'분\n'+status+'\n슈팅 '+state.stats.shots.join(' - ')+' · 유효 슈팅 '+state.stats.sot.join(' - ')+'\n등록 선수 '+state.teams.HOME.players.length+'명 / '+state.teams.AWAY.players.length+'명');
    return;
  }
  sync();
  if(changed.length){chatReply('요청을 확인했어요. '+changed.join(', ')+' 반영했습니다.'+(state.status==='setup'?' 선수 명단은 아래 ‘경기 상세 설정’에서 등록하고, 양 팀 11명을 채운 뒤 킥오프할 수 있어요.':' 다음 장면을 진행하거나 추가 지시를 입력해주세요.'));}
  else chatReply('말씀하신 내용을 확인했어요. 현재 기본 채팅 명령으로 처리할 수 있는 건 경기 생성, 팀·포메이션 설정, 전술 변경, 선수 교체, 경기 진행 및 종료예요. 선수 명단은 “경기 상세 설정”에서 붙여넣을 수 있어요.');
}
function syncContext(){
  const set=(id,v)=>{const el=$(id);if(el)el.textContent=v;};
  set('#contextHome',state.home);set('#contextAway',state.away);set('#contextHs',state.hs);set('#contextAs',state.as);
  set('#contextClock',state.minute+'′ · '+({setup:'경기 준비',live:'LIVE',halftime:'하프타임',paused_injury:'부상 중단',finished:'경기 종료'})[state.status]);
  set('#contextStatus',state.status.toUpperCase());set('#contextPlayers',state.teams.HOME.players.length+' / '+state.teams.AWAY.players.length);
  set('#contextCompetition',$('#competition')?.value||'Super League');set('#contextRound',$('#round')?.value||'1R');
}
function render(){
  $('#root').innerHTML=`
  <header><div class="brand">NFTA <b>LIVE MATCH</b></div><span class="liveTag" id="liveTag">MATCH CENTER</span></header>
  <main>
    <section class="chatWorkspace">
      <div class="chatTop"><div><span class="eyebrow">NFTA MATCH ASSISTANT</span><h1>어떤 경기를 만들어볼까요?</h1><p>평소처럼 말하면 경기 설정부터 전술 지시까지 이해해서 반영합니다.</p></div><span class="assistantMark">AI</span></div>
      <div class="chatGrid">
        <div class="chatColumn">
          <div id="chatMessages" class="chatMessages">
            <div class="chatBubble assistant"><b>NFTA 어시스턴트</b><p>안녕하세요! 두 팀의 경기 정보를 편하게 적어주세요. 예를 들어 “셀틱과 레인저스 경기 만들어줘. 셀틱은 4-3-3 점유율 축구, 레인저스는 4-2-3-1 역습이야.”처럼 입력하면 돼요.</p><small>팀 이름 · 포메이션 · 경기 스타일 · 선수 명단 · 경기 중 작전 지시</small></div>
          </div>
          <div class="promptChips"><button type="button" data-prompt="셀틱과 레인저스 경기 만들어줘. 셀틱은 4-3-3 점유율 축구, 레인저스는 4-2-3-1 역습으로 해줘.">경기 만들기</button><button type="button" data-prompt="현재 경기 상황을 요약해줘.">경기 상황 요약</button><button type="button" data-prompt="양 팀 압박 강도를 낮춰줘.">전술 변경</button></div>
          <form id="chatForm" class="chatComposer"><textarea id="chatInput" rows="2" placeholder="메시지를 입력하세요. 예: 홈팀 압박을 낮추고 후반에는 빠른 역습으로 전환해줘."></textarea><button class="sendChat" type="submit" aria-label="메시지 보내기">↑</button></form>
          <div class="chatFoot">경기 중에도 자연어로 전술 변경, 교체, 다음 장면 진행을 요청할 수 있어요.</div>
        </div>
        <aside class="matchContext"><div class="contextHead"><span>LIVE MATCH</span><i id="contextStatus">SETUP</i></div><div class="contextScore"><b id="contextHome">HOME FC</b><strong><span id="contextHs">0</span><em>:</em><span id="contextAs">0</span></strong><b id="contextAway">AWAY FC</b></div><div class="contextMinute" id="contextClock">0′ · 경기 준비</div><div class="contextLine"></div><div class="contextFacts"><div><span>대회</span><b id="contextCompetition">Super League</b></div><div><span>라운드</span><b id="contextRound">1R</b></div><div><span>등록 선수</span><b id="contextPlayers">0 / 22</b></div></div><div class="contextHint">선수 명단이 아직 없다면 팀·전술부터 설정하고, 명단은 아래 경기 설정에서 추가할 수 있어요.</div><button type="button" id="showMatchSetup" class="contextButton">경기 상세 설정 열기</button></aside>
      </div>
    </section>
    <details class="advancedSettings"><summary>경기 상세 설정 · 선수단 · 전술 · 기록</summary>

      <div class="sectionTitle">경기 설정 <small>NEW MATCH</small></div>
      <div class="fields">
        <label>홈 팀<input id="home" value="${esc(state.home)}"></label>
        <label>원정 팀<input id="away" value="${esc(state.away)}"></label>
        <label>대회<input id="competition" value="Super League"></label>
        <label>라운드<input id="round" value="1R"></label>
        <label class="wide">경기장<input id="venue" value="NFTA ARENA"></label>
      </div>
      <div class="actions"><button id="create" class="primary">새 경기 만들기</button><button id="saveSetup">설정 저장</button></div>
    </section>
    <section class="panel"><div class="sectionTitle">저장된 경기 불러오기 <small>SUPABASE MATCH ARCHIVE</small></div><div class="fields"><label class="wide">최근 경기<select id="savedMatches"><option value="">저장된 경기를 불러오는 중...</option></select></label></div><div class="actions"><button id="refreshMatches">목록 새로고침</button><button id="loadMatch" class="primary">선택한 경기 불러오기</button></div></section>
    <section class="score panel">
      <div class="team"><div class="crest">H</div><strong id="homeName"></strong><small>HOME</small></div>
      <div class="scoreboard"><div class="scoreline"><span id="hs">0</span><i>:</i><span id="as">0</span></div><div class="clock" id="clock">0'</div><div class="status" id="statusText">경기 준비</div></div>
      <div class="team"><div class="crest away">A</div><strong id="awayName"></strong><small>AWAY</small></div>
    </section>
    <section class="panel"><div class="sectionTitle">경기 컨트롤 <small>MAJOR MOMENTS</small></div>
      <div class="actions controls"><button id="kickoff" class="primary">킥오프</button><button id="next">다음 주요 장면</button><button id="half">하프타임</button><button id="second">후반 시작</button><button id="finish" class="danger">경기 종료</button></div>
      <p class="hint">매 분 단위 중계가 아닌 주요 장면 중심으로 진행됩니다. 부상 발생 시 자동 중단되며 교체 후 재개합니다.</p>
    </section>
    <section class="panel"><div class="sectionTitle">전술 설정 <small>TACTICAL MATCHUP</small></div>
      <div class="tacticsGrid">
        ${['HOME','AWAY'].map(team=>`<div class="tacticSide"><h3>${team==='HOME'?'홈 전술':'원정 전술'} · <span id="${team.toLowerCase()}TacticName">${teamName(team)}</span></h3>
          <label>포메이션<select id="${team.toLowerCase()}Formation"><option>4-2-3-1</option><option>4-3-3</option><option>4-4-2</option><option>3-4-2-1</option><option>3-5-2</option><option>5-3-2</option></select></label>
          <label>경기 스타일<select id="${team.toLowerCase()}Style"><option value="balanced">균형</option><option value="possession">점유율 축구</option><option value="counter">역습</option><option value="direct">직선적인 공격</option></select></label>
          <label>압박 강도<select id="${team.toLowerCase()}Press"><option value="medium">중간</option><option value="high">높은 압박</option><option value="low">낮은 블록</option></select></label>
          <label>빌드업<select id="${team.toLowerCase()}Build"><option value="short">짧은 패스</option><option value="direct">빠른 전진 패스</option></select></label>
          <label>공격 폭<select id="${team.toLowerCase()}Width"><option value="balanced">균형</option><option value="wide">넓게</option><option value="narrow">중앙 집중</option></select></label>
        </div>`).join('')}
      </div><div class="actions"><button id="saveTactics">전술 적용</button></div>
    </section>
    <section class="panel"><div class="sectionTitle">선수단 등록 <small>이름 | 포지션 | OVR | 나이 | 컨디션 | 부상 위험 가산</small></div>
      <p class="hint">예: Manuel Neuer | GK | 88 | 39 | 92 · OVR은 선수 능력치이며 이름값만으로 추가 보정하지 않습니다.</p>
      <div class="lineups">
        <div><h3 id="homeLineTitle">홈 팀</h3><textarea id="homePlayers" placeholder="선발 선수 11명 입력&#10;선수명 | 포지션 | OVR | 나이 | 컨디션"></textarea><textarea id="homeBench" placeholder="후보 선수 입력"></textarea></div>
        <div><h3 id="awayLineTitle">원정 팀</h3><textarea id="awayPlayers" placeholder="선발 선수 11명 입력&#10;선수명 | 포지션 | OVR | 나이 | 컨디션"></textarea><textarea id="awayBench" placeholder="후보 선수 입력"></textarea></div>
      </div><div class="actions"><button id="saveLineups" class="primary">선수단 저장</button></div>
    </section>
    <section class="grid2">
      <div class="panel"><div class="sectionTitle">실시간 중계 <small>LIVE COMMENTARY</small></div><div id="feed" class="feed"></div></div>
      <div class="panel"><div class="sectionTitle">경기 주요 기록 <small>MATCH DATA</small></div><div class="stats" id="stats"></div></div>
    </section>
    <section class="panel"><div class="sectionTitle">선수별 기록 <small>PLAYER PERFORMANCE</small></div><div class="tableScroll"><table class="playerTable"><thead><tr><th>선수</th><th>팀</th><th>평점</th><th>득점</th><th>도움</th><th>슈팅</th><th>선방</th><th>분</th></tr></thead><tbody id="playerRows"><tr><td colspan="8">선수단을 등록하면 기록이 표시됩니다.</td></tr></tbody></table></div></section>
    <section class="panel"><div class="sectionTitle">경기 이벤트 직접 추가 <small>GOAL · CARD · VAR · INJURY</small></div>
      <div class="fields"><label>팀<select id="eventTeam"><option value="HOME">홈</option><option value="AWAY">원정</option></select></label><label>이벤트<select id="eventType"><option value="goal">득점</option><option value="yellow">경고</option><option value="red">퇴장</option><option value="var">VAR 판독</option><option value="offside">오프사이드</option><option value="appeal">심판 항의</option><option value="injury">부상</option><option value="chance">득점 기회</option></select></label><label class="wide">상황 설명<input id="eventText" placeholder="선수 이름과 상황 입력"></label></div>
      <div class="actions"><button id="addEvent">이벤트 기록</button></div>
    </section>
    <section id="injuryPanel" class="panel injury hidden"><h3>⚠ 부상으로 경기 중단</h3><p id="injuryText"></p><div class="fields"><label>교체 투입 선수<select id="replacement"></select></label></div><button id="replace" class="primary">교체 완료 후 경기 재개</button></section>
    <section id="fullTimePanel" class="panel hidden"><div class="sectionTitle">경기 종료 보고서 <small>FULL TIME REPORT</small></div><h2 id="finalScore"></h2><p id="momText"></p></section>
    </details>
  </main><footer>NFTA OFFICIAL · MATCH ENGINE</footer>`;
  bind();sync();void loadSavedMatches();
}
function applyTactics(){
  for(const team of ['HOME','AWAY']){
    const p=team.toLowerCase();
    state.tactics[team]={formation:$('#'+p+'Formation').value,style:$('#'+p+'Style').value,press:$('#'+p+'Press').value,build:$('#'+p+'Build').value,width:$('#'+p+'Width').value,line:'standard'};
  }
  pushEvent('system','양 팀 전술 설정이 적용됐습니다.');
  void persistMatch();sync();
}
function saveLineups(){
  for(const team of ['HOME','AWAY']){
    const p=team.toLowerCase();
    const players=parsePlayers($('#'+p+'Players').value,team,true);
    const bench=parsePlayers($('#'+p+'Bench').value,team,false);
    if(players.length<11){alert((team==='HOME'?'홈':'원정')+' 선발 명단은 최소 11명이 필요합니다.');return;}
    state.teams[team]={players,bench};
    [...players,...bench].forEach(ensureStats);
  }
  pushEvent('system','양 팀 선발 11명과 후보 선수가 등록됐습니다.');
  void persistMatch();void persistPlayerStats();sync();
}

async function loadSavedMatches(){
  const select=$('#savedMatches');if(!select)return;
  if(!db){select.innerHTML='<option value="">Supabase 연결이 설정되지 않았습니다.</option>';return;}
  const {data,error}=await db.from('live_matches').select('id,home_team,away_team,competition,round_label,status,minute,home_score,away_score,created_at').order('created_at',{ascending:false}).limit(30);
  if(error){select.innerHTML='<option value="">경기 목록을 불러오지 못했습니다.</option>';console.error(error);return;}
  select.innerHTML=data.length?'<option value="">경기를 선택하세요</option>'+data.map(m=>'<option value="'+m.id+'">'+esc(m.home_team)+' '+m.home_score+'-'+m.away_score+' '+esc(m.away_team)+' · '+esc(m.round_label||'')+' · '+new Date(m.created_at).toLocaleString('ko-KR')+'</option>').join(''):'<option value="">저장된 경기가 없습니다.</option>';
}
async function loadSelectedMatch(){
  const id=$('#savedMatches')?.value;if(!id){alert('불러올 경기를 선택하세요.');return;}
  const {data:m,error}=await db.from('live_matches').select('*').eq('id',id).single();
  if(error||!m){alert('경기 데이터를 불러오지 못했습니다.');return;}
  state.matchId=m.id;state.home=m.home_team;state.away=m.away_team;state.minute=m.minute;state.hs=m.home_score;state.as=m.away_score;state.status=m.status;state.stats=m.match_stats||state.stats;state.tactics={HOME:m.home_tactics||{...DEFAULT_TACTIC},AWAY:m.away_tactics||{...DEFAULT_TACTIC}};
  state.teams.HOME={players:m.home_lineup?.players||[],bench:m.home_lineup?.bench||[]};state.teams.AWAY={players:m.away_lineup?.players||[],bench:m.away_lineup?.bench||[]};
  const {data:events}=await db.from('live_match_events').select('*').eq('match_id',id).order('created_at',{ascending:false}).limit(150);
  state.events=(events||[]).map(e=>({kind:e.event_type,minute:e.minute,text:e.description,team:e.team===state.home?'HOME':e.team===state.away?'AWAY':null,player:e.player,secondary:e.secondary_player,data:e.data||{}}));
  const {data:players}=await db.from('live_match_player_stats').select('*').eq('match_id',id);
  state.playerStats={};(players||[]).forEach(s=>{const team=s.team===state.home?'HOME':'AWAY';state.playerStats[playerKey(team,s.player_name)]={player:s.player_name,team,position:s.position,started:s.started,minutes_played:s.minutes_played,goals:s.goals,assists:s.assists,shots:s.shots,shots_on_target:s.shots_on_target,saves:s.saves,tackles:s.tackles,interceptions:s.interceptions,yellow_cards:s.yellow_cards,red_cards:s.red_cards,rating:Number(s.rating)||6,injury_note:s.injury_note};});
  $('#home').value=state.home;$('#away').value=state.away;$('#competition').value=m.competition;$('#round').value=m.round_label||'1R';$('#venue').value=m.venue||'NFTA ARENA';
  for(const t of ['HOME','AWAY']){const p=t.toLowerCase();$('#'+p+'Players').value=state.teams[t].players.map(x=>[x.name,x.position,x.ovr,x.age,x.condition,x.injuryProne||0].join(' | ')).join('\n');$('#'+p+'Bench').value=state.teams[t].bench.map(x=>[x.name,x.position,x.ovr,x.age,x.condition,x.injuryProne||0].join(' | ')).join('\n');}
  state.injury=null;state.unavailable={HOME:[],AWAY:[]};if(m.match_stats?.injury){const it=m.match_stats.injury.team,ip=state.teams[it].players.find(p=>p.name===m.match_stats.injury.player);if(ip){state.injury={team:it,player:ip};state.unavailable[it].push(ip.name);const rs=$('#replacement');rs.innerHTML='<option value="">교체 선수 선택</option>'+state.teams[it].bench.map(b=>'<option value="'+esc(b.name)+'">'+esc(b.name)+' · '+esc(b.position)+'</option>').join('');}}state.mom=m.mom||null;for(const t of ['HOME','AWAY']){const p=t.toLowerCase(),v=state.tactics[t];$('#'+p+'Formation').value=v.formation||'4-2-3-1';$('#'+p+'Style').value=v.style||'balanced';$('#'+p+'Press').value=v.press||'medium';$('#'+p+'Build').value=v.build||'short';$('#'+p+'Width').value=v.width||'balanced';}sync();alert('저장된 경기를 불러왔습니다.');
}

function bind(){
  $('#chatForm').onsubmit=e=>{e.preventDefault();const value=$('#chatInput').value.trim();if(!value)return;$('#chatInput').value='';handleChatMessage(value);};
  document.querySelectorAll('[data-prompt]').forEach(b=>b.onclick=()=>{const v=b.dataset.prompt;$('#chatInput').value=v;handleChatMessage(v);});
  $('#showMatchSetup').onclick=()=>{$('.advancedSettings').open=true;$('.advancedSettings').scrollIntoView({behavior:'smooth',block:'start'});};
  $('#home').onchange=e=>{state.home=e.target.value;sync()};
  $('#away').onchange=e=>{state.away=e.target.value;sync()};
  $('#create').onclick=async()=>{
    if(state.status==='live'||state.status==='paused_injury'){if(!confirm('진행 중인 경기가 있습니다. 새 경기를 만들까요?'))return;}
    state.minute=0;state.hs=0;state.as=0;state.status='setup';state.events=[];state.injury=null;state.matchId=null;state.half=1;state.mom=null;state.playerStats={};state.unavailable={HOME:[],AWAY:[]};state.stats={shots:[0,0],sot:[0,0],corners:[0,0],offsides:[0,0],yellow:[0,0],red:[0,0],possession:[50,50]};
    state.home=$('#home').value.trim()||'HOME FC';state.away=$('#away').value.trim()||'AWAY FC';
    for(const t of ['HOME','AWAY']){state.teams[t]={players:[],bench:[]};const p=t.toLowerCase();$('#'+p+'Players').value='';$('#'+p+'Bench').value='';}
    await persistMatch();pushEvent('system',state.home+' vs '+state.away+' 새 경기를 생성했습니다.');sync();void loadSavedMatches();
  };
  $('#saveSetup').onclick=async()=>{state.home=$('#home').value.trim();state.away=$('#away').value.trim();await persistMatch();pushEvent('system','경기 설정을 저장했습니다.');sync()};
  $('#saveLineups').onclick=saveLineups;
  $('#refreshMatches').onclick=loadSavedMatches;
  $('#loadMatch').onclick=loadSelectedMatch;
  $('#saveTactics').onclick=applyTactics;
  $('#kickoff').onclick=async()=>{
    if(state.status!=='setup')return;
    if(state.teams.HOME.players.length<11||state.teams.AWAY.players.length<11){alert('양 팀 선발 11명을 먼저 등록하세요.');return;}
    state.status='live';state.startedAt=new Date().toISOString();pushEvent('system','주심의 휘슬! '+state.home+'와 '+state.away+'의 경기가 시작됩니다.');await persistMatch();sync();
  };
  $('#next').onclick=nextMajorMoment;
  $('#half').onclick=async()=>{if(state.status!=='live')return;state.minute=45;state.status='halftime';for(const team of ['HOME','AWAY'])active(team).forEach(p=>{const s=ensureStats(p);s.minutes_played=Math.max(s.minutes_played,45);});pushEvent('system','전반 종료. 선수들이 하프타임에 들어갑니다.');await persistMatch();await persistPlayerStats();sync()};
  $('#second').onclick=async()=>{if(state.status!=='halftime')return;state.minute=46;state.half=2;state.status='live';pushEvent('system','후반전 시작! 양 팀이 다시 경기에 나섭니다.');await persistMatch();sync()};
  $('#finish').onclick=finishMatch;
  $('#saveTactics').onclick=applyTactics;
  $('#addEvent').onclick=()=>{if(!state.matchId){alert('먼저 새 경기를 생성하세요.');return;}const team=$('#eventTeam').value,type=$('#eventType').value,desc=$('#eventText').value.trim()||'상황 기록';manualEvent(team,type,desc);$('#eventText').value='';};
  $('#replace').onclick=completeSubstitution;
}
function pickPlayer(team,filter){
  const list=active(team).filter(p=>!filter||filter.includes(posGroup(p.position)));
  return list.length?pick(list):pick(active(team));
}
function attackChance(team){
  const opponent=team==='HOME'?'AWAY':'HOME';
  const attack=average(active(team),'ATT')*.42+average(active(team),'MID')*.38+average(active(team),'DEF')*.20;
  const defence=average(active(opponent),'DEF')*.58+average(active(opponent),'MID')*.22+average(active(opponent),'GK')*.20;
  const quality=attack-defence+tacticEdge(team)-tacticEdge(opponent)+rand(-7,7);
  return clamp(.17+quality*.012,.08,.34);
}
function nextMajorMoment(){
  if(state.status!=='live')return;
  const previousMinute=state.minute;const jump=Math.floor(rand(3,8));state.minute=Math.min(state.half===1?45:90,state.minute+jump);const elapsed=state.minute-previousMinute;for(const side of ['HOME','AWAY'])active(side).forEach(p=>{const s=ensureStats(p);s.minutes_played+=elapsed;p.condition=clamp(p.condition-elapsed*.055,55,100);});
  const homePoss=clamp(50+(average(active('HOME'),'MID')-average(active('AWAY'),'MID'))*.75+(tacticEdge('HOME')-tacticEdge('AWAY'))*1.5,30,70);
  state.stats.possession=state.minute>0?[(state.stats.possession[0]*previousMinute+homePoss*elapsed)/state.minute,100-(state.stats.possession[0]*previousMinute+homePoss*elapsed)/state.minute]:[homePoss,100-homePoss];
  const team=Math.random()<homePoss/100?'HOME':'AWAY',other=team==='HOME'?'AWAY':'HOME';
  const r=Math.random();
  if(r<.055){const p=pickPlayer(team);const injuryRisk=(playerRisk(p)/100)*.012;if(Math.random()<injuryRisk){injurePlayer(team,p);return;}}
  const goalProb=attackChance(team);
  if(r<goalProb*.48){createChance(team,true);if(state.minute>=(state.half===1?45:90)){if(state.half===1){state.status='halftime';pushEvent('system','전반 종료 휘슬!');}else void finishMatch();}void persistMatch();void persistPlayerStats();sync();return;}
  if(r<goalProb){createChance(team,false);if(state.minute>=(state.half===1?45:90)){if(state.half===1){state.status='halftime';pushEvent('system','전반 종료 휘슬!');}else void finishMatch();}void persistMatch();void persistPlayerStats();sync();return;}
  if(r<.15){const p=pickPlayer(other,['DEF','MID']);ensureStats(p).tackles++;pushEvent('play',p.name+'이(가) 타이밍 좋은 태클로 공격을 끊어냅니다.',other,p.name);if(state.minute>=(state.half===1?45:90)){if(state.half===1){state.status='halftime';pushEvent('system','전반 종료 휘슬!');}else void finishMatch();}void persistMatch();void persistPlayerStats();sync();return;}
  if(r<.20){state.stats.offsides[team==='HOME'?0:1]++;const p=pickPlayer(team,['ATT']);pushEvent('offside',p.name+'의 침투가 한 발 빨랐습니다. 오프사이드가 선언됩니다.',team,p.name);if(state.minute>=(state.half===1?45:90)){if(state.half===1){state.status='halftime';pushEvent('system','전반 종료 휘슬!');}else void finishMatch();}void persistMatch();void persistPlayerStats();sync();return;}
  if(r<.235){const p=pickPlayer(other,['DEF','MID']);ensureStats(p).yellow_cards++;state.stats.yellow[other==='HOME'?0:1]++;pushEvent('yellow',p.name+'에게 경고가 주어집니다. 거친 파울이었습니다.',other,p.name);if(state.minute>=(state.half===1?45:90)){if(state.half===1){state.status='halftime';pushEvent('system','전반 종료 휘슬!');}else void finishMatch();}void persistMatch();void persistPlayerStats();sync();return;}
  if(r<.25){pushEvent('var','주심이 VAR 모니터를 확인합니다. 판독 결과 원심이 유지됩니다.');if(state.minute>=(state.half===1?45:90)){if(state.half===1){state.status='halftime';pushEvent('system','전반 종료 휘슬!');}else void finishMatch();}void persistMatch();void persistPlayerStats();sync();return;}
  if(r<.27){state.stats.corners[team==='HOME'?0:1]++;pushEvent('play',teamName(team)+' 코너킥. 수비가 먼저 걷어냅니다.',team);if(state.minute>=(state.half===1?45:90)){if(state.half===1){state.status='halftime';pushEvent('system','전반 종료 휘슬!');}else void finishMatch();}void persistMatch();void persistPlayerStats();sync();return;}
  if(r<.29){const p=pickPlayer(team);ensureStats(p).interceptions++;pushEvent('play',p.name+'이(가) 전방 압박으로 패스 길목을 차단합니다.',team,p.name);if(state.minute>=(state.half===1?45:90)){if(state.half===1){state.status='halftime';pushEvent('system','전반 종료 휘슬!');}else void finishMatch();}void persistMatch();void persistPlayerStats();sync();return;}
  const phrases=['중원에서 짧은 패스로 압박을 풀어냅니다.','측면으로 전환하며 수비 블록을 흔듭니다.','상대의 높은 압박을 피해 후방에서 침착하게 전개합니다.','세컨드볼 경합 끝에 공격권을 가져옵니다.','수비 라인을 끌어낸 뒤 뒷공간을 노립니다.'];
  pushEvent('play',teamName(team)+' '+pick(phrases),team);sync();
  if(state.minute>=(state.half===1?45:90)){if(state.half===1){state.minute=45;state.status='halftime';pushEvent('system','전반 종료 휘슬!');}else{state.minute=90;void finishMatch();}}
  void persistMatch();void persistPlayerStats();
}
function createChance(team,onTarget){
  const idx=team==='HOME'?0:1,shooter=pickPlayer(team,['ATT','MID']),keeper=pickPlayer(team==='HOME'?'AWAY':'HOME',['GK']);
  const s=ensureStats(shooter),gk=ensureStats(keeper);
  state.stats.shots[idx]++;s.shots++;
  const shotQuality=clamp((shooter.ovr-average(active(team==='HOME'?'AWAY':'HOME'),'DEF'))*.008+rand(.18,.68),.08,.82);
  const savedChance=clamp(.32+(keeper.ovr-78)*.012-shotQuality*.25,.12,.58);
  if(onTarget){
    state.stats.sot[idx]++;s.shots_on_target++;
    if(Math.random()<savedChance){gk.saves++;pushEvent('save',keeper.name+'의 선방! '+shooter.name+'의 유효 슈팅을 막아냅니다.',team==='HOME'?'AWAY':'HOME',keeper.name,shooter.name);}
    else scoreGoal(team,shooter);
  }else{
    pushEvent('chance',shooter.name+'의 슈팅! 골문을 살짝 벗어납니다.',team,shooter.name);
  }
  sync();
}
function scoreGoal(team,shooter){
  const idx=team==='HOME'?0:1,other=team==='HOME'?'AWAY':'HOME';
  const scorer=shooter||pickPlayer(team,['ATT']);let assister=null;
  const candidates=active(team).filter(p=>p.name!==scorer.name&&['MID','ATT'].includes(posGroup(p.position)));
  if(candidates.length&&Math.random()<.72)assister=pick(candidates);
  if(idx===0)state.hs++;else state.as++;
  ensureStats(scorer).goals++;if(assister)ensureStats(assister).assists++;
  pushEvent('goal','GOAL! '+scorer.name+'이(가) 마무리합니다!'+(assister?' '+assister.name+'의 도움입니다.':''),team,scorer.name,assister?.name||null);
  void persistMatch();sync();
}
function injurePlayer(team,p){
  state.status='paused_injury';state.injury={team,player:p};state.stats.injury={team,player:p.name};
  const severity=Math.random()<.12?'장기 부상 가능성':Math.random()<.35?'근육 부상 의심':'타박상 및 통증 호소';
  ensureStats(p).injury_note=severity;state.unavailable[team].push(p.name);
  pushEvent('injury','경기 중단! '+p.name+'이(가) 쓰러졌습니다. 의료진이 투입됩니다. ('+severity+')',team,p.name);
  const select=$('#replacement');select.innerHTML='<option value="">교체 선수 선택</option>'+state.teams[team].bench.map(b=>'<option value="'+esc(b.name)+'">'+esc(b.name)+' · '+esc(b.position)+'</option>').join('');
  $('#injuryPanel').classList.remove('hidden');$('#injuryText').textContent=p.name+' · '+p.position+' / 부상 발생 '+state.minute+'분. 교체 선수를 선택할 때까지 경기를 진행하지 않습니다.';
  void persistMatch();sync();
}
function completeSubstitution(){
  if(!state.injury)return;
  const team=state.injury.team,old=state.injury.player,name=$('#replacement').value;
  const replacement=state.teams[team].bench.find(p=>p.name===name);
  if(!replacement){alert('교체 선수를 선택하세요.');return;}
  state.teams[team].bench=state.teams[team].bench.filter(p=>p.name!==name);
  replacement.started=false;replacement.condition=clamp(replacement.condition,65,100);
  state.teams[team].players.push(replacement);
  state.unavailable[team]=state.unavailable[team].filter(n=>n!==old.name);
  state.unavailable[team].push(old.name);
  ensureStats(replacement);
  pushEvent('sub',old.name+' OUT · '+replacement.name+' IN. 부상 교체가 완료됐습니다.',team,old.name,replacement.name);
  state.injury=null;state.stats.injury=null;state.status='live';$('#injuryPanel').classList.add('hidden');
  void persistMatch();void persistPlayerStats();sync();
}
function manualEvent(team,type,desc){
  const idx=team==='HOME'?0:1;
  if(type==='goal'){const p=pickPlayer(team,['ATT']);state.stats.shots[idx]++;state.stats.sot[idx]++;ensureStats(p).shots++;ensureStats(p).shots_on_target++;scoreGoal(team,p);}
  else if(type==='yellow'){const p=pickPlayer(team,['DEF','MID']);ensureStats(p).yellow_cards++;state.stats.yellow[idx]++;pushEvent(type,desc,team,p.name);}
  else if(type==='red'){const p=pickPlayer(team,['DEF','MID']);ensureStats(p).red_cards++;state.stats.red[idx]++;state.unavailable[team].push(p.name);pushEvent(type,desc+' 퇴장: '+p.name,team,p.name);}
  else if(type==='injury'){injurePlayer(team,pickPlayer(team));}
  else if(type==='chance'){createChance(team,true);}
  else {if(type==='offside')state.stats.offsides[idx]++;pushEvent(type,desc,team);}
  void persistMatch();sync();
}
function ratingFor(s){
  let rating=6.0+s.goals*1.15+s.assists*.75+s.saves*.12+s.tackles*.06+s.interceptions*.05-s.yellow_cards*.25-s.red_cards*1.5;
  if(s.shots>0)rating+=(s.shots_on_target/s.shots)*.25;
  return clamp(rating,3.5,10);
}
async function finishMatch(){
  if(state.status==='finished'||state.status==='setup')return;
  state.status='finished';state.minute=90;
  const entries=Object.values(state.playerStats);
  entries.forEach(s=>s.rating=ratingFor(s));
  const mom=[...entries].sort((a,b)=>b.rating-a.rating)[0];
  state.mom=mom?.player||'선정 불가';
  pushEvent('system','경기 종료! '+state.home+' '+state.hs+' - '+state.as+' '+state.away+'.');
  await persistMatch();await persistPlayerStats();sync();
}
function sync(){
  const set=(s,v)=>{if($(s))$(s).textContent=v;};
  set('#homeName',state.home);set('#awayName',state.away);set('#homeLineTitle',state.home);set('#awayLineTitle',state.away);
  set('#hs',state.hs);set('#as',state.as);set('#clock',state.minute+"'");set('#homeTacticName',state.home);set('#awayTacticName',state.away);
  set('#statusText',({setup:'경기 준비',live:'경기 진행 중',halftime:'하프타임',paused_injury:'부상으로 중단',finished:'경기 종료'})[state.status]);
  set('#liveTag',state.status==='live'?'● LIVE':state.status==='paused_injury'?'INJURY PAUSE':state.status==='finished'?'FULL TIME':'MATCH CENTER');
  $('#feed').innerHTML=state.events.length?state.events.map(e=>'<article class="event '+esc(e.kind)+'"><time>'+e.minute+"'</time><p>"+esc(e.text)+'</p></article>').join(''):'<div class="empty">아직 기록된 이벤트가 없습니다.</div>';
  const names=[['슈팅',state.stats.shots],['유효 슈팅',state.stats.sot],['점유율',state.stats.possession.map(x=>Math.round(x)+'%')],['코너킥',state.stats.corners],['오프사이드',state.stats.offsides],['경고',state.stats.yellow],['퇴장',state.stats.red]];
  $('#stats').innerHTML=names.map(([n,v])=>'<div><span>'+n+'</span><b>'+v[0]+' - '+v[1]+'</b></div>').join('');
  const rows=Object.values(state.playerStats).sort((a,b)=>b.rating-a.rating);
  $('#playerRows').innerHTML=rows.length?rows.map(s=>'<tr><td>'+esc(s.player)+'</td><td>'+esc(teamName(s.team))+'</td><td><b>'+ratingFor(s).toFixed(1)+'</b></td><td>'+s.goals+'</td><td>'+s.assists+'</td><td>'+s.shots+'</td><td>'+s.saves+'</td><td>'+s.minutes_played+'</td></tr>').join(''):'<tr><td colspan="8">선수단을 등록하면 기록이 표시됩니다.</td></tr>';
  $('#kickoff').disabled=state.status!=='setup';$('#next').disabled=state.status!=='live';$('#half').disabled=state.status!=='live';$('#second').disabled=state.status!=='halftime';$('#finish').disabled=state.status==='setup'||state.status==='finished';
  $('#injuryPanel').classList.toggle('hidden',!state.injury);
  $('#fullTimePanel').classList.toggle('hidden',state.status!=='finished');
  if(state.status==='finished'){set('#finalScore',state.home+' '+state.hs+' - '+state.as+' '+state.away);set('#momText','MOM · '+state.mom);}syncContext();
}
render();
