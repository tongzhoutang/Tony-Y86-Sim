// 主板的封装、焊盘、排线和丝印都在同一 SVG 坐标系中绘制。
const $ = id => document.getElementById(id);
const repeat = (n, draw) => Array.from({length:n}, (_, i) => draw(i)).join('');
const chips = {
  pc:  [108, 99, 'PC', '程序计数器'], ins: [330, 99, 'I-MEM', '指令存储器'],
  reg: [552, 99, 'REG', '寄存器组'], mux: [108, 263, 'MUX', '地址选择器'],
  mem: [330, 263, 'D-MEM', '数据存储器'], alu: [552, 263, 'ALU', '算术逻辑单元']
};

// 方向按实际数据流定义，末端的箭头指向接收元件。
const links = {
  fetch: ['pc','ins','M174 99H264'],
  src: ['ins','reg','M396 99H486'],
  operands: ['reg','alu','M536 144V218'],
  constant: ['ins','alu','M372 144V157L407 192H481L508 219'],
  address: ['alu','mem','M486 263H396'],
  store: ['reg','mem','M510 144L483 171H420L372 219'],
  savePC: ['ins','mem','M330 144V218'],
  writeE: ['alu','reg','M568 218V144'],
  writeM: ['mem','reg','M376 222L423 175H487L514 148V144'],
  target: ['ins','mux','M288 144L251 181H188L150 219'],
  returnPC: ['mem','mux','M264 263H174'],
  branch: ['alu','mux','M519 307V315L505 329H155L141 315V307'],
  commit: ['mux','pc','M108 218V144']
};

function chip([x,y,title,sub], index, id) {
  const pins = repeat(2, s => `<g transform="scale(${s?-1:1} ${s?-1:1})">
    ${repeat(14, i => `<rect x="${-54+i*8}" y="-47" width="4" height="12" rx="1" fill="url(#pin)"/>`)}
    ${repeat(9, i => `<rect x="-68" y="${-34+i*8}" width="12" height="4" rx="1" fill="url(#gold)"/>`)}
  </g>`);
  return `<g transform="translate(${x} ${y})" class="chip" id="chip-${id}">
    ${pins}
    <rect x="-60" y="-38" width="120" height="78" rx="5" fill="#0b1915"/>
    <rect class="rim" x="-60" y="-40" width="120" height="77" rx="5" fill="url(#ceramic)" stroke="#89938a"/>
    <path d="M-56 33V-36H56" fill="none" stroke="#aaa" opacity=".36"/>
    <path d="M-56 33H56V-36" fill="none" stroke="#111" opacity=".7"/>
    <circle class="light" cx="-49" cy="-29" r="3" fill="#787d70"/>
    <text x="47" y="-25" text-anchor="end" fill="#b6b7a9" font-size="9">U0${index+1}</text>
    <text class="chipName" text-anchor="middle" y="0" font-weight="bold" fill="#fff9e9" font-size="25">${title}</text>
    <text text-anchor="middle" y="22" fill="#f2ecda" font-size="15" style="font-family:var(--sans)">${sub}</text>
  </g>`;
}

function drawBoard() {
  const hole = (x,y) => `<g transform="translate(${x} ${y})">
    <circle r="11" fill="#b49961" stroke="#e3cd91"/><circle r="7" fill="#23352f"/>
    <circle r="5" fill="#f5f4ed"/></g>`;
  const resistor = (x,y,vertical=false) => `<g transform="translate(${x} ${y}) rotate(${vertical?90:0})">
    <rect x="-10" y="-4" width="20" height="8" fill="#bdc2ac" rx="1"/>
    <rect x="-6" y="-4" width="12" height="8" rx="1" fill="#172322"/>
    <path d="M-3 0h6" stroke="#a09874"/></g>`;
  const cap = (x,y) => `<g transform="translate(${x} ${y})">
    <circle r="12" fill="#152822" stroke="#9ca890"/><circle r="9" fill="url(#gold)"/>
    <path d="M-5-5L5 5M-5 5L5-5" stroke="#756342" stroke-width="1.6"/></g>`;
  const bus = (d,dx,dy,n) => repeat(n,i=>`<path transform="translate(${dx*i},${dy*i})" d="${d}"/>`);
  const channels = Object.entries(links).map(([name,[,,d]]) =>
    `<g id="link-${name}" class="link"><path d="${d}" class="wire"/><path d="${d}" class="pulse" pathLength="100"/></g>`).join('');
  $('board').innerHTML = `
  <defs>
    <linearGradient id="substrate" x1="0" y1="0" x2=".9" y2="1">
      <stop stop-color="#35594f"/><stop offset=".56" stop-color="#21453e"/><stop offset="1" stop-color="#193a34"/>
    </linearGradient>
    <linearGradient id="ceramic" x2=".3" y2="1"><stop stop-color="#3b3e39"/><stop offset="1" stop-color="#1c211f"/></linearGradient>
    <linearGradient id="gold" x2="0" y2="1"><stop stop-color="#a98f61"/><stop offset=".48" stop-color="#f3dea5"/><stop offset="1" stop-color="#ba9258"/></linearGradient>
    <linearGradient id="pin"><stop stop-color="#9c8e65"/><stop offset=".5" stop-color="#e9d8ab"/><stop offset="1" stop-color="#a28e63"/></linearGradient>
    <pattern id="dotwork" width="5" height="5" patternUnits="userSpaceOnUse"><circle cx="1" cy="1" r=".72" fill="#f2e7ba" opacity=".13"/></pattern>
    <marker id="arrow" orient="auto" markerWidth="10" markerHeight="10" refX="8" refY="5" markerUnits="userSpaceOnUse">
      <path d="M0 0L10 5L0 10Z" fill="#ffda83"/></marker>
  </defs>
  <rect x="2" y="7" width="656" height="365" rx="17" fill="#102e25"/>
  <rect x="2" y="2" width="656" height="365" rx="17" fill="url(#substrate)" stroke="#15392f" stroke-width="2"/>
  <rect x="3" y="3" width="654" height="363" rx="16" fill="url(#dotwork)"/>
  <rect x="11" y="11" width="638" height="344" rx="11" fill="none" stroke="#97a788" opacity=".55"/>
  <g fill="none" stroke="#a4b487" stroke-width="1.25" opacity=".48">
    ${bus("M60 61V47L76 31H165L190 56V96",4,3,6)}
    ${bus("M315 69V52L294 31H248L219 60V95",4,-3,5)}
    ${bus("M348 64V45L369 24H430L456 50V102",4,3,6)}
    ${bus("M520 59V46L543 23H602L629 50V136L606 159H588",4,2,5)}
    ${bus("M57 117L24 150V236L58 270",4,2,5)}
    ${bus("M69 132V196L90 217V234",5,0,6)}
    ${bus("M119 129V165L151 197V232",5,0,5)}
    ${bus("M558 114V248",5,0,6)}
    ${bus("M541 115V247",-5,0,4)}
    ${bus("M141 77H306",0,5,10)}
    ${bus("M372 77H503",0,5,10)}
    ${bus("M147 243H284",0,5,9)}
    ${bus("M376 243H510",0,5,9)}
    ${bus("M606 201L631 226V306L610 327H563L546 310V295",-3,3,6)}
    ${bus("M168 286L199 317H255L280 292",2,-4,5)}
    ${bus("M69 300L99 330H122L139 347H172",5,0,5)}
    ${bus("M313 293V337",6,0,8)}
    ${bus("M378 291L404 317H460L492 285",3,-4,5)}
    ${bus("M178 206H230L280 156V128",0,4,5)}
    ${bus("M116 124L162 170H227L253 144",4,-4,5)}
    ${bus("M295 131V235",5,0,14)}
    ${bus("M361 119L402 160H475L498 137",0,-4,5)}
    ${bus("M383 232L414 201H461L490 230",0,4,5)}
  </g>
  ${[[26,26],[634,26],[26,340],[634,340]].map(p=>hole(...p)).join('')}
  ${[[203,54],[446,56],[606,180],[224,309],[437,307]].map(p=>cap(...p)).join('')}
  ${repeat(3,i=>resistor(193+i*13,142,true)+resistor(427+i*13,139,true)+resistor(261+i*14,187,true))}
  ${repeat(2,i=>resistor(53,169+13*i)+resistor(631,168+13*i)+resistor(197+44*i,217))}
  ${repeat(22,i=>`<circle cx="${59+i*9}" cy="19" r="2.2" stroke="#aea479" fill="#112f25"/>`)}
  ${repeat(36,i=>`<rect x="${183+i*8.2}" y="345" width="6.2" height="22" fill="url(#pin)" rx="1"/>`)}
  <g fill="#e6e2c8" letter-spacing="1">
    <text x="330" y="29" text-anchor="middle" font-size="13" font-weight="bold">Y86–64</text>
    <text x="50" y="346" font-size="12">SEQ / 01</text>
    <text x="607" y="348" text-anchor="end" font-size="11">64 BIT</text>
  </g>
  <g fill="none">${channels}</g>
  ${Object.entries(chips).map(([id,c],i)=>chip(c,i,id)).join('')}
  <g id="busLabels" text-anchor="middle" font-weight="bold" font-size="16"></g>`;
}

// 标签避开箭头和封装。快速播放时只保留较长时间停留的 PC 选择信号。
function lightBoard(paths, extra, t, j, fast) {
  const tags = {
    fetch:[219,77,hex(t.before.pc)], src:[441,77,'src'],
    operands:[555,182,t.icode===6?'A, B':'valB'], constant:[416,177,'valC'],
    address:[441,241,hex(t.valE??0)],store:[443,157,'valA'],savePC:[330,184,'valP'],
    writeE:[584,181,'valE'],writeM:[444,159,'valM'],
    target:[216,165,t.op==='call'||t.Cnd?'valC':'valP'],returnPC:[219,241,'valM'],
    branch:[330,326,'Cnd = '+Number(!!t.Cnd)],commit:[73,180,hex(t.stages.at(-1).pc)]
  };
  $('board').style.setProperty('--pulse',fast?(j===5?450:150)/Number($('speed').value)+'ms':'1.15s');
  $('busLabels').innerHTML=fast&&j!==5?'':paths.map(name=>{
    const [x,y,text]=tags[name];
    const w=text.length*9+14;
    return `<g transform="translate(${x} ${y})">
      <rect x="${-w/2}" y="-12" width="${w}" height="24" rx="4" fill="#ffdf93" stroke="#695535"/>
      <text y="5" fill="#2e291e">${text}</text></g>`;
  }).join('');
  const active = new Set(extra);
  for (const [name,[a,b]] of Object.entries(links)) {
    const on = paths.includes(name);
    $('link-'+name).classList.toggle('lit',on);
    if (on) { active.add(a); active.add(b); }
  }
  for (const key of Object.keys(chips))
    $('chip-'+key).classList.toggle('lit',active.has(key));
}
