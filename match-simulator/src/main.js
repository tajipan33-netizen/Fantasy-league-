import './style.css';

const $ = (s,root=document)=>root.querySelector(s);
const state={minute:0,home:'HOME FC',away:'AWAY FC',hs:0,as:0,status:'setup',events:[],injury:null,homeXI:[],awayXI:[],homeBench:[],awayBench:[],mom:'',matchId:null};
const samplePlayers=(team)=>['Goalkeeper','Right Back','Centre Back','Centre Back','Left Back','Defensive Midfielder','Central Midfielder','Central Midfielder','Right Winger','Striker','Left Winger'].map((p,i)=>({name:p+' '+(i+1),position:p,ovr:80}));
function escapeHtml(s){return String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
function render(){
$('#root').innerHTML=`
<header><div class="brand">NFTA <b>LIVE MATCH</b></div><span class="liveTag">${state.status==='live'?'● LIVE':state.status==='paused_injury'?'INJURY PAUSE':state.status==='finished'?'FULL TIME':'MATCH CENTER'}</span></header>
<main>
<section class="panel setup">
<div class="sectionTitle">경기 설정 <small>새 경기 만들기</small></div>
<div class="fields"><label>홈 팀<input id="home" value="${escapeHtml(state.home)}"></label><label>원정 팀<input id="away" value="${escapeHtml(state.away)}"></label><label>대회<input id="competition" value="Super League"></label><label>라운드<input id="round" value="1R"></label><label class="wide">경기장<input id="venue" value="NFTA ARENA"></label></div>
<div class="actions"><button id="create" class="primary">라인업 생성 / 경기 준비</button><button id="saveSetup">설정 저장</button></div>
</section>
<section class="score panel">
<div class="team"><div class="crest">H</div><strong id="homeName">${escapeHtml(state.home)}</strong><small>HOME</small></div>
<div class="scoreboard"><div class="scoreline"><span id="hs">${state.hs}</span><i>:</i><span id="as">${state.as}</span></div><div class="clock" id="clock">${state.minute}'</div><div class="status" id="statusText">경기 준비</div></div>
<div class="team"><div class="crest away">A</div><strong id="awayName">${escapeHtml(state.away)}</strong><small>AWAY</small></div>
</section>
<section class="panel"><div class="sectionTitle">경기 컨트롤 <small>이벤트 기반 진행</small></div><div class="actions controls"><button id="kickoff" class="primary">킥오프</button><button id="next">다음 주요 장면</button><button id="half">하프타임</button><button id="second">후반 시작</button><button id="finish" class="danger">경기 종료</button></div><p class="hint">자동 1분 중계가 아닌 주요 장면 단위로 진행합니다. 부상 발생 시 경기는 즉시 중단됩니다.</p></section>
<section class="grid2">
<div class="panel"><div class="sectionTitle">경기 중계 <small>LIVE COMMENTARY</small></div><div id="feed" class="feed"><div class="empty">라인업을 준비하고 킥오프하세요.</div></div></div>
<div class="panel"><div class="sectionTitle">주요 기록 <small>MATCH DATA</small></div><div class="stats" id="stats"><div><span>점유율</span><b>50% - 50%</b></div><div><span>슈팅</span><b>0 - 0</b></div><div><span>유효 슈팅</span><b>0 - 0</b></div><div><span>코너킥</span><b>0 - 0</b></div><div><span>오프사이드</span><b>0 - 0</b></div><div><span>경고</span><b>0 - 0</b></div></div></div>
</section>
<section class="panel"><div class="sectionTitle">라인업 및 교체 <small>선수 이름을 수정할 수 있어요</small></div><div class="lineups"><div><h3 id="homeLineTitle">${escapeHtml(state.home)}</h3><textarea id="homePlayers" placeholder="선수 이름을 한 줄에 한 명씩 입력"></textarea><textarea id="homeBench" placeholder="교체 선수 이름을 한 줄에 한 명씩 입력"></textarea></div><div><h3 id="awayLineTitle">${escapeHtml(state.away)}</h3><textarea id="awayPlayers" placeholder="선수 이름을 한 줄에 한 명씩 입력"></textarea><textarea id="awayBench" placeholder="교체 선수 이름을 한 줄에 한 명씩 입력"></textarea></div></div></section>
<section class="panel"><div class="sectionTitle">경기 이벤트 직접 추가 <small>득점 · 카드 · VAR · 부상</small></div><div class="fields"><label>팀<select id="eventTeam"><option>HOME</option><option>AWAY</option></select></label><label>이벤트<select id="eventType"><option value="goal">득점</option><option value="yellow">경고</option><option value="red">퇴장</option><option value="var">VAR 판독</option><option value="offside">오프사이드</option><option value="appeal">심판 항의</option><option value="injury">부상</option><option value="chance">득점 기회</option><option value="sub">교체</option></select></label><label class="wide">상황 설명<input id="eventText" placeholder="선수 이름과 상황 입력"></label></div><div class="actions"><button id="addEvent" class="primary">이벤트 기록</button></div></section>
<section id="injuryPanel" class="panel injury hidden"><h3>⚠ 부상으로 경기 중단</h3><p id="injuryText"></p><div class="fields"><label>교체 투입 선수<input id="replacement" placeholder="교체 선수 이름"></label></div><button id="replace" class="primary">교체 완료 후 경기 재개</button></section>
</main><footer>NFTA OFFICIAL · Match Engine Prototype</footer>`;
bind(); sync();
}
function bind(){
$('#home').onchange=e=>{state.home=e.target.value;sync()};
$('#away').onchange=e=>{state.away=e.target.value;sync()};
$('#create').onclick=()=>{state.home=$('#home').value.trim()||'HOME FC';state.away=$('#away').value.trim()||'AWAY FC';$('#homePlayers').value=samplePlayers().map(p=>p.name).join('\n');$('#awayPlayers').value=samplePlayers().map(p=>p.name).join('\n');$('#homeBench').value='Substitute 1\nSubstitute 2\nSubstitute 3';$('#awayBench').value='Substitute 1\nSubstitute 2\nSubstitute 3';add('system',0,'양 팀 라인업이 준비됐습니다. 전술과 선수 구성을 확인한 뒤 킥오프하세요.');sync()};
$('#saveSetup').onclick=()=>{state.home=$('#home').value;state.away=$('#away').value;add('system',state.minute,'경기 설정을 임시 저장했습니다.');sync()};
$('#kickoff').onclick=()=>{if(state.status==='setup'){state.status='live';add('system',0,'주심의 휘슬! 경기가 시작됩니다.')}sync()};
$('#next').onclick=nextEvent;
$('#half').onclick=()=>{if(state.status==='live'){state.minute=45;state.status='halftime';add('system',45,'전반 종료. 하프타임입니다.')}sync()};
$('#second').onclick=()=>{if(state.status==='halftime'){state.minute=46;state.status='live';add('system',46,'후반전 킥오프!')}sync()};
$('#finish').onclick=()=>{if(state.status!=='setup'){state.status='finished';state.minute=Math.max(90,state.minute);add('system',state.minute,'경기 종료! 최종 스코어가 확정됐습니다.')}sync()};
$('#addEvent').onclick=()=>{const team=$('#eventTeam').value,type=$('#eventType').value,desc=$('#eventText').value.trim()||'상황 기록';event(team,type,desc);$('#eventText').value='';sync()};
$('#replace').onclick=()=>{if(!state.injury)return;const player=$('#replacement').value.trim();if(!player){alert('교체 투입 선수 이름을 입력하세요.');return}add('system',state.minute,`교체 완료: ${player} 투입. 경기를 재개합니다.`);state.injury=null;state.status='live';sync()};
}
function add(kind,minute,text){state.events.unshift({kind,minute,text});}
function event(team,type,desc){
if(type==='goal'){if(team==='HOME')state.hs++;else state.as++}
if(type==='injury'){state.status='paused_injury';state.injury={team,desc};}
const labels={goal:'⚽ 득점',yellow:'🟨 경고',red:'🟥 퇴장',var:'📺 VAR',offside:'🚩 오프사이드',appeal:'🗣 항의',injury:'🚑 부상',chance:'⚡ 결정적 기회',sub:'🔄 선수 교체'};
add(type,state.minute,`[${team==='HOME'?state.home:state.away}] ${labels[type]} · ${desc}`);
}
function nextEvent(){
if(state.status!=='live')return;
const jumps=[3,4,5,6,7,8,9,11,12];state.minute=Math.min(90,state.minute+jumps[Math.floor(Math.random()*jumps.length)]);
const team=Math.random()<.5?'HOME':'AWAY',r=Math.random();
if(r<.15)event(team,'chance','공격 전개 후 슈팅! 골키퍼가 선방합니다.');
else if(r<.22)event(team,'offside','침투 패스가 길었습니다. 부심의 깃발이 올라갑니다.');
else if(r<.27)event(team,'yellow','전술적 파울로 경고가 주어집니다.');
else if(r<.31)event(team,'appeal','페널티킥을 요구하지만 주심은 경기를 계속 진행합니다.');
else if(r<.34)event(team,'var','온필드 리뷰 결과 원심 유지.');
else if(r<.37)event(team,'goal','박스 안 마무리! 골망을 흔듭니다.');
else add('play',state.minute,team==='HOME'?'홈 팀이 중원에서 점유율을 높이며 공격 기회를 엿봅니다.':'원정 팀이 측면 전환으로 수비 간격을 흔듭니다.');
if(state.minute>=90){state.minute=90;state.status='finished';add('system',90,'추가 시간 종료, 경기 종료!')}sync();
}
function sync(){
$('#homeName').textContent=state.home;$('#awayName').textContent=state.away;$('#homeLineTitle').textContent=state.home;$('#awayLineTitle').textContent=state.away;$('#hs').textContent=state.hs;$('#as').textContent=state.as;$('#clock').textContent=state.minute+"'";$('#statusText').textContent=({setup:'경기 준비',live:'경기 진행 중',halftime:'하프타임',paused_injury:'부상으로 중단',finished:'경기 종료'})[state.status];
$('#feed').innerHTML=state.events.length?state.events.map(e=>`<article class="event ${e.kind}"><time>${e.minute}'</time><p>${escapeHtml(e.text)}</p></article>`).join(''):'<div class="empty">아직 기록된 이벤트가 없습니다.</div>';
$('#injuryPanel').classList.toggle('hidden',!state.injury);if(state.injury)$('#injuryText').textContent=`${state.injury.team==='HOME'?state.home:state.away}: ${state.injury.desc}. 교체 선수를 선택할 때까지 경기를 진행하지 않습니다.`;
$('#kickoff').disabled=state.status!=='setup';$('#next').disabled=state.status!=='live';$('#half').disabled=state.status!=='live';$('#second').disabled=state.status!=='halftime';$('#finish').disabled=state.status==='setup'||state.status==='finished';
}
render();