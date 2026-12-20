(()=>{"use strict";
const GRID=20,W=960,H=520,KEY="gatecraft.v1",HIST=80,MAX_UNDO=50;
const NIN={AND:2,OR:2,XOR:2,NAND:2,NOR:2,NOT:1,OUT:1,IN:0,CLK:0};
const EV={AND:a=>a[0]&a[1],OR:a=>a[0]|a[1],XOR:a=>a[0]^a[1],NAND:a=>1-(a[0]&a[1]),NOR:a=>1-(a[0]|a[1]),NOT:a=>1-a[0],OUT:a=>a[0]};
const TIP={AND:"A·B",OR:"A+B",XOR:"A⊕B",NAND:"(A·B)'",NOR:"(A+B)'",NOT:"A'",OUT:"LED lights when its input is 1",IN:"Click to toggle",CLK:"Square wave: flips every 2 ticks"};
const P={
 sr:{g:[["IN",60,60,0],["IN",60,240,1],["NOR",240,60],["NOR",240,240],["OUT",420,60],["OUT",420,240]],w:[[0,2,0],[1,3,0],[3,2,1],[2,3,1],[2,4,0],[3,5,0]]},
 ha:{g:[["IN",60,80,0],["IN",60,200,0],["XOR",240,60],["AND",240,180],["OUT",420,80],["OUT",420,200]],w:[[0,2,0],[1,2,1],[0,3,0],[1,3,1],[2,4,0],[3,5,0]]},
 ring:{g:[["NOT",200,120],["OUT",380,120]],w:[[0,0,0],[0,1,0]]}};
const $=id=>document.getElementById(id),ws=$("ws"),layer=$("layer");
let gates=new Map(),wires=[],nextId=1,tick=0,selected=null,pending=null,armed=null,drag=null,cur={x:0,y:0},timer=null,hist=new Map(),undoSnap=[],redoSnap=[];
const isIO=t=>t==="IN"||t==="CLK"||t==="OUT",dim=t=>isIO(t)?[60,40]:[80,60];
const inPos=(g,i)=>({x:g.x,y:g.y+dim(g.type)[1]*(i+1)/(NIN[g.type]+1)});
const outPos=g=>({x:g.x+dim(g.type)[0],y:g.y+dim(g.type)[1]/2});
const snap=v=>Math.round(v/GRID)*GRID,clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const curve=(p,q)=>`M${p.x} ${p.y}C${p.x+50} ${p.y} ${q.x-50} ${q.y} ${q.x} ${q.y}`;
const lab=g=>(g.type==="OUT"?"LED":g.type)+g.id;
function msg(t,err){const s=$("status");s.textContent=t;s.className=err?"err":""}
function uid(){while(gates.has(nextId)||wires.some(w=>w.id===nextId))nextId++;return nextId++}
function pt(e){const p=ws.createSVGPoint();p.x=e.clientX;p.y=e.clientY;const q=p.matrixTransform(ws.getScreenCTM().inverse());return{x:q.x,y:q.y}}

/* ---------- graph state ---------- */
function addGate(type,x,y,on=0,id=uid()){const[w,h]=dim(type);const g={id,type,x:clamp(snap(x),0,W-w),y:clamp(snap(y),0,H-h),on:on?1:0,out:0,half:2};gates.set(id,g);return g}
function connect(from,to,pin){if(!gates.has(from)||!gates.has(to)||gates.get(from).type==="OUT"||pin>=NIN[gates.get(to).type])return;checkpoint();
 wires=wires.filter(w=>!(w.to===to&&w.pin===pin)); /* one wire per input pin */
 wires.push({id:uid(),from,to,pin,v:0})}
function removeGate(id){checkpoint();const n=wires.length;
 wires=wires.filter(w=>w.from!==id&&w.to!==id); /* no dangling wires */
 gates.delete(id);hist.delete(id);if(selected===id)selected=null;if(pending===id)pending=null;
 commit(`Deleted gate and ${n-wires.length} wire(s)`)}

/* ---------- double-buffered tick engine ---------- */
function step(){tick++;const inp=new Map(),next=new Map();
 wires.forEach(w=>inp.set(w.to+":"+w.pin,w.v)); /* read phase: previous tick's wire values */
 gates.forEach(g=>{const a=Array.from({length:NIN[g.type]},(_,i)=>inp.get(g.id+":"+i)||0);
  next.set(g.id,g.type==="IN"?g.on:g.type==="CLK"?+(tick%(2*g.half)<g.half):EV[g.type](a))});
 next.forEach((v,id)=>{gates.get(id).out=v}); /* write phase: only after every gate is evaluated */
 wires.forEach(w=>{w.v=next.get(w.from)});
 record();$("tickLabel").textContent="TICK "+tick;render()}
function record(){gates.forEach(g=>{if(!isIO(g.type))return;const a=hist.get(g.id)||[];a.push(g.out);if(a.length>HIST)a.shift();hist.set(g.id,a)})}
function reset(){tick=0;hist=new Map();gates.forEach(g=>{g.out=g.type==="IN"?g.on:g.type==="CLK"?1:0}); /* CLK at tick 0 is HIGH */wires.forEach(w=>{w.v=gates.get(w.from).out});record();$("tickLabel").textContent="TICK 0";render()}
function play(){if(timer)return;timer=setInterval(step,1000/$("speed").value);$("playBtn").disabled=true;$("pauseBtn").disabled=false}
function pause(){clearInterval(timer);timer=null;$("playBtn").disabled=false;$("pauseBtn").disabled=true}

/* ---------- rendering ---------- */
const wireOf=(id,i)=>wires.find(w=>w.to===id&&w.pin===i);
function tip(g){const a=Array.from({length:NIN[g.type]},(_,i)=>(wireOf(g.id,i)||{v:0}).v);return `${lab(g)} = ${TIP[g.type]} | inputs [${a.join(",")}] → out ${g.out}`}
function gateSvg(g){const[w,h]=dim(g.type),n=NIN[g.type];
 let s=`<g data-gate="${g.id}" data-t="${g.type}" class="gate${g.out?" on":""}${selected===g.id?" sel":""}" transform="translate(${g.x} ${g.y})"><title>${tip(g)}</title><rect width="${w}" height="${h}" rx="8"/>`;
 if(g.type==="OUT")s+=`<circle class="led${g.out?" on":""}" cx="${w/2}" cy="${h/2}" r="11"/>`;
 else if(g.type==="IN"||g.type==="CLK")s+=`<text class="sm" x="${w/2}" y="12">${g.type==="IN"?"SW":"CLK"}</text><text class="big" x="${w/2}" y="${h/2+9}">${g.out}</text>`;
 else s+=`<text x="${w/2}" y="${h/2+5}">${g.type}</text>`;
 for(let i=0;i<n;i++){const wr=wireOf(g.id,i);s+=`<circle data-pin="${g.id}:i${i}" class="pin ${wr?(wr.v?"hi":"lo"):"float"}" cx="0" cy="${h*(i+1)/(n+1)}" r="5"/>`}
 if(g.type!=="OUT")s+=`<circle data-pin="${g.id}:o" class="pin ${g.out?"hi":"lo"}${pending===g.id?" arm":""}" cx="${w}" cy="${h/2}" r="5"/>`;
 return s+"</g>"}
function render(){let s="";
 for(const w of wires){const d=curve(outPos(gates.get(w.from)),inPos(gates.get(w.to),w.pin));s+=`<path class="w ${w.v?"hi":"lo"}" d="${d}"/><path class="hit" data-wire="${w.id}" d="${d}"><title>Click to delete wire</title></path>`}
 if(pending!==null&&gates.has(pending))s+=`<path class="w rubber" d="${curve(outPos(gates.get(pending)),cur)}"/>`;
 gates.forEach(g=>{s+=gateSvg(g)});layer.innerHTML=s;
 let fl=0;gates.forEach(g=>{fl+=NIN[g.type]});fl-=wires.length;
 const f=$("floatCount");f.textContent=`${fl} floating pin${fl===1?"":"s"}`;f.className=fl?"warn":"";scope()}
function scope(){const c=$("scope"),rh=26,rows=[...gates.values()].filter(g=>isIO(g.type)).sort((a,b)=>a.type.localeCompare(b.type)||a.id-b.id);
 c.height=Math.max(60,rows.length*rh+12);const x=c.getContext("2d");x.font="12px JetBrains Mono,IBM Plex Mono,monospace";x.textBaseline="middle";
 if(!rows.length){x.fillStyle="#D2C2F0";x.fillText("Add a toggle, clock or LED to see its waveform here.",8,30);return}
 rows.forEach((g,r)=>{const y=6+r*rh;x.fillStyle="#D2C2F0";x.fillText(lab(g),6,y+rh/2-3);x.lineWidth=2;let py=null;
  (hist.get(g.id)||[]).forEach((v,i)=>{const X=80+i*10,Y=v?y+2:y+rh-10;x.strokeStyle=v?"#B8FF5A":"#7B6AA8";x.beginPath();if(py!==null){x.moveTo(X,py);x.lineTo(X,Y)}else x.moveTo(X,Y);x.lineTo(X+10,Y);x.stroke();py=Y})})}

/* ---------- persistence ---------- */
const ser=()=>({version:1,gates:[...gates.values()].map(({id,type,x,y,on})=>({id,type,x,y,on})),wires:wires.map(({id,from,to,pin})=>({id,from,to,pin}))});
function pushUndo(snap){undoSnap.push(snap);if(undoSnap.length>MAX_UNDO)undoSnap.shift();redoSnap=[];syncHistory()}
function checkpoint(){pushUndo(JSON.stringify(ser()))}
function syncHistory(){$("undoBtn").disabled=!undoSnap.length;$("redoBtn").disabled=!redoSnap.length}
function applySnap(s){load(JSON.parse(s));save();syncHistory()}
function undo(){if(!undoSnap.length)return;redoSnap.push(JSON.stringify(ser()));applySnap(undoSnap.pop());msg("Undid last change")}
function redo(){if(!redoSnap.length)return;undoSnap.push(JSON.stringify(ser()));applySnap(redoSnap.pop());msg("Redid change")}
function save(){try{localStorage.setItem(KEY,JSON.stringify(ser()))}catch(e){msg("Auto-save failed in this browser",true)}}
function commit(t){if(t)msg(t);save();render()}
function load(d){
 if(!d||d.version!==1||!Array.isArray(d.gates)||!Array.isArray(d.wires))throw Error("not a GateCraft v1 file");
 const G=new Map();for(const g of d.gates){if(!Object.hasOwn(NIN,g.type)||!Number.isInteger(g.id)||G.has(g.id)||!Number.isFinite(g.x)||!Number.isFinite(g.y))throw Error("invalid gate entry");G.set(g.id,g)}
 const seen=new Set();for(const w of d.wires){const k=w.to+":"+w.pin;if(!G.has(w.from)||!G.has(w.to)||G.get(w.from).type==="OUT"||!Number.isInteger(w.pin)||w.pin<0||w.pin>=NIN[G.get(w.to).type]||seen.has(k))throw Error("invalid wire entry");seen.add(k)}
 gates=new Map();wires=[];hist=new Map();selected=pending=null;
 G.forEach(g=>addGate(g.type,g.x,g.y,g.on,g.id));
 const used=new Set(G.keys());nextId=Math.max(0,...used,...d.wires.map(w=>Number.isInteger(w.id)?w.id:0))+1; /* new IDs never clash with imported ones */
 d.wires.forEach(w=>{const id=Number.isInteger(w.id)&&!used.has(w.id)?w.id:uid();used.add(id);wires.push({id,from:w.from,to:w.to,pin:w.pin,v:0})});
 reset()}
function preset(p){gates=new Map();wires=[];hist=new Map();selected=pending=null;nextId=1;
 const ids=p.g.map(([t,x,y,on])=>addGate(t,x,y,on).id);p.w.forEach(([a,b,n])=>wires.push({id:uid(),from:ids[a],to:ids[b],pin:n,v:0}));reset();save()}

/* ---------- pointer interaction (delegated on the SVG) ---------- */
function setArmed(t){armed=t;document.querySelectorAll("#parts button").forEach(b=>b.classList.toggle("on",b.dataset.type===t));if(t)msg("Click the board to place "+t)}
ws.addEventListener("pointerdown",e=>{
 const t=e.target,p=cur=pt(e),pin=t.closest("[data-pin]"),gt=t.closest("[data-gate]"),wr=t.closest("[data-wire]");
 if(armed&&!pin){checkpoint();const g=addGate(armed,p.x-30,p.y-20);selected=g.id;if(!e.shiftKey)setArmed(null);return commit("Placed "+g.type)}
 if(pin){const[a,b]=pin.dataset.pin.split(":"),id=+a;
  if(b==="o"){pending=pending===id?null:id;msg(pending!==null?"Now click an input pin":"Wiring cancelled");return render()}
  if(pending!==null){connect(pending,id,+b.slice(1));pending=null;return commit("Wire connected")}
  msg("Click an output pin first");return render()}
 if(wr){checkpoint();wires=wires.filter(w=>w.id!==+wr.dataset.wire);return commit("Wire deleted")}
 if(gt){const g=gates.get(+gt.dataset.gate);selected=g.id;drag={id:g.id,dx:p.x-g.x,dy:p.y-g.y,moved:false};ws.setPointerCapture(e.pointerId);return render()}
 pending=null;selected=null;render()});
ws.addEventListener("pointermove",e=>{cur=pt(e);
 if(drag){const g=gates.get(drag.id),[w,h]=dim(g.type),x=clamp(snap(cur.x-drag.dx),0,W-w),y=clamp(snap(cur.y-drag.dy),0,H-h);if(x!==g.x||y!==g.y){if(!drag.moved)checkpoint();g.x=x;g.y=y;drag.moved=true;render()}}
 else if(pending!==null)render()});
function endDrag(){if(!drag)return;const g=gates.get(drag.id);
 if(g&&!drag.moved&&g.type==="IN"){checkpoint();g.on^=1;g.out=g.on;wires.forEach(w=>{if(w.from===g.id)w.v=g.on})} /* external input changes instantly */
 drag=null;commit()}
ws.addEventListener("pointerup",endDrag);ws.addEventListener("pointercancel",endDrag);ws.addEventListener("lostpointercapture",()=>{if(drag){drag=null;commit()}});
document.addEventListener("keydown",e=>{if(e.target.matches("input,select"))return;if((e.ctrlKey||e.metaKey)&&!e.altKey){const k=e.key.toLowerCase();if(k==="z"&&!e.shiftKey){e.preventDefault();undo();return}if(k==="y"||(k==="z"&&e.shiftKey)){e.preventDefault();redo();return}}
 if((e.key==="Delete"||e.key==="Backspace")&&selected!==null){e.preventDefault();removeGate(selected)}
 else if(e.key==="Escape"){pending=null;setArmed(null);render()}});

/* ---------- controls ---------- */
$("parts").addEventListener("click",e=>{const b=e.target.closest("button");if(b)setArmed(armed===b.dataset.type?null:b.dataset.type)});
$("undoBtn").onclick=undo;$("redoBtn").onclick=redo;$("playBtn").onclick=play;$("pauseBtn").onclick=pause;$("stepBtn").onclick=step;$("resetBtn").onclick=reset;
$("speed").oninput=e=>{$("speedOut").textContent=e.target.value+" Hz";if(timer){pause();play()}};
document.querySelectorAll("[data-preset]").forEach(b=>b.onclick=()=>{checkpoint();preset(P[b.dataset.preset]);msg("Loaded "+b.textContent+" — press Play or Step")});
$("clearBtn").onclick=()=>{if(!confirm("Clear the whole board?"))return;checkpoint();gates=new Map();wires=[];selected=pending=null;reset();commit("Board cleared")};
$("exportBtn").onclick=()=>{const a=document.createElement("a");a.href=URL.createObjectURL(new Blob([JSON.stringify(ser(),null,2)],{type:"application/json"}));a.download="gatecraft-circuit.json";a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);msg("Exported gatecraft-circuit.json")};
$("importBtn").onclick=()=>$("importFile").click();
$("importFile").onchange=e=>{const f=e.target.files[0];if(!f)return;
 f.text().then(t=>{const d=JSON.parse(t),pre=JSON.stringify(ser());load(d);pushUndo(pre);save();msg("Imported "+f.name)}).catch(er=>msg("Import failed: "+er.message,true)).finally(()=>{e.target.value=""})};

try{const s=localStorage.getItem(KEY);if(s)load(JSON.parse(s));else preset(P.sr)}catch(e){try{const bad=localStorage.getItem(KEY);if(bad)localStorage.setItem(KEY+".backup",bad)}catch(_){}preset(P.sr);msg("Saved circuit was unreadable: a backup was kept and the SR-Latch preset loaded",true)}
syncHistory();
})();
