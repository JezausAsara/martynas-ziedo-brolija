/* FANTASY RAMB2026 — live Progress analytics powered by public Supabase round scores. */
(function(){
"use strict";
const root=document.getElementById("progressAnalytics");
if(!root)return;
const $=id=>document.getElementById(id);
const SVG_NS="http://www.w3.org/2000/svg";
const colors=["#f4bf62","#7fc8f5","#e88686","#9cda9b","#ce9ce8","#e2c481","#64d1c4"];
const metricDefs={
  rank:{label:"Bendra lentelės pozicija",unit:"vieta",rank:true,field:"rank"},
  roundRank:{label:"Vieta atskirame ture",unit:"vieta",rank:true,field:"roundRank"},
  total:{label:"Sukaupti FPTS",unit:"FPTS",field:"total"},
  round:{label:"Kiekvieno turo FPTS",unit:"FPTS",field:"score"},
  avg:{label:"Vidutinis FPTS nuo sezono pradžios",unit:"FPTS",field:"avg"},
  rolling:{label:"Slenkantis FPTS vidurkis",unit:"FPTS",field:"rolling"},
  leaderGap:{label:"Atsilikimas nuo lyderio",unit:"FPTS",field:"leaderGap",lowerBetter:true},
  aheadGap:{label:"Iki aukščiau esančios komandos",unit:"FPTS",field:"aheadGap",lowerBetter:true},
  leagueGap:{label:"Sukauptų FPTS skirtumas nuo lygos vidurkio",unit:"FPTS",field:"leagueGap",signed:true},
  leagueRoundGap:{label:"Turo FPTS skirtumas nuo lygos vidurkio",unit:"FPTS",field:"leagueRoundGap",signed:true},
  posChange:{label:"Pozicijų pokytis po turo",unit:"vietos",field:"positionChange",signed:true},
  roundChange:{label:"Turo FPTS pokytis nuo praėjusio",unit:"FPTS",field:"roundChange",signed:true},
  roundShare:{label:"Turo FPTS dalis lygoje",unit:"%",field:"roundShare",percentage:true},
  top3Count:{label:"TOP 3 finišų skaičius (kaupiamai)",unit:"turai",field:"top3Count"},
  leaderCount:{label:"Pirmų vietų skaičius (kaupiamai)",unit:"turai",field:"leaderCount"},
  roundWinCount:{label:"Laimėtų atskirų turų skaičius",unit:"turai",field:"roundWinCount"},
  avgStreak:{label:"Turų virš lygos vidurkio serija",unit:"turai",field:"avgStreak"},
  h2hTotal:{label:"FPTS persvara prieš pasirinktą varžovą",unit:"FPTS",rival:true,signed:true},
  h2hRound:{label:"Turo FPTS prieš pasirinktą varžovą",unit:"FPTS",rival:true,signed:true},
  h2hPosition:{label:"Vietų skirtumas nuo pasirinkto varžovo",unit:"vietos",rival:true,signed:true}
};
const state={
  teams:[], rounds:[], selected:new Set(), initialized:false, loading:false,
  refreshAgain:false, liveReady:false, subscribed:false, channel:null,
  metric:"rank",from:null,to:null,rival:null,window:3,lastUpdated:null
};
const number=x=>Number(x);
const fixed=(n,d=2)=>Number(n).toFixed(d);
function fmt(value,def,axis=false){
  if(value===null||value===undefined||!Number.isFinite(value))return "—";
  if(def.rank)return axis?String(value):"#"+String(value);
  const isInteger=["posChange","top3Count","leaderCount","roundWinCount","avgStreak","h2hPosition"].includes(state.metric);
  const decimals=isInteger?0:(axis&&Math.abs(value)>=1000?0:Math.abs(value)<10?2:1);
  const v=Number(value).toFixed(decimals);
  if(axis)return v;
  const plus=def.signed&&value>0?"+":"";
  return plus+v+(def.percentage?"%":"");
}
function cell(tag,text,parent,attrs){
  const e=document.createElement(tag);
  if(text!==null&&text!==undefined)e.textContent=String(text);
  if(attrs)Object.entries(attrs).forEach(([k,v])=>e.setAttribute(k,String(v)));
  if(parent)parent.appendChild(e);
  return e;
}
function svgNode(name,attrs,text,parent){
  const e=document.createElementNS(SVG_NS,name);
  if(attrs)Object.entries(attrs).forEach(([k,v])=>e.setAttribute(k,String(v)));
  if(text!==undefined&&text!==null)e.textContent=String(text);
  if(parent)parent.appendChild(e);
  return e;
}
function setLive(message,ok=true){
  const node=$("pgLive");if(!node)return;
  node.textContent=message;
  node.classList.toggle("pg-offline",!ok);
}
function buildHistory(teams,scores,windowSize){
  const byRound=new Map();
  const ids=new Set(teams.map(t=>t.id));
  for(const s of scores){
    const rn=number(s.round_no),val=number(s.fpts);
    if(!Number.isInteger(rn)||rn<1||!ids.has(s.participant_id)||!Number.isFinite(val))continue;
    if(!byRound.has(rn))byRound.set(rn,new Map());
    byRound.get(rn).set(s.participant_id,val);
  }
  const totals=new Map(teams.map(t=>[t.id,0]));
  const histories=new Map(teams.map(t=>[t.id,[]]));
  const top3=new Map(teams.map(t=>[t.id,0]));
  const leaders=new Map(teams.map(t=>[t.id,0]));
  const wins=new Map(teams.map(t=>[t.id,0]));
  const streaks=new Map(teams.map(t=>[t.id,0]));
  let prevRank=new Map(), prevScore=new Map();
  const finished=[];
  for(const roundNo of [...byRound.keys()].sort((a,b)=>a-b)){
    const scoresForRound=byRound.get(roundNo);
    if(teams.some(t=>!scoresForRound.has(t.id)))continue;
    for(const t of teams){
      // Reconcile official cumulative totals at R16; individual round scores stay unchanged.
      const reconciliation=roundNo===16?({domantas:1,ignas:-1}[t.slug]||0):0;
      totals.set(t.id,Number((totals.get(t.id)+scoresForRound.get(t.id)+reconciliation).toFixed(2)));
      histories.get(t.id).push(scoresForRound.get(t.id));
    }
    const ordered=[...teams].sort((a,b)=>totals.get(b.id)-totals.get(a.id)||a.team_name.localeCompare(b.team_name,"lt"));
    const orderedRound=[...teams].sort((a,b)=>scoresForRound.get(b.id)-scoresForRound.get(a.id)||a.team_name.localeCompare(b.team_name,"lt"));
    const position=new Map(teams.map(t=>[t.id,1+teams.filter(x=>totals.get(x.id)>totals.get(t.id)).length]));
    const weeklyRank=new Map(teams.map(t=>[t.id,1+teams.filter(x=>scoresForRound.get(x.id)>scoresForRound.get(t.id)).length]));
    const leaderPoints=totals.get(ordered[0].id);
    const avgTotal=teams.reduce((sum,t)=>sum+totals.get(t.id),0)/teams.length;
    const roundSum=teams.reduce((sum,t)=>sum+scoresForRound.get(t.id),0);
    const avgRound=roundSum/teams.length;
    const points=new Map();
    for(const t of teams){
      const id=t.id,history=histories.get(id),score=scoresForRound.get(id),total=totals.get(id);
      const rank=position.get(id),roundRank=weeklyRank.get(id);
      if(rank<=3)top3.set(id,top3.get(id)+1);
      if(rank===1)leaders.set(id,leaders.get(id)+1);
      if(roundRank===1)wins.set(id,wins.get(id)+1);
      streaks.set(id,score>avgRound?streaks.get(id)+1:0);
      const higher=ordered.map(p=>totals.get(p.id)).filter(v=>v>total);
      const aheadGap=higher.length?Math.min(...higher)-total:0;
      const recent=history.slice(-Math.max(1,windowSize));
      points.set(id,{
        score,total,rank,roundRank,avg:total/history.length,
        rolling:recent.reduce((a,b)=>a+b,0)/recent.length,
        leaderGap:leaderPoints-total,aheadGap,
        leagueGap:total-avgTotal,leagueRoundGap:score-avgRound,
        positionChange:prevRank.has(id)?prevRank.get(id)-rank:null,
        roundChange:prevScore.has(id)?score-prevScore.get(id):null,
        roundShare:roundSum?score/roundSum*100:null,
        top3Count:top3.get(id),leaderCount:leaders.get(id),roundWinCount:wins.get(id),
        avgStreak:streaks.get(id)
      });
    }
    finished.push({roundNo,points,leaderId:ordered[0].id,leaderPoints,leagueAvg:avgTotal});
    prevRank=position;prevScore=new Map(scoresForRound);
  }
  return finished;
}
function valFor(teamId,round){
  const p=round.points.get(teamId),def=metricDefs[state.metric];
  if(!p)return null;
  if(def.rival){
    const rival=round.points.get(state.rival);
    if(!rival)return null;
    if(state.metric==="h2hTotal")return p.total-rival.total;
    if(state.metric==="h2hRound")return p.score-rival.score;
    return rival.rank-p.rank;
  }
  return p[def.field]??null;
}
function chosenRounds(){
  return state.rounds.filter(r=>r.roundNo>=state.from&&r.roundNo<=state.to);
}
function chosenTeams(){
  return state.teams.filter(t=>state.selected.has(t.id));
}
function updateFilters(){
  const allRounds=state.rounds.map(r=>r.roundNo);
  if(!allRounds.length)return;
  const min=Math.min(...allRounds),max=Math.max(...allRounds);
  const prevMax=state.to;
  if(state.from===null)state.from=min;
  if(state.to===null||state.to===state.previousLatest)state.to=max;
  state.previousLatest=max;
  if(!allRounds.includes(state.from))state.from=min;
  if(!allRounds.includes(state.to))state.to=max;
  if(state.from>state.to)state.from=state.to;
  for(const [id,value] of [["pgFrom",state.from],["pgTo",state.to]]){
    const sel=$(id);sel.replaceChildren();
    for(const n of allRounds)cell("option","T"+n,sel,{value:n});
    sel.value=String(value);
  }
  const r=$("pgRival");r.replaceChildren();
  for(const t of state.teams)cell("option",t.team_name,r,{value:t.id});
  if(!state.teams.some(t=>t.id===state.rival))state.rival=state.teams[0].id;
  r.value=state.rival;
  const select=$("pgMetric");select.value=state.metric;
  $("pgWindow").value=String(state.window);
  toggleDependentControls();
}
function toggleDependentControls(){
  const d=metricDefs[state.metric];
  $("pgWindowLabel").hidden=state.metric!=="rolling";
  $("pgRivalLabel").hidden=!d.rival;
  $("pgMetric").value=state.metric;
  root.querySelectorAll("[data-pg-preset]").forEach(b=>b.setAttribute("aria-pressed",String(b.dataset.pgPreset===state.metric)));
}
function rebuildTeamButtons(){
  const box=$("pgTeams");box.replaceChildren();
  for(const [i,t] of state.teams.entries()){
    const active=state.selected.has(t.id),color=colors[i%colors.length];
    const b=cell("button",null,box,{type:"button","class":"pg-team","aria-pressed":active?"true":"false",title:t.owner_name+" · "+t.team_name});
    b.dataset.pgTeam=t.id;b.style.setProperty("--pg-team-color",color);
    cell("span","",b,{"class":"pg-swatch","aria-hidden":"true"});
    cell("span",t.team_name,b);
  }
}

function updateArchive(){
  const box=$("progressRows"),last=state.rounds[state.rounds.length-1];
  if(!box||!last)return;
  const previous=state.rounds.length>1?state.rounds[state.rounds.length-2]:null;
  const th=box.closest("table")?.querySelectorAll("thead th");
  if(th&&th.length>=7)th[2].textContent=last.roundNo+" turo FPTS";
  const title=document.querySelector("#progress .pg-archive h4");
  if(title)title.textContent="Bendra lentelė po "+last.roundNo+" turo";
  box.replaceChildren();
  const ordered=[...state.teams].sort((a,b)=>{
    const pa=last.points.get(a.id),pb=last.points.get(b.id);
    return pa.rank-pb.rank||pb.total-pa.total||a.team_name.localeCompare(b.team_name,"lt");
  });
  for(const team of ordered){
    const p=last.points.get(team.id),prev=previous?.points.get(team.id);
    const diff=prev?prev.rank-p.rank:0;
    const row=cell("tr",null,box);
    cell("td",p.rank,row,{"class":"rank"});
    const name=cell("td",null,row);
    const avatar=cell("span","",name,{"class":"avatar av-"+String(team.slug||"").replace(/[^a-z0-9_-]/gi,""),title:team.owner_name||team.team_name});
    name.appendChild(document.createTextNode(team.team_name));
    cell("td",fixed(p.score),row);
    cell("td",fixed(p.total),row);
    // Compare with the immediately higher and lower DISTICT cumulative FPTS
    // positions, not with whichever competitor has the smallest absolute gap.
    // A tie shares a rank; skip the tied teams to find the next actual position.
    const higher=[...ordered].reverse().find(t=>last.points.get(t.id).total>p.total);
    const lower=ordered.find(t=>last.points.get(t.id).total<p.total);
    const aheadGap=higher?Number((p.total-last.points.get(higher.id).total).toFixed(2)):null;
    const behindGap=lower?Number((p.total-last.points.get(lower.id).total).toFixed(2)):null;
    const higherCell=cell("td",higher?fixed(aheadGap):"—",row,{
      "class":"pg-standings-gap "+(higher?"negative":"neutral"),
      title:higher?"Iki "+higher.team_name+" trūksta "+fixed(Math.abs(aheadGap))+" FPTS":"Pirma vieta – aukštesnės pozicijos nėra"
    });
    if(higher)cell("small",higher.team_name,higherCell,{"class":"pg-gap-opponent"});
    const lowerCell=cell("td",lower?"+"+fixed(behindGap):"—",row,{
      "class":"pg-standings-gap "+(lower?"positive":"neutral"),
      title:lower?"Prieš "+lower.team_name+" pirmauja "+fixed(behindGap)+" FPTS":"Paskutinė vieta – žemesnės pozicijos nėra"
    });
    if(lower)cell("small",lower.team_name,lowerCell,{"class":"pg-gap-opponent"});
    cell("td",diff>0?"↑ +"+diff:diff<0?"↓ "+Math.abs(diff):"—",row);
  }
}
function updateKPIs(){
  const el=$("pgKpis");el.replaceChildren();
  const last=state.rounds[state.rounds.length-1];
  if(!last)return;
  const top=state.teams.find(t=>t.id===last.leaderId);
  const kpis=[
    ["UŽBAIGTI TURAI",String(state.rounds.length)+" / 38","Naujausias pilnas: T"+last.roundNo],
    ["KOMANDOS",String(state.teams.length),"Visos lygos dalyvės"],
    ["LYDERIS PO T"+last.roundNo,top?top.team_name:"—","Pagal sukauptus FPTS"],
    ["LYDERIO REZULTATAS",fixed(last.leaderPoints),"Sukaupti FPTS"]
  ];
  for(const k of kpis){
    const card=cell("div",null,el,{"class":"pg-kpi"});
    cell("label",k[0],card);cell("strong",k[1],card);cell("small",k[2],card);
  }
}
function messageFor(team,round,v){
  const def=metricDefs[state.metric];
  const rival=state.teams.find(t=>t.id===state.rival);
  const suffix=def.unit==="FPTS"?" FPTS":def.unit==="vieta"?" vieta":def.unit==="vietos"?" vietos":def.unit==="turai"?" turų":"";
  return team.team_name+" · "+round.roundNo+" turas · "+def.label+": "+fmt(v,def)+suffix+
    (def.rival&&rival?" · palyginta su "+rival.team_name:"");
}
function setInfo(team,round,v){
  const box=$("pgInfo");box.replaceChildren();
  if(!team||!round){cell("span","Užvesk pelę ant taško arba pasirink jį, kad matytum tikslų rezultatą.",box,{"class":"pg-note"});return}
  const strong=cell("strong",team.team_name+" · "+round.roundNo+" turas",box);
  const def=metricDefs[state.metric];
  cell("span"," · "+def.label+": "+fmt(v,def)+(def.unit==="FPTS"?" FPTS":def.unit==="vietos"?" vietos":def.unit==="vieta"?"":def.unit==="%"?"":" "+def.unit),box);
}
function niceTicks(vals,rank,teamCount){
  if(rank)return {min:1,max:teamCount,ticks:Array.from({length:teamCount},(_,i)=>i+1)};
  let low=vals.length?Math.min(...vals):0,high=vals.length?Math.max(...vals):1;
  if(low===high){const pad=Math.max(1,Math.abs(low)*.1);low-=pad;high+=pad}
  const raw=(high-low)/5,base=Math.pow(10,Math.floor(Math.log10(raw||1)));
  const step=[1,2,2.5,5,10].map(v=>v*base).find(v=>v>=raw)||base*10;
  low=Math.floor(low/step)*step;high=Math.ceil(high/step)*step;
  const ticks=[];for(let v=low,i=0;v<=high+step*.0001&&i<25;i++,v+=step){ticks.push(Number(v.toFixed(8)))}
  return {min:low,max:high,ticks};
}
function renderChart(){
  const box=$("pgChartScroll"),label=$("pgChartTitle"),help=$("pgChartHint");
  const teams=chosenTeams(),rounds=chosenRounds(),def=metricDefs[state.metric];
  label.textContent=def.label;help.textContent=def.rank?"1 vieta viršuje · kiekvienas turas pažymėtas":def.rival?"Skirtumas nuo pasirinkto varžovo · 0 reiškia lygybę":"Kiekvienas taškas – vieno turo rezultatas";
  box.replaceChildren();
  if(!teams.length||!rounds.length){
    cell("div",!teams.length?"Pasirink bent vieną komandą, kad matytum grafiką.":"Nėra duomenų pasirinktame intervale.",box,{"class":"pg-no-results"});
    setInfo(null,null);return;
  }
  const left=65,right=27,top=30,bottom=70,height=430,innerHeight=height-top-bottom;
  const width=Math.max(760,rounds.length*68+left+right);
  const graphWidth=width-left-right,spread=rounds.length>1?graphWidth/(rounds.length-1):0;
  const x=i=>rounds.length>1?left+spread*i:left+graphWidth/2;
  const allVals=teams.flatMap(t=>rounds.map(r=>valFor(t.id,r))).filter(v=>Number.isFinite(v));
  const scale=niceTicks(allVals,!!def.rank,state.teams.length);
  const y=value=>{
    if(def.rank)return top+(value-1)/Math.max(1,state.teams.length-1)*innerHeight;
    return top+(scale.max-value)/Math.max(.0000001,scale.max-scale.min)*innerHeight;
  };
  const chart=svgNode("svg",{viewBox:"0 0 "+width+" "+height,width,height,role:"img","aria-label":def.label+" nuo "+rounds[0].roundNo+" iki "+rounds[rounds.length-1].roundNo+" turo"},null,box);
  chart.id="pgChartSvg";chart.setAttribute("xmlns",SVG_NS);
  svgNode("title",null,def.label+" pagal turus",chart);
  svgNode("desc",null,"X ašis – visi pasirinkti turai. Y ašis – "+def.unit+". Linijos vaizduoja žaidėjų komandas.",chart);
  svgNode("rect",{x:0,y:0,width,height,fill:"#081113"},null,chart);
  for(const tick of scale.ticks){
    const py=y(tick);
    svgNode("line",{x1:left,y1:py,x2:width-right,y2:py,"class":"pg-gridline "+(tick===0?"major":""),
      stroke:tick===0?"#95835a":"#354740","stroke-width":tick===0?1.5:1,"stroke-dasharray":tick===0?"none":"3 5"},null,chart);
    svgNode("text",{x:left-11,y:py+4,"text-anchor":"end","font-size":10,"font-family":"Arial,sans-serif",fill:"#aec0b4"},fmt(tick,def,true),chart);
  }
  for(const [i,round] of rounds.entries()){
    const px=x(i);
    svgNode("line",{x1:px,y1:top,x2:px,y2:height-bottom,stroke:"#2a3d39","stroke-width":1,"stroke-dasharray":"2 8"},null,chart);
    svgNode("text",{x:px,y:height-bottom+22,"text-anchor":"middle","font-family":"Arial,sans-serif","font-size":11,fill:"#d8c18e"},"T"+round.roundNo,chart);
  }
  svgNode("text",{x:width/2,y:height-18,"text-anchor":"middle","font-family":"Arial,sans-serif","font-weight":800,"font-size":12,fill:"#dbc28c"},"FANTASY TURAI",chart);
  svgNode("text",{x:14,y:18,"font-family":"Arial,sans-serif","font-weight":800,"font-size":11,fill:"#dbc28c"},def.rank?"VIETA":def.unit.toUpperCase(),chart);
  for(const team of teams){
    const color=colors[state.teams.findIndex(t=>t.id===team.id)%colors.length];
    let d="",started=false;
    for(let i=0;i<rounds.length;i++){
      const value=valFor(team.id,rounds[i]);
      if(value===null||!Number.isFinite(value)){started=false;continue}
      d+=(started?"L":"M")+x(i).toFixed(1)+" "+y(value).toFixed(1)+" ";started=true;
    }
    if(d)svgNode("path",{d,stroke:color,"stroke-width":3,fill:"none","stroke-linejoin":"round","stroke-linecap":"round",opacity:.94},null,chart);
  }
  for(const team of teams){
    const color=colors[state.teams.findIndex(t=>t.id===team.id)%colors.length];
    for(let i=0;i<rounds.length;i++){
      const round=rounds[i],value=valFor(team.id,round);
      if(value===null||!Number.isFinite(value))continue;
      const cx=x(i),cy=y(value);
      const hit=svgNode("circle",{cx,cy,r:9,fill:color,"fill-opacity":"0.015",stroke:"none",class:"pg-point",tabindex:0,role:"button",
        "aria-label":messageFor(team,round,value)},null,chart);
      svgNode("circle",{cx,cy,r:4.5,fill:color,stroke:"#0c1312","stroke-width":1.5,"pointer-events":"none"},null,chart);
      svgNode("title",null,messageFor(team,round,value),hit);
      hit.addEventListener("pointerenter",()=>setInfo(team,round,value));
      hit.addEventListener("focus",()=>setInfo(team,round,value));
      hit.addEventListener("click",()=>setInfo(team,round,value));
      hit.addEventListener("keydown",e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();setInfo(team,round,value)}});
    }
  }
  setInfo(null,null);
}
function renderTable(){
  const parent=$("pgTable");parent.replaceChildren();
  const teams=chosenTeams(),rounds=chosenRounds(),def=metricDefs[state.metric];
  if(!teams.length||!rounds.length){cell("div","Pasirink komandas ir turų intervalą.",parent,{"class":"pg-no-results"});return}
  const table=cell("table",null,parent,{"aria-label":def.label+" – visų pasirinktų turų lentelė"});
  const head=cell("thead",null,table),tr=cell("tr",null,head);
  cell("th","Komanda",tr,{"scope":"col"});
  for(const r of rounds)cell("th","T"+r.roundNo,tr,{"scope":"col"});
  const body=cell("tbody",null,table);
  for(const team of teams){
    const i=state.teams.findIndex(t=>t.id===team.id);
    const row=cell("tr",null,body);
    const name=cell("td",null,row);
    const title=cell("span",null,name,{"class":"pg-rowname"});
    title.style.setProperty("--pg-team-color",colors[i%colors.length]);
    cell("span","",title,{"class":"pg-dot","aria-hidden":"true"});
    cell("span",team.team_name,title);
    for(const round of rounds)cell("td",fmt(valFor(team.id,round),def),row);
  }
}
function render(){
  if(!state.rounds.length)return;
  toggleDependentControls();rebuildTeamButtons();updateKPIs();updateArchive();
  renderChart();renderTable();
  $("pgTableLabel").textContent=metricDefs[state.metric].label;
  $("pgIntervalHint").textContent="Turai "+state.from+"–"+state.to+" · "+chosenTeams().length+" / "+state.teams.length+" komandos";
}
function downloadFile(name,type,content){
  const blob=new Blob([content],{type}),url=URL.createObjectURL(blob);
  const a=document.createElement("a");a.href=url;a.download=name;document.body.appendChild(a);a.click();a.remove();
  setTimeout(()=>URL.revokeObjectURL(url),2500);
}
function downloadCsv(){
  const def=metricDefs[state.metric],rounds=chosenRounds(),teams=chosenTeams();
  if(!rounds.length||!teams.length)return;
  const quote=str=>'"'+String(str??"").replace(/"/g,'""')+'"';
  const lines=[["Komanda","Valdytojas",...rounds.map(r=>"T"+r.roundNo)]];
  for(const t of teams)lines.push([t.team_name,t.owner_name,...rounds.map(r=>{
    const v=valFor(t.id,r);return v===null||!Number.isFinite(v)?"":Number(v.toFixed(4));
  })]);
  downloadFile("ramb-progresas-"+state.metric+"-T"+state.from+"-T"+state.to+".csv","text/csv;charset=utf-8",
    "\ufeff"+lines.map(row=>row.map(quote).join(";")).join("\r\n"));
}
function downloadSvg(){
  const el=$("pgChartSvg");if(!el)return;
  const str=new XMLSerializer().serializeToString(el);
  downloadFile("ramb-grafikas-"+state.metric+"-T"+state.from+"-T"+state.to+".svg","image/svg+xml;charset=utf-8",str);
}
function applyDataset(teams,scores){
  const known=teams.filter(t=>t&&t.id&&t.team_name).sort((a,b)=>a.team_name.localeCompare(b.team_name,"lt"));
  if(!known.length)throw new Error("Lygos komandų nepavyko rasti.");
  const oldMax=state.rounds.length?state.rounds[state.rounds.length-1].roundNo:null;
  const wasSelected=state.initialized?new Set(state.selected):null;
  state.teams=known;
  if(!state.initialized){state.selected=new Set(known.map(t=>t.id));state.initialized=true}
  else state.selected=new Set([...wasSelected].filter(id=>known.some(t=>t.id===id)));
  state.scores=scores;
  state.rounds=buildHistory(known,scores,state.window);
  if(!state.rounds.length)throw new Error("Visų komandų pilno turo duomenų dar nėra.");
  if(state.to===oldMax)state.previousLatest=oldMax;
  updateFilters();
  render();
}
async function fetchScores(){
  const sb=window.rpgSupabase;
  if(!sb){setLive("Supabase dar nepasiekiama",false);return}
  if(state.loading){state.refreshAgain=true;return}
  state.loading=true;$("pgRefresh").disabled=true;
  try{
    const [players,scores]=await Promise.all([
      sb.from("participants").select("id,team_name,owner_name,slug").order("team_name",{ascending:true}),
      sb.from("fantasy_round_scores").select("participant_id,round_no,fpts").order("round_no",{ascending:true}).range(0,999)
    ]);
    if(players.error)throw players.error;
    if(scores.error)throw scores.error;
    applyDataset(players.data||[],scores.data||[]);
    state.lastUpdated=new Date();
    setLive(state.liveReady?"LIVE · Supabase":"Supabase · atnaujinta "+state.lastUpdated.toLocaleTimeString("lt-LT",{hour:"2-digit",minute:"2-digit"}));
    $("pgError").hidden=true;
  }catch(e){
    const msg=String(e&&e.message||"Nepavyko užkrauti duomenų.");
    $("pgError").textContent="Nepavyko nuskaityti Supabase duomenų: "+msg;
    $("pgError").hidden=false;
    setLive("Duomenys nepasiekiami",false);
    console.error("Ramb progress analytics:",e);
  }finally{
    state.loading=false;$("pgRefresh").disabled=false;
    if(state.refreshAgain){state.refreshAgain=false;fetchScores()}
  }
}
let schedule=null;
function scheduleRefresh(){
  if(schedule)clearTimeout(schedule);
  schedule=setTimeout(()=>{schedule=null;fetchScores()},400);
}
function initLive(){
  const sb=window.rpgSupabase;
  if(!sb||state.subscribed||!sb.channel)return;
  state.subscribed=true;
  try{
    state.channel=sb.channel("ramb-progress-score-updates")
      .on("postgres_changes",{event:"*",schema:"public",table:"fantasy_round_scores"},scheduleRefresh)
      .subscribe(status=>{
        state.liveReady=status==="SUBSCRIBED";
        if(state.lastUpdated)setLive(state.liveReady?"LIVE · Supabase":"Supabase · tikrinama kas 60 s",true);
      });
  }catch(e){console.warn("Realtime nepasiekiamas – liko periodinis atnaujinimas.",e)}
}
function bind(){
  $("pgMetric").addEventListener("change",e=>{state.metric=e.target.value;render()});
  $("pgFrom").addEventListener("change",e=>{state.from=number(e.target.value);if(state.from>state.to){state.to=state.from;$("pgTo").value=String(state.to)}render()});
  $("pgTo").addEventListener("change",e=>{state.to=number(e.target.value);if(state.to<state.from){state.from=state.to;$("pgFrom").value=String(state.from)}render()});
  $("pgWindow").addEventListener("change",e=>{state.window=number(e.target.value)||3;state.rounds=buildHistory(state.teams,state.scores,state.window);render()});
  $("pgRival").addEventListener("change",e=>{state.rival=e.target.value;render()});
  $("pgTeams").addEventListener("click",e=>{
    const btn=e.target.closest("[data-pg-team]");if(!btn)return;
    if(state.selected.has(btn.dataset.pgTeam))state.selected.delete(btn.dataset.pgTeam);
    else state.selected.add(btn.dataset.pgTeam);
    render();
  });
  root.querySelectorAll("[data-pg-preset]").forEach(btn=>btn.addEventListener("click",()=>{state.metric=btn.dataset.pgPreset;render()}));
  $("pgSelectAll").addEventListener("click",()=>{state.selected=new Set(state.teams.map(t=>t.id));render()});
  $("pgSelectNone").addEventListener("click",()=>{state.selected.clear();render()});
  $("pgSelectTop").addEventListener("click",()=>{
    const latest=state.rounds[state.rounds.length-1];
    state.selected=new Set(state.teams.filter(t=>latest.points.get(t.id)?.rank<=3).map(t=>t.id));render();
  });
  $("pgRefresh").addEventListener("click",fetchScores);
  $("pgExportCsv").addEventListener("click",downloadCsv);
  $("pgExportSvg").addEventListener("click",downloadSvg);
  const nav=document.querySelector("#nav a[href='#progress']");
  if(nav)nav.addEventListener("click",()=>{if(!state.lastUpdated||Date.now()-state.lastUpdated.getTime()>8000)fetchScores()});
  document.addEventListener("visibilitychange",()=>{
    if(!document.hidden&&root.closest(".section.active"))fetchScores();
  });
  setInterval(()=>{if(!document.hidden&&root.closest(".section.active"))fetchScores()},60000);
}
bind();
let retries=0;
(function connect(){
  if(window.rpgSupabase){initLive();fetchScores();return}
  if(++retries>50){setLive("Nepavyko prisijungti prie Supabase",false);return}
  setTimeout(connect,100);
})();
})();

/* Verified global Draft history only; never substitute incomplete RAMB samples. */
(function mountEfficiency(model){
  "use strict";
  const root=document.getElementById("progressAnalytics");
  if(!root||document.getElementById("rambEfficiency"))return;
  const panel=document.createElement("section");panel.id="rambEfficiency";panel.setAttribute("aria-label","Komandos potencialo išnaudojimas");
  panel.innerHTML=`<style>
  #rambEfficiency{margin-top:24px;padding-top:20px;border-top:1px solid rgba(220,190,130,.32);min-width:0}
  #rambEfficiency .ef-head{display:flex;justify-content:space-between;align-items:flex-start;gap:12px;flex-wrap:wrap}
  #rambEfficiency .ef-title{font-size:clamp(19px,3vw,26px);font-weight:800;color:#f4d18e;margin:5px 0}
  #rambEfficiency .ef-muted{font-size:12px;line-height:1.55;color:#b8b2a7;margin:6px 0}
  #rambEfficiency .ef-filters{display:flex;flex-wrap:wrap;gap:12px;margin:16px 0}
  #rambEfficiency label{display:flex;flex-direction:column;gap:5px;flex:1;min-width:135px;font-size:12px;color:#d9c9a9}
  #rambEfficiency select,#rambEfficiency button{background:#101820;border:1px solid #625641;color:#f5e6ca;border-radius:8px;padding:10px;font:inherit}
  #rambEfficiency select{width:100%;box-sizing:border-box;font-size:15px}
  #rambEfficiency button{cursor:pointer}
  #rambEfficiency .ef-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px}
  #rambEfficiency .ef-card{background:rgba(13,20,27,.85);border:1px solid #514738;border-radius:10px;padding:13px;min-width:0}
  #rambEfficiency .ef-card b{display:block;color:#e5d6b7;font-size:13px}
  #rambEfficiency .ef-number{display:block;font-size:clamp(20px,4vw,32px);font-weight:800;margin:8px 0;font-variant-numeric:tabular-nums}
  #rambEfficiency .ef-scroll{overflow-x:auto;margin-top:12px}
  #rambEfficiency table{width:100%;border-collapse:collapse;font-size:13px;white-space:nowrap}
  #rambEfficiency th,#rambEfficiency td{padding:9px;text-align:right;border-bottom:1px solid rgba(220,190,130,.16)}
  #rambEfficiency th:first-child,#rambEfficiency td:first-child{text-align:left}
  #rambEfficiency tr.ef-selected{background:rgba(244,191,98,.12)}
  #rambEfficiency details{border:1px solid #514738;border-radius:8px;padding:12px;margin-top:12px}
  #rambEfficiency summary{cursor:pointer;color:#f4d18e;font-weight:700}
  #rambEfficiency .ef-error{color:#f3a5a5}
  @media(max-width:600px){#rambEfficiency .ef-grid{grid-template-columns:1fr}}
  </style>
  <div class="ef-head"><div><div class="pg-eyebrow">✦ FANTASY ANALITIKA</div><div class="ef-title">Komandos potencialo išnaudojimas</div><p class="ef-muted">100 % – teorinis komandos potencialas pagal žaidėjų vidurkius iki pasirinkto turo. Šeši geriausi vidurkiai įskaitomi visu svoriu, kapitonas ×2, likę keturi ×0,5.</p></div><button id="efRefresh" type="button">Atnaujinti</button></div>
  <div class="ef-filters"><label>KOMANDA<select id="efTeam" aria-label="Komanda"></select></label><label>TURAS<select id="efRound" aria-label="Turas"></select></label></div>
  <p id="efStatus" class="ef-muted" role="status">Jungiamasi prie Supabase…</p>
  <div class="ef-card" style="margin:12px 0"><b>DUOMENŲ ŠALTINIS · BASKETNEWS DRAFT (modern)</b><p class="ef-muted">Vidurkiai iš nepriklausomo visų žaidėjų turo eksporto, įskaitant istoriją iki įsigijimo RAMB komandoje ir keičiant Eurolygos klubą. Nesužaisti turai į vidurkį neįtraukiami. Jei ankstesnių rungtynių nėra arba istorija nepatvirtinta, rodiklis nerodomas.</p></div>
  <aside class="ef-card" style="border-color:#a88b58;margin:12px 0" aria-label="Statistikos apribojimai"><b>SVARBU · TRAUMOS NEĮVERTINTOS</b><p class="ef-muted">Prieš turo pradžią buvę žaidėjų traumų ir „Out“ / „Uncertain“ statusai skaičiavimuose nevertinami, nes neturime patikimos jų istorinės informacijos. Optimal Lineup naudoja ankstesnių sužaistų turų vidurkius ir traumuotam žaidėjui automatiškai nepriskiria 0 FPTS. Nežaidusio aktyvios sudėties žaidėjo faktinis indėlis yra 0 FPTS. Todėl traumos gali sumažinti Coach Efficiency ir Player Performance; Coach Efficiency nėra vien trenerio sprendimų kokybės matas.</p></aside>
  <div id="efBody" aria-live="polite"></div>
  <p class="ef-muted">Coach Efficiency = faktiniai komandos turo FPTS (be specialių kortelių bonusų) / Optimal Lineup prognozė × 100 %. Player Performance = (visų 10 žaidėjų faktinių Draft FPTS suma − jų ankstesnių vidurkių suma) / vidurkių suma × 100 %. Player Performance 0 % reiškia lūkesčių atitikimą; kapitono ir suolo daugikliai netaikomi. Coach Efficiency gali viršyti 100 %.</p>
  <p class="ef-muted">Metodika: 5 pagrindiniai (100 %, kapitonas visada ×2), šeštasis 100 %, kiti keturi 50 %. Triple Captain ir Bench Boost daugikliai pašalinami prieš skaičiuojant; Bench Boost ture šeštasis standartizuojamas pagal didžiausią ankstesnį suolo vidurkį. Iš 10 dokumentuotų aktyvių pasirinkto turo žaidėjų atrenkami šeši didžiausi ankstesnių turų vidurkiai, neatsižvelgiant į pozicijas. Didžiausias vidurkis dauginamas iš 2, kiti penki – iš 1, likę keturi – iš 0,5. Ankstesni daugikliai pašalinami. Vidurkiui reikia patikrinto kiekvieno ankstesnio turo įrašo: sužaistos rungtynės arba patvirtinta, kad žaidėjas nežaidė. Vidurkis skaičiuojamas iš sužaistų turų, be einamojo turo. Trūkstami rezultatai ir pozicijos vidurkiai nenaudojami. Nežinomi suolo koeficientai vertinami pagal 100 % šeštojo žaidėjo taisyklę, kiti – 50 %. „Inactive“ neįtraukiami, nes jų istorija nepilna. Coach Efficiency naudoja oficialų turo rezultatą, o specialių kortelių turuose – patikimai standartizuotą rezultatą. Player Performance naudoja nepriklausomo Draft eksporto einamojo turo FPTS be daugiklių; nežaidusio žaidėjo faktinis indėlis 0, jo ankstesnis vidurkis lieka lūkesčiuose. Trūkstant einamojo turo įrašo, Player Performance nerodomas. Optimal Lineup ir abu procentai skaičiuojami tik turint visų 10 žaidėjų patvirtintus ankstesnius vidurkius. Naujam žaidėjui dirbtinis vidurkis nepriskiriamas. </p>`;
  root.appendChild(panel);
  const $=id=>panel.querySelector("#"+id), teamSel=$("efTeam"), roundSel=$("efRound"), body=$("efBody"),status=$("efStatus");
  let teams=[], rows=[], busy=false, latest=null;
  const fmt=v=>v==null||!Number.isFinite(v)?"—":v.toLocaleString("lt-LT",{minimumFractionDigits:2,maximumFractionDigits:2});
  const pct=v=>v==null?"—":fmt(v)+" %";
  const signed=v=>v==null||!Number.isFinite(v)?"—":(v>0?"+":"")+fmt(v);
  const deltaPct=v=>v==null?"—":signed(v)+" %";
  function el(tag,txt,parent,cls){const node=document.createElement(tag);if(txt!=null)node.textContent=txt;if(cls)node.className=cls;if(parent)parent.appendChild(node);return node;}
  function table(parent,headers,entries){const scroll=el("div",null,parent,"ef-scroll"), tab=el("table",null,scroll), head=el("tr",null,el("thead",null,tab));headers.forEach(h=>el("th",h,head).scope="col");const tbody=el("tbody",null,tab);for(const entry of entries){const tr=el("tr",null,tbody,entry.selected?"ef-selected":"");for(const v of entry.cells)el("td",v,tr);}}
  function metric(parent,title,v,description,deviation=false){const card=el("div",null,parent,"ef-card");el("b",title,card);const num=el("strong",deviation?deltaPct(v):pct(v),card,"ef-number");const benchmark=deviation?0:100;num.style.color=v==null?"#b8b2a7":v>=benchmark?"#8bd3a0":v>=benchmark-10?"#f4d18e":"#efab80";el("div",description,card,"ef-muted");}
  function summarizeRounds(rows){
  const valid=rows.filter(x=>!x.error);
  const mean=key=>{const values=valid.map(x=>x[key]).filter(Number.isFinite);return {value:values.length?values.reduce((s,v)=>s+v,0)/values.length:null,count:values.length};};
  const comparable=valid.filter(x=>Number.isFinite(x.coachEfficiency));
  const performances=valid.filter(x=>Number.isFinite(x.playerPerformance));
  const paired=(list,key)=>list.length?list.reduce((s,x)=>s+x[key],0)/list.length:null;
  return {total:rows.length,optimal:mean("maximum"),coach:mean("coachEfficiency"),player:mean("playerPerformance"),coachActual:paired(comparable,"coachActual"),coachOptimal:paired(comparable,"maximum"),coachGap:paired(comparable,"coachGap"),playerActual:paired(performances,"playerActual"),playerExpected:paired(performances,"playerExpected"),playerDelta:paired(performances,"playerDelta")};
}
  function renderAll(t){
    const selected=rows.filter(x=>x.team===t).sort((a,b)=>a.round-b.round);
    if(!selected.length){el("p","Nėra komandos duomenų.",body,"ef-muted");return;}
    const s=summarizeRounds(selected),first=selected[0].round,last=selected[selected.length-1].round;
    const coverage=m=>m.count+"/"+s.total+" turų";
    el("p","Visi turai · "+first+"–"+last+" · aritmetinis turų rodiklių vidurkis. Kiekvienas turas turi vienodą svorį; trūkstamos reikšmės praleidžiamos, o ne pakeičiamos nuliais.",body,"ef-muted");
    const grid=el("div",null,body,"ef-grid");
    const optimal=el("div",null,grid,"ef-card");el("b","Optimal Lineup · vidurkis",optimal);el("strong",fmt(s.optimal.value)+" FPTS",optimal,"ef-number");el("div",coverage(s.optimal)+" · teorinis potencialas per turą (100 %)",optimal,"ef-muted");
    metric(grid,"Coach Efficiency · vidurkis",s.coach.value,coverage(s.coach)+" · vid. faktas "+fmt(s.coachActual)+" FPTS");
    metric(grid,"Player Performance · vidurkis",s.player.value,coverage(s.player)+" · vid. nukrypimas "+signed(s.playerDelta)+" FPTS",true);
    table(body,["Vidutiniai turo taškai","FPTS"],[{cells:["Optimal Lineup",fmt(s.optimal.value)]},{cells:["Faktas be specialių bonusų (Coach turai)",fmt(s.coachActual)]},{cells:["Optimal Lineup (tie patys Coach turai)",fmt(s.coachOptimal)]},{cells:["Faktas − teorinis potencialas (Coach turai)",signed(s.coachGap)]},{cells:["10 žaidėjų vidurkių suma (Player turai)",fmt(s.playerExpected)]},{cells:["10 žaidėjų faktinių FPTS suma (Player turai)",fmt(s.playerActual)]},{cells:["Vid. žaidėjų nukrypimas (Player turai)",signed(s.playerDelta)]}]);
    const compare=el("details",null,body);compare.open=true;el("summary","Visos komandos · sezono vidurkiai",compare);
    const summaries=teams.map(team=>({team,...summarizeRounds(rows.filter(x=>x.team===team.id))})).sort((a,b)=>(b.coach.value??-Infinity)-(a.coach.value??-Infinity)||a.team.team_name.localeCompare(b.team.team_name,"lt"));
    table(compare,["Komanda","Vid. optimalus FPTS","Turai","Vid. Coach %","Turai","Vid. Player Δ FPTS","Vid. Player Δ %","Turai"],summaries.map(x=>({selected:x.team.id===t,cells:[x.team.team_name,fmt(x.optimal.value),x.optimal.count+"/"+x.total,pct(x.coach.value),x.coach.count+"/"+x.total,signed(x.playerDelta),deltaPct(x.player.value),x.player.count+"/"+x.total]})));
    const details=el("details",null,body);el("summary","Pasirinktos komandos visų turų rodikliai",details);
    table(details,["Turas","Optimal Lineup","Faktas (stand.)","Coach %","Player Δ FPTS","Player Δ %"],selected.map(x=>({cells:[String(x.round),fmt(x.maximum),fmt(x.coachActual),pct(x.coachEfficiency),signed(x.playerDelta),deltaPct(x.playerPerformance)]})));
  }
  function render(){
    body.replaceChildren();
    const t=teamSel.value;
    if(roundSel.value==="all"){renderAll(t);return;}
    const round=Number(roundSel.value);
    const row=rows.find(x=>x.round===round&&x.team===t);
    if(!row){el("p","Nėra pasirinkto turo duomenų.",body,"ef-muted");return;}
    if(row.error){el("p",row.error,body,"ef-error");return;}
    el("p",`${round} turas · prognozė iš 1–${round-1} turų · ${row.special?"Specialios kortelės bonusas pašalintas · ":""}${row.lineup.filter(x=>x.covered===round-1).length}/10 žaidėjų turi pilną istoriją · ${row.verifiedCount}/10 turi vidurkį`,body,"ef-muted");
    const grid=el("div",null,body,"ef-grid");
    metric(grid,"Optimal Lineup",row.maximum>0?100:null,row.best?fmt(row.maximum)+" FPTS · "+row.best.cap.player_name+" ×2":"Trūksta patikrintos istorijos");
    metric(grid,"Coach Efficiency",row.coachEfficiency,row.coachEfficiency===null?"Nepatvirtinta":fmt(row.coachActual)+" / "+fmt(row.maximum)+" FPTS");
    metric(grid,"Player Performance",row.playerPerformance,row.playerPerformance===null?"Nepatvirtinta":signed(row.playerDelta)+" FPTS · "+fmt(row.playerActual)+" / "+fmt(row.playerExpected)+" FPTS be daugiklių",true);
    table(body,["Turo taškai","FPTS"],[{cells:["Optimal Lineup · teorinė prognozė (100 %)",fmt(row.maximum)]},{cells:["Faktiškai surinkta (Coach Efficiency; be specialių bonusų)",fmt(row.coachActual)]},{cells:["Faktas − teorinis potencialas",signed(row.coachGap)]},{cells:["Faktiškai surinkta (oficialiai)",fmt(row.actual)]},{cells:["10 žaidėjų vidurkių suma (be daugiklių)",fmt(row.playerExpected)]},{cells:["10 žaidėjų faktinių FPTS suma (be daugiklių)",fmt(row.playerActual)]},{cells:["Žaidėjų bendras nukrypimas nuo vidurkių",signed(row.playerDelta)]}]);
    el("p","Faktinis kapitonas: "+row.actualCaptain.player_name+" ×2 · Optimalus kapitonas: "+(row.best?row.best.cap.player_name+" ×2 (vid. "+fmt(row.best.cap.avg)+" FPTS)":"nepatvirtintas"),body,"ef-muted");
    if(row.boostSixth)el("p","Bench Boost normalizuotas: šeštasis pagal ankstesnį vidurkį – "+row.boostSixth+".",body,"ef-muted");
    if(row.lineup.some(x=>x.covered===round-1&&x.samples===0))el("p","Kai kurie žaidėjai iki šio turo dar nebuvo žaidę: "+row.lineup.filter(x=>x.covered===round-1&&x.samples===0).map(x=>x.player_name).join(", ")+". Jiems vidurkis nepriskiriamas.",body,"ef-muted");
    if(row.inferred||row.ambiguous||row.unknownNonzero)el("p","Suolo koeficientai: "+(row.inferred?"100 % pozicija atkurta pagal vienintelį nepažymėtą žaidėją: "+row.inferred+". ":"")+(row.ambiguous||row.unknownNonzero?"Ne visi suolo koeficientai patvirtinti; specialių bonusų normalizavimui gali trūkti duomenų. Player Performance nuo šių koeficientų nepriklauso.":""),body,"ef-muted");
    if(Math.abs(row.actual-row.individualSum)>0.001)el("p","Pastaba: individualių įrašų suma ("+fmt(row.individualSum)+") skiriasi nuo oficialaus rezultato. Coach Efficiency įprastame ture naudoja oficialų rezultatą; Player Performance remiasi nepriklausomu Draft eksportu.",body,"ef-muted");
    const details=el("details",null,body);el("summary","Sudėtis ir patikrintos Draft istorijos aprėptis",details);
    const bestWeights=new Map();if(row.best){for(const x of row.best.start)bestWeights.set(x.player_name+"|"+x.euroleague_team,x===row.best.cap?2:1);for(const x of row.best.other)bestWeights.set(x.player_name+"|"+x.euroleague_team,.5);}
    table(details,["Žaidėjas","Poz.","Patikrinti turai","Sužaista","Draft vid. FPTS","Turo Draft FPTS","Nukrypimas (FPTS)","Pasirinktas %","Optimalus %"],row.lineup.slice().sort((a,b)=>(b.avg??-Infinity)-(a.avg??-Infinity)||a.player_name.localeCompare(b.player_name)).map(x=>({cells:[x.player_name+" ("+x.euroleague_team+")",x.player_position,x.covered+"/"+(round-1),String(x.samples),fmt(x.avg),fmt(x.draftActual),signed(x.avg===null||x.draftActual===null?null:x.draftActual-x.avg),x===row.actualCaptain?"×2 (C)":x.weight===null?"—":String(x.weight*100)+" %",!row.best?"—":x===row.best.cap?"×2 (C)":String(bestWeights.get(x.player_name+"|"+x.euroleague_team)*100)+" %"]})));
    const compare=el("details",null,body);compare.open=true;el("summary","Visos komandos · "+round+" turas (nepatvirtinti rodikliai – brūkšnys)",compare);
    table(compare,["Komanda","Faktas (stand.)","Optimal Lineup","Faktas − optimalus","Coach %","Player Δ FPTS","Player Δ %"],rows.filter(x=>x.round===round).sort((a,b)=>(b.coachEfficiency??-Infinity)-(a.coachEfficiency??-Infinity)).map(x=>({selected:x.team===t,cells:[teams.find(t=>t.id===x.team)?.team_name||"—",fmt(x.coachActual),fmt(x.maximum),signed(x.coachGap),pct(x.coachEfficiency),signed(x.playerDelta),deltaPct(x.playerPerformance)]})));
  }
  async function pages(make){
    const all=[];for(let from=0;;from+=500){const r=await make().range(from,from+499);if(r.error)throw r.error;const page=r.data||[];all.push(...page);if(page.length<500)return all;}
  }
  async function refresh(){
    if(busy)return;const sb=window.rpgSupabase;if(!sb){status.textContent="Supabase ryšys dar nepasiekiamas.";return;}
    busy=true;$("efRefresh").disabled=true;status.textContent="Skaičiuojama iš ankstesnių turų…";
    try{
      const [tr,scores,players]=await Promise.all([sb.from("participants").select("id,team_name").order("team_name"),pages(()=>sb.from("fantasy_round_scores").select("participant_id,round_no,fpts").order("round_no").order("participant_id")),pages(()=>sb.from("fantasy_player_round_scores").select("participant_id,round_no,player_name,euroleague_team,player_position,roster_status,fpts,captain_multiplier,bench_pct,counts_toward_team_total").eq("counts_toward_team_total",true).order("round_no").order("participant_id").order("player_name"))]);
      if(tr.error)throw tr.error;teams=tr.data||[];if(!teams.length)throw Error("Nėra komandų.");
      const draft=await pages(()=>sb.from("fantasy_draft_player_rounds").select("round_no,player_name,full_name,euroleague_team,fpts,played").eq("season","2026-27").order("round_no").order("player_name").order("euroleague_team"));
      rows=model(teams,scores,players,draft);
      const rounds=[...new Set(rows.map(x=>x.round))].sort((a,b)=>b-a), oldSelection=roundSel.value,oldRound=Number(oldSelection),oldTeam=teamSel.value;
      if(!rounds.length)throw Error("Nėra užbaigtų turų nuo 3 turo.");
      teamSel.replaceChildren();roundSel.replaceChildren();
      for(const t of teams){const o=el("option",t.team_name,teamSel);o.value=t.id;}
      const allOption=el("option","Visi turai · vidurkiai",roundSel);allOption.value="all";
      for(const r of rounds){const o=el("option",r+" turas",roundSel);o.value=String(r);}
      teamSel.value=teams.some(x=>x.id===oldTeam)?oldTeam:(teams.find(x=>x.team_name==="JėzausAšara")||teams[0]).id;
      roundSel.value=oldSelection==="all"?"all":String(oldRound&&oldRound!==latest&&rounds.includes(oldRound)?oldRound:rounds[0]);latest=rounds[0];
      status.textContent=`Supabase · ${teams.length} komandos · ${rounds.length} turų · ${draft.length} patikrintų Draft žaidėjo–turo įrašų · atnaujinta ${new Date().toLocaleTimeString("lt-LT",{hour:"2-digit",minute:"2-digit"})}`;
      render();
    }catch(e){status.textContent="Nepavyko gauti efektyvumo statistikos: "+String(e.message||e);body.replaceChildren();}
    finally{busy=false;$("efRefresh").disabled=false;}
  }
  teamSel.addEventListener("change",render);roundSel.addEventListener("change",render);$("efRefresh").addEventListener("click",refresh);
  const nav=document.querySelector("#nav a[href='#progress']");if(nav)nav.addEventListener("click",refresh);
  setInterval(()=>{if(!document.hidden&&root.closest(".section.active"))refresh();},60000);
  let tries=0;(function connect(){if(window.rpgSupabase){refresh();return;}if(++tries<100)setTimeout(connect,100);else status.textContent="Nepavyko prisijungti prie Supabase."})();
})(function efficiencyModel(teams,scores,raw,draft){
  const n=x=>Number(x),mean=a=>a.length?a.reduce((s,v)=>s+v,0)/a.length:null;
  const key=x=>x.player_name+"|"+String(x.euroleague_team).replace(/Ž/g,"Z");
  const groups=new Map(),verified=new Map(),out=[];
  const norm=s=>String(s??"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[^a-z0-9]/g,"");
  const club=s=>String(s??"").replace(/Ž/g,"Z");
  const aliases=new Map();
  for(const x of draft||[]){
    if(!Number.isInteger(n(x.round_no))||n(x.round_no)<1||x.fpts===null||!Number.isFinite(n(x.fpts))||typeof x.played!=="boolean"||!x.full_name)continue;
    const k=x.full_name, a=norm(x.player_name);
    if(!aliases.has(a))aliases.set(a,new Set());
    aliases.get(a).add(k);
    if(!verified.has(k))verified.set(k,new Map());
    verified.get(k).set(n(x.round_no),{fpts:n(x.fpts),played:x.played,club:club(x.euroleague_team)});
  }
  function historyFor(x){
    const candidates=[...(aliases.get(norm(x.player_name))||[])];
    if(candidates.length===1)return verified.get(candidates[0]);
    const round=n(x.round_no), team=club(x.euroleague_team);
    const exact=candidates.filter(k=>verified.get(k).get(round)?.club===team);
    if(exact.length===1)return verified.get(exact[0]);
    // Current screenshot supplies the club. Until the new Draft export arrives, match a unique preceding-round club only if none of the aliases have current-round records.
    if(candidates.every(k=>!verified.get(k).has(round))){const prior=candidates.filter(k=>verified.get(k).get(round-1)?.club===team);if(prior.length===1)return verified.get(prior[0]);}
    return null;
  }
  for(const x of raw){
    if(!x.counts_toward_team_total||!["starter","bench"].includes(x.roster_status)||x.fpts===null)continue;
    const k=x.round_no+"|"+x.participant_id;
    if(!groups.has(k))groups.set(k,[]);
    groups.get(k).push({...x,round_no:n(x.round_no),fpts:n(x.fpts)});
  }
  const scoreMap=new Map(scores.map(x=>[x.round_no+"|"+x.participant_id,n(x.fpts)]));
  const rounds=[...new Set(scores.map(x=>n(x.round_no)))].filter(Number.isInteger).sort((a,b)=>a-b);
  function prepare(roster){
    const bench=roster.filter(x=>x.roster_status==="bench");
    const full=bench.filter(x=>n(x.bench_pct)===100);
    const unknown=bench.filter(x=>x.bench_pct==null).sort((a,b)=>key(a).localeCompare(key(b)));
    const inferred=full.length===0&&unknown.length===1?unknown[0]:null;
    const boost=bench.length===5&&full.length===5;
    return {boost,ambiguous:full.length===0&&unknown.length!==1||full.length>1&&!boost,
      inferred:inferred?inferred.player_name:null,
      unknownNonzero:unknown.some(x=>x.fpts!==0&&x!==inferred&&(()=>{const h=historyFor(x),a=h?.get(n(x.round_no));return !a||Math.abs(x.fpts-a.fpts*0.5)>0.001;})()),
      rows:roster.map(x=>{const recordedWeight=x.roster_status==="starter"?Math.max(1,n(x.captain_multiplier)||1):boost||n(x.bench_pct)===100||x===inferred?1:0.5;
      return {...x,recordedWeight,rawFpts:x.fpts/recordedWeight};})};
  }
  const byAvg=(a,b)=>(b.avg??-Infinity)-(a.avg??-Infinity)||key(a).localeCompare(key(b));
  function optimize(lineup){
    if(lineup.length!==10||lineup.some(x=>x.avg===null||!Number.isFinite(x.avg)))return {maximum:null,best:null};
    const ranked=lineup.slice().sort(byAvg);
    const start=ranked.slice(0,6),other=ranked.slice(6),cap=start[0];
    const maximum=ranked.reduce((sum,x,i)=>sum+x.avg*(i===0?2:i<6?1:.5),0);
    return {maximum,best:{start,other,cap}};
  }
  for(const round of rounds){
    if(round<3||!teams.every(t=>scoreMap.has(round+"|"+t.id)))continue;
    for(const t of teams){
      const roster=groups.get(round+"|"+t.id)||[],prep=prepare(roster),active=prep.rows;
      const actual=scoreMap.get(round+"|"+t.id),row={team:t.id,round,actual,error:null};
      if(active.length!==10||active.filter(x=>x.roster_status==="starter").length!==5||active.filter(x=>x.roster_status==="bench").length!==5){
        row.error="Trūksta 10 žaidėjų sudėties duomenų.";out.push(row);continue;
      }
      const lineup=active.map(x=>{
        const h=historyFor(x);
        const prior=[];
        for(let r=1;r<round;r++)if(h?.has(r))prior.push(h.get(r));
        const played=prior.filter(y=>y.played).map(y=>y.fpts);
        const current=h?.get(round);
        return {...x,avg:prior.length===round-1?mean(played):null,covered:prior.length,samples:played.length,draftActual:current?current.fpts:null};
      });
      const actualCaptain=lineup.find(x=>x.roster_status==="starter"&&n(x.captain_multiplier)>=2);
      const allVerified=lineup.every(x=>x.avg!==null);
      const bench=lineup.filter(x=>x.roster_status==="bench");
      const boostSixth=prep.boost&&bench.every(x=>x.avg!==null)?bench.slice().sort(byAvg)[0]:null;
      for(const x of lineup)x.weight=x.roster_status==="starter"?(x===actualCaptain?2:1):prep.boost?(boostSixth?(x===boostSixth?1:0.5):null):prep.ambiguous?null:x.recordedWeight;
      const {maximum,best}=optimize(lineup);
      const individualSum=lineup.reduce((s,x)=>s+x.fpts,0);
      const standard=lineup.some(x=>x.weight===null)?null:lineup.reduce((s,x)=>s+x.rawFpts*x.weight,0);
      const weightsReliable=!!actualCaptain&&!prep.ambiguous&&!prep.unknownNonzero&&lineup.every(x=>x.weight!==null);
      const chosen=allVerified&&weightsReliable?lineup.reduce((s,x)=>s+x.avg*x.weight,0):null;
      const special=prep.boost||lineup.some(x=>n(x.captain_multiplier)>2);
      const pct=(a,b)=>a!=null&&b!=null&&b>0?100*a/b:null;
      const reliable=weightsReliable&&Math.abs(actual-individualSum)<0.001;
      const coachActual=special?(reliable?standard:null):actual;
      const playerExpected=allVerified?lineup.reduce((s,x)=>s+x.avg,0):null;
      const playerActual=lineup.every(x=>x.draftActual!==null)?lineup.reduce((s,x)=>s+x.draftActual,0):null;
      const playerDelta=playerExpected!==null&&playerActual!==null?playerActual-playerExpected:null;
      const playerPerformance=pct(playerDelta,playerExpected);
      if(!actualCaptain){
        row.error="Nepavyko patikimai atkurti leistinos sudėties.";
      }else Object.assign(row,{chosen,maximum,standard,coachActual,coachGap:maximum!==null&&coachActual!==null?coachActual-maximum:null,coachEfficiency:pct(coachActual,maximum),playerExpected,playerActual,playerDelta,playerPerformance,lineup,best,actualCaptain,boost:prep.boost,boostSixth:boostSixth?.player_name??null,special,inferred:prep.inferred,ambiguous:prep.ambiguous,unknownNonzero:prep.unknownNonzero,allVerified,verifiedCount:lineup.filter(x=>x.avg!==null).length,individualSum,reliable});
      out.push(row);
    }
  }
  return out;
});
