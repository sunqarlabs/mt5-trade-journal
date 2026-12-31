"use strict";
const $ = id => document.getElementById(id);
const J = Journal;
const fmt = n => n.toLocaleString("ru-RU",{minimumFractionDigits:2,maximumFractionDigits:6});
const pct = n => n.toLocaleString("ru-RU",{maximumFractionDigits:2})+" %";
const color = n => n > 0 ? "pos" : n < 0 ? "neg" : "";
const keys = Object.keys(J.fields);
let current, draft, parsed, pending, page, trades, curve, requestId=0;
function message(id, text="") {
  $(id).textContent = text;
  $(id).hidden = !text;
}
function table(id, headers, rows) {
  const el = $(id);
  el.replaceChildren();
  [headers,...rows].forEach((values,i) => {
    const row = el.insertRow();
    for (const value of values) {
      const cell = document.createElement(i ? "td" : "th");
      cell.textContent = value;
      row.append(cell);
    }
  });
}
function inspect() {
  pending = null;
  $("apply").disabled = true;
  try {
    const map = Object.fromEntries(keys.map(k=>[k,Number($("map-"+k).value)]));
    const {groups,errors} = J.convert(parsed,map);
    const count = parsed.rows.length-errors.length;
    const notes = warnings(map,groups);
    if (errors.length) notes.unshift("Исключено строк: "+errors.length, ...errors.slice(0,5));
    message("issues", notes.join("\n"));
    $("apply").textContent = errors.length ? "Продолжить без ошибочных строк ("+count+")" : "Показать отчёт ("+count+")";
    if (!count) return;
    for (const list of groups.values()) J.stats(list);
    pending = {...draft,map,groups,errors,sep:parsed.sep};
    $("apply").disabled = false;
  } catch(e) { message("issues",e.message); }
}
function warnings(map,groups) {
  const notes = [];
  if (groups.size > 1) notes.push("Несколько валют. Отчёты разделены, выберите валюту для просмотра.");
  if (groups.has(J.unknown)) notes.push("Строки без валюты считаются одной группой. Убедитесь, что валюта счёта у них одна.");
  if (map.time < 0) notes.push("Время закрытия не выбрано. Кривая и просадка зависят от порядка строк CSV.");
  for (const k of ["commission","swap"]) if (map[k]<0) notes.push(J.fields[k][0]+" — принято за 0.");
  return notes;
}
function preview(sep, saved) {
  $("preview").replaceChildren();
  $("mapping").replaceChildren();
  $("apply").disabled = true;
  pending = null;
  $("previewInfo").textContent = draft.name;
  try {
    parsed = J.parse(draft.text,sep);
    $("sep").value = parsed.sep;
    $("previewInfo").textContent += " · Строк данных: "+parsed.rows.length+" · Первые строки";
    table("preview",parsed.headers,parsed.rows.slice(0,5).map(r=>r.cells));
    const map = saved || J.suggest(parsed.headers);
    for (const key of keys) {
      const label = document.createElement("label");
      label.textContent = J.fields[key][0]+(key==="profit"?" *":"");
      const select = document.createElement("select");
      select.id = "map-"+key;
      select.add(new Option("Не выбрано","-1"));
      parsed.headers.forEach((h,i)=>select.add(new Option((i+1)+" · "+h,i)));
      select.value = map[key];
      select.onchange = inspect;
      label.append(select);
      $("mapping").append(label);
    }
    inspect();
  } catch(e) { message("issues",e.message); }
}
function openImport(data) {
  message("error");
  draft = data;
  $("source").textContent = draft.name;
  $("source").className = "";
  $("settings").hidden = $("report").hidden = true;
  $("importer").hidden = false;
  preview(data.sep,data.map);
}
function show(data) {
  current = data;
  draft = pending = parsed = null;
  $("importer").hidden = true;
  $("settings").hidden = $("report").hidden = false;
  $("source").textContent = data.name;
  $("source").className = data.demo ? "demo" : "";
  $("example").hidden = !!data.demo;
  $("currency").replaceChildren();
  for (const code of data.groups.keys()) $("currency").add(new Option(code,code));
  const notes = warnings(data.map,data.groups);
  if (data.errors.length) notes.unshift("Исключено строк: "+data.errors.length+". Причины доступны в «Колонки CSV».");
  message("warning",notes.join("\n"));
  changeGroup();
}
function demo() {
  requestId++;
  openImport({name:"Синтетический пример",text:exampleCSV,demo:true});
  if (pending) show(pending);
}
$("upload").onclick = ()=>$("file").click();
$("file").onchange = async e=>{
  const file = e.target.files[0];
  if (!file) return;
  e.target.value = "";
  const id = ++requestId;
  try {
    if (file.size > 5*1024*1024) throw Error("Файл больше 5 МБ.");
    const text = await file.text();
    if (id===requestId) openImport({text,name:file.name});
  } catch(err) { if(id===requestId) message("error",err.message); }
};
$("settings").onclick = ()=>openImport(current);
$("example").onclick = demo;
$("sep").onchange = ()=>preview($("sep").value);
$("apply").onclick = ()=>{ if (pending) show(pending); };
$("cancel").onclick = ()=>{
  requestId++;
  message("error");
  $("importer").hidden = true;
  $("settings").hidden = $("report").hidden = false;
  $("source").textContent = current.name;
  $("source").className = current.demo?"demo":"";
  draft = pending = parsed = null;
  draw();
};
function changeGroup() {
  page = 0;
  trades = current.groups.get($("currency").value);
  $("balance").value = "";
  render();
  historyPage();
}
$("currency").onchange = changeGroup;
$("balance").oninput = render;
function render() {
  let s;
  message("balanceError");
  try {
    const raw = $("balance").value.trim();
    s = J.stats(trades,raw ? J.amount(raw) : null);
  } catch(e) {
    message("balanceError","Начальный баланс — "+e.message+" Процент не рассчитан.");
    s = J.stats(trades);
  }
  const unit = $("currency").value;
  $("unit").textContent = unit;
  $("cards").replaceChildren();
  for (const [title,value,subtitle,cls] of [
    ["Сделки",s.count,"Закрытые позиции"],
    ["Валовая прибыль",fmt(s.gross),unit+" · до расходов"],
    ["Чистая прибыль",fmt(s.net),unit+" · с расходами",color(s.net)],
    ["Прибыльные",pct(s.rate),s.wins+" из "+s.count+" сделок"],
    ["Макс. просадка",fmt(s.drawdown),unit+" · "+(s.percent===null?"% без баланса недоступен":pct(s.percent)),s.drawdown?"neg":""]
  ]) {
    const card = document.createElement("article");
    const number = document.createElement("strong"), small = document.createElement("small");
    number.className = cls||"";
    number.textContent = value;
    small.textContent = subtitle;
    card.append(title,number,small);
    $("cards").append(card);
  }
  const redEnd = 100*(s.wins+s.losses)/s.count;
  $("ring").style.background = "conic-gradient(#0b9c80 "+s.rate+"%,#ef7777 0 "+redEnd+"%,#dce4ec 0)";
  $("win").textContent = pct(s.rate);
  $("legend").replaceChildren();
  for (const [name,n,c] of [["Прибыльные",s.wins,"#0b9c80"],["Убыточные",s.losses,"#ef7777"],["Без изменения",s.count-s.wins-s.losses,"#dce4ec"]]) {
    const row = document.createElement("div");
    row.className = "row";
    row.innerHTML = '<span class="dot" style="background:'+c+'"></span>'+name+'<b>'+n+'</b>';
    $("legend").append(row);
  }
  curve = s.curve;
  draw();
}
function historyPage() {
  const offset=page*10, rows=trades.slice(offset,offset+10);
  $("prev").disabled = page===0;
  $("next").disabled = offset+10>=trades.length;
  $("page").textContent = (offset+1)+"–"+(offset+rows.length)+" из "+trades.length;
  table("history",["№","Закрытие","Символ","Тип","Прибыль","Комиссия","Своп","Итог"],
    rows.map((t,i)=>[offset+i+1,t.time||"—",t.symbol||"—",t.type||"—",...[t.profit,t.commission,t.swap,t.net].map(v=>fmt(v/J.scale))]));
  rows.forEach((t,i)=>$("history").rows[i+1].lastChild.className=color(t.net));
}
$("prev").onclick = ()=>{page--;historyPage();};
$("next").onclick = ()=>{page++;historyPage();};
function draw() {
  const svg=$("plot"), w=svg.clientWidth, h=svg.clientHeight;
  message("tip");
  if (!w || !curve) return;
  const min=Math.min(...curve), max=Math.max(...curve), range=max-min || 1;
  const step=10**Math.floor(Math.log10(range/4));
  const tick=[1,2,2.5,5,10].map(x=>x*step).find(x=>x>=range/5);
  const low=Math.floor(min/tick)*tick, high=Math.ceil(max/tick)*tick || (min===0?tick*4:0);
  const left=64, right=w-12, bottom=h-29, n=curve.length-1;
  const X=i=>left+(right-left)*i/n, Y=v=>12+(bottom-12)*(high-v)/(high-low);
  let html='<defs><linearGradient id="fill" x2="0" y2="1"><stop stop-color="#13b896" stop-opacity=".24"/><stop offset="1" stop-color="#13b896" stop-opacity=".01"/></linearGradient></defs>';
  for(let i=0;i<=Math.round((high-low)/tick);i++){
    let v=low+i*tick;
    if(Math.abs(v)<tick/100) v=0;
    const label=Math.abs(v)>=1e5 || (v && Math.abs(v)<0.001) ? v.toExponential(1) : +v.toPrecision(6);
    html+='<path stroke="'+(v?'#e5ebef':'#bacad5')+'" stroke-dasharray="4 4" d="M'+left+' '+Y(v)+'H'+right+'"/><text text-anchor="end" fill="#607287" x="'+(left-9)+'" y="'+(Y(v)+4)+'">'+label+'</text>';
  }
  const ticks=Math.min(n,Math.max(1,Math.floor((right-left)/75)));
  for(let i=0;i<=ticks;i++){
    const k=Math.round(i*n/ticks);
    html+='<text fill="#607287" text-anchor="'+(i===ticks?'end':'middle')+'" x="'+X(k)+'" y="'+(h-4)+'">'+(k?'№ '+k:'Старт')+'</text>';
  }
  const path="M"+curve.map((v,i)=>X(i).toFixed(2)+" "+Y(v).toFixed(2)).join("L");
  html+='<path fill="url(#fill)" d="'+path+'L'+right+' '+Y(0)+'H'+left+'Z"/><path d="'+path+'" fill="none" stroke="#07977b" stroke-width="2.7" stroke-linejoin="round"/><circle id="point" r="5" stroke="white" stroke-width="2" fill="#07977b"/>';
  svg.innerHTML=html;
  function point(i){
    $("point").setAttribute("cx",X(i));
    $("point").setAttribute("cy",Y(curve[i]));
  }
  point(n);
  svg.onpointermove=e=>{
    const i=Math.max(0,Math.min(n,Math.round((e.clientX-svg.getBoundingClientRect().left-left)*n/(right-left))));
    point(i);
    message("tip",(i?"№ "+i+" "+trades[i-1].time:"Старт")+" · "+fmt(curve[i]));
    $("tip").style.left=Math.max(0,Math.min(X(i),w-$("tip").offsetWidth))+"px";
  };
  svg.onpointerleave=()=>{point(n);message("tip");};
}
window.addEventListener("resize",draw);
demo();
