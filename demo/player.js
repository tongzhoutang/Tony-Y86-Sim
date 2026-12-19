// 回放索引只记录 UI 所需的层数和栈槽来源，数值均取自 Python 的真实快照。
const {code, program} = trace;
const labels = ['取指','译码','执行','访存','写回','更新 PC'];
const hex = (v,n=3) => '0x'+v.toString(16).toUpperCase().padStart(n,'0');
const value = v => v < 0 ? String(v).replace('-','−') : hex(v,v>4095?12:3);
const pad = i => String(i).padStart(2,'0');
const word = v => v.toString(16).toUpperCase().padStart(12,'0');
const assembly = t => code[t.before.pc];
const frames = [];
const topAddress = 0x200;
let memory = {}, depth = 0;

for (const [i,t] of program.entries()) {
  t.op = assembly(t).split(' ')[0];
  t.start = frames.length;
  for (const [j,state] of t.stages.entries()) {
    if (j===3 && t.access?.[0]==='write') {
      const [,at,v] = t.access;
      memory = {...memory,[at]:{v,ret:t.op==='call',owner:depth}};
    }
    if (j===5) {
      if (t.op==='call' && state.pc===0x56) depth++;
      if (t.op==='ret' && depth>0) depth--;
    }
    frames.push({i,j,t,state,depth,memory});
  }
  t.end = frames.length-1;
}

const transportIcons = {
  keyboard:'<rect x="2" y="5" width="20" height="14" rx="2"/><path d="M6 9h.2m3.8 0h.2m3.8 0h.2m3.8 0h.2M6 12h.2m3.8 0h.2m3.8 0h.2m3.8 0h.2M8 15h8"/>',
  screen:'<path d="M2 4h20M4 4v13h16V4M12 17v4m-4 0h8"/><path fill="currentColor" stroke="none" d="M10 7l6 3.5-6 3.5z"/>',
  full:'<path d="M3 9V3h6m6 0h6v6m0 6v6h-6m-6 0H3v-6"/>',
  shrink:'<path d="M9 3v6H3m18 0h-6V3m0 18v-6h6M3 15h6v6"/>',
  reset:'<path d="M4 10a8 8 0 1 1 1 6M4 4v6h6"/>',
  prev:'<path d="M5 5v14M19 5l-10 7 10 7Z" fill="currentColor"/>',
  next:'<path d="M19 5v14M5 5l10 7-10 7Z" fill="currentColor"/>',
  play:'<path fill="currentColor" d="M6.5 4l13 8-13 8Z"/>',
  pause:'<path d="M8 5v14m8-14v14" stroke-width="4"/>',
  close:'<path d="M5 5l14 14M19 5L5 19"/>'
};
function icon(key){
  return `<svg aria-hidden="true" width="19" height="19" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.7" viewBox="0 0 24 24">${transportIcons[key]}</svg>`;
}
function initUI(){
  drawBoard();
  $('mark').innerHTML = repeat(10,i=>`<path d="M${3+i*2.5} 36L${4+i*2.5} 23L${18+i*2.5} 16L${19+i*2.5} 3" stroke="currentColor" fill="none" stroke-width="1.75"/>`);
  document.querySelectorAll('[data-icon]').forEach(button=>button.insertAdjacentHTML('afterbegin',icon(button.dataset.icon)));
  const sections = {0:'_start',56:'main',86:'rsum'};
  for(const [pc,asm] of Object.entries(code)){
    const [op,...args] = asm.split(' ');
    const params = args.join('').replace(',',', ');
    if(sections[pc]) $('listing').insertAdjacentHTML('beforeend',`<div class="label">${sections[pc]}:</div>`);
    const row = document.createElement('button');
    row.id = 'line'+pc;
    row.innerHTML = `<span>${hex(+pc)}</span><b>${op}</b><span>${params}</span>`;
    row.title = '定位到 '+asm+' 的下一次执行';
    row.onclick = ()=>{
      const matches = program.filter(t=>t.before.pc===+pc);
      goto((matches.find(t=>t.start>cursor) || matches[0]).start);
    };
    $('listing').append(row);
  }
  labels.forEach((name,j)=>{
    const el = document.createElement('button');
    el.innerHTML = `<span>${j+1}</span>${name}`;
    el.onclick = ()=>inspectStage(j);
    $('steps').append(el);
  });
  $('words').innerHTML = repeat(10,i=>{
    const at=topAddress-8*(i+1);
    return `<div id="slot${at}" class="slot"><span>${hex(at)}</span><div><b></b><code></code></div></div>`;
  });
  const names = ['rax','rbx','rdi','rsi','r10','rsp'];
  $('regs').innerHTML = names.map((n,i)=>`<div><span>%${n} <small>${['累加值','当前元素','数组指针','剩余个数','常数','栈顶'][i]}</small></span><b id="reg-${n}"></b></div>`).join('');
  $('flags').innerHTML = ['ZF','SF','OF'].map(n=>`<div>${n}<b id="flag-${n}"></b></div>`).join('');
  $('keys').innerHTML = [
    ['空格','播放或暂停'],['←  →','后退或前进一步'],['M','切换指令与阶段'],['R','回到第一条指令'],
    ['D','从头演示'],['F','切换全屏'],['1 – 5','跳至五个讲解节点'],['?','打开操作说明']
  ].map(([key,n])=>`<div><kbd>${key}</kbd>${n}</div>`).join('');
  marks.forEach(([step,label],i)=>{
    const button = document.createElement('button');
    button.innerHTML='<span>'+pad(step)+'</span> '+label;
    button.title='第 '+step+' 条指令（'+(i+1)+'）';
    button.onclick=()=>jump(i);
    $('bookmarks').append(button);
  });
}

// 每条指令的六阶段注解与主板上的有向信号共用同一份映射。
function signals(t){
  const {op,valA:a,valB:b,valC:c,valE:e,valP:p,rA,rB,access}=t;
  const rows=[];
  const add=(line,notes,paths=[],extra=[])=>rows.push({line,notes,paths,extra});
  const stack=['pushq','popq','call','ret'].includes(op);
  const isALU=t.icode===6;
  const hasConstant=['call','jle','irmovq','mrmovq'].includes(op);
  const ins=assembly(t);
  if(op==='halt'){
    add('PC '+hex(t.before.pc)+'  →  halt','取到停机指令，PC 保持不变。',['fetch']);
    return rows;
  }
  add('PC '+hex(t.before.pc)+'  →  '+ins,
    'valP = '+hex(p)+(hasConstant?'　valC = '+value(c):'')+'　机器码 '+t.bytes.toUpperCase(),['fetch']);

  const srcA = ['ret','popq'].includes(op)?'rsp':isALU||op==='pushq'?rA:null;
  const srcB = stack?'rsp':isALU||op==='mrmovq'?rB:null;
  const decode = [srcA && '%'+srcA+' → valA',srcB && '%'+srcB+' → valB'].filter(Boolean);
  const operands = [srcA && 'valA = '+value(a),srcB && 'valB = '+value(b)].filter(Boolean);
  if (decode.length) add(decode.join('   ·   '),operands.join('　'),['src']);
  else add('无寄存器读取',op==='jle'?'跳转条件由上一条指令设置的条件码决定。':'立即数已在取指时读出。',[],['ins']);

  if (op==='jle'){
    const {SF,OF,ZF}=t.before.cc;
    add(`(${SF} ⊕ ${OF}) ∨ ${ZF} = ${+t.Cnd}   →   Cnd`, t.Cnd?'剩余个数为零，准备跳到 return。':'还有元素，继续保存 %rbx。',[],['alu']);
  }else if (isALU){
    const sign={xorq:'⊕',andq:'&',addq:'+'}[op];
    const cc=t.stages[2].cc;
    add(`%${rB} ${sign} %${rA}  →  valE = ${value(e)}`,`ZF = ${cc.ZF}　 SF = ${cc.SF}　 OF = ${cc.OF}`,['operands']);
  }else if (stack){
    const delta=op==='call'||op==='pushq'?'− 8':'+ 8';
    add(`${hex(b)} ${delta}  →  valE = ${hex(e)}`,'计算新栈顶，%rsp 将在写回阶段更新。',['operands']);
  }else if(op==='mrmovq'){
    add(`${hex(b)} + ${c}  →  valE = ${hex(e)}`,'基址与偏移量相加，得到数组元素地址。',['constant','operands']);
  }else add('valC  →  valE = '+value(e),'立即数直接传给写回通路，条件码保持不变。',['constant']);

  if(!access) add('无数据访存','本条指令不读写数据内存。');
  else {
    const [action,at,v]=access;
    const dest='M['+hex(at)+']';
    if(action==='write'){
      add(`${op==='call'?'valP':'valA'} ${value(v)}  →  ${dest}`,
        op==='call'?'在新栈顶保存返回地址。':'在新栈顶保存调用者的 %rbx。',['address',op==='call'?'savePC':'store']);
    }else{
      add(`${dest}  →  valM = ${value(v)}`,op==='ret'?'从旧栈顶读出返回地址。':op==='popq'?'从旧栈顶取回上一层的 %rbx。':'读出当前数组元素。',stack?['store']:['address']);
    }
  }
  if(stack){
    const pop=op==='popq';
    add('valE → %rsp = '+hex(e)+(pop?'   ·   valM → %rbx':''),
        pop?'恢复 %rbx = '+value(t.valM):'栈指针从 '+hex(b)+' 移至 '+hex(e)+'。',
        pop?['writeE','writeM']:['writeE']);
  }else if(op==='mrmovq') add('valM → %rbx = '+value(t.valM),'保存本层的数组元素，等待递归返回。',['writeM']);
  else if(op==='jle') add('无寄存器写回','条件判断只影响下一条指令地址。');
  else add('valE → %'+rB+' = '+value(e),'寄存器原值为 '+value(t.before.regs[rB])+'。',['writeE']);

  const next=t.stages[5].pc;
  const from=op==='ret'?'valM':op==='call'||t.Cnd?'valC':'valP';
  const routes=[from==='valM'?'returnPC':'target','commit'];
  if(op==='jle') routes.push('branch');
  add('PC '+hex(t.before.pc)+'  →  '+hex(next)+'  ('+from+')',
    from==='valM'?'返回地址来自旧栈顶。':from==='valC'?'使用指令编码中的目标地址。':'按指令长度顺序前进。',routes);
  return rows;
}

function describe({t,depth,i}){
  const n=t.before.regs.rsi;
  switch(t.before.pc){
    case 0: return '初始化栈顶为 0x200，栈向低地址增长。';
    case 10:return '保存返回地址 0x013，进入 main。';
    case 19:return '求和完成，%rsp 恢复至 0x200，处理器停机。';
    case 56:return '将数组首地址 0x018 放入 %rdi。';
    case 66:return '共 4 个元素，每个元素占 8 字节。';
    case 76:return '从 main 进入第一层 rsum，返回地址为 0x055。';
    case 85:return 'main 返回，下一条指令是 halt。';
    case 86:return '进入第 '+depth+' 层 rsum，先将返回值清零。';
    case 88:return '检查剩余个数 '+n+'，用与运算设置条件码。';
    case 90:return n?'还有 '+n+' 个元素，继续深入下一层。':'递归终点。栈中有四个 0x090，分别对应四次调用。';
    case 99:return '先保存调用者的 %rbx，下一条指令将覆盖它。';
    case 101:return '从 '+hex(t.before.regs.rdi)+' 读取第 '+(5-n)+' 个元素。';
    case 111:return '准备常数 −1，用加法递减计数器。';
    case 121:return '剩余元素从 '+n+' 个减至 '+(n-1)+' 个。';
    case 123:return '每个元素占 8 字节，准备移动数组指针。';
    case 133:return '数组指针向后移动 8 字节。';
    case 135:return '第 '+(4-n)+' 次递归调用，将返回地址 0x090 压栈。';
    case 144:return '第 '+(1+[50,53,56,59].indexOf(i+1))+' 次累加，%rax 得到 '+word(t.valE)+'。';
    case 146:return '恢复调用者的 %rbx，%rax 中的部分和保持不变。';
    case 148:return t.valM===0x55?'最外层 rsum 返回 main，数组求和完成。':'从栈中取回 0x090，回到调用者的加法指令。';
  }
}

const marks = [[1,'初始化'],[5,'递归深入'],[48,'递归终点'],[50,'逐层累加'],[63,'停机']];
let cursor = location.hash==='#start'?0:program[44].end;
let playing=false, byStage=false, presenting=false, timer;
const active = (el,on)=>el.setAttribute('aria-pressed',String(on));

function renderStack({t,j,state,depth,memory}){
  $('depth').innerHTML='递归深度 <b>'+depth+'</b> / 5';
  const sp=state.regs.rsp;
  const accessed = j===3 && t.access ? t.access[1] : null;
  const pending=accessed!==null && t.access[0]==='write';
  for(let at=0x1f8;at>=0x1b0;at-=8){
    const row=$('slot'+at), slot=memory[at];
    const live=slot && (sp<=at || (pending && accessed===at));
    const atTop = at===sp;
    const classes=['slot',slot?(slot.ret?'return':'saved'):'empty',
      slot&&!live?'popped':'',atTop?'top':'',accessed===at?'access':'',
      depth===5&&slot?.ret&&slot.v===0x90?'recursive':''];
    row.className=classes.join(' ');
    const note=slot?(slot.ret?'RET · '+(slot.owner?'#'+slot.owner:at===0x1f8?'入口':'main'):'%rbx'):'';
    row.querySelector('b').textContent=note;
    row.querySelector('code').textContent=!slot?'—':slot.ret?hex(slot.v):word(slot.v);
    row.title=slot?(slot.ret?'返回地址 ':'保存的 %rbx ')+value(slot.v)+' · '+(slot.owner?'rsum 第 '+slot.owner+' 层':'程序入口')+(live?'':'（已弹出）'):'未使用';
  }
  const usage=sp?topAddress-sp:0;
  $('stackInfo').innerHTML=`<span>%rsp <b>${sp?hex(sp):'未初始化'}</b></span><span>已用 <b>${usage} B</b></span>`;
}

function renderRegisters({state,t,j}){
  const previous=j?t.stages[j-1]:t.before;
  for(const n of ['rax','rbx','rdi','rsi','r10','rsp']){
    const node=$('reg-'+n),v=state.regs[n];
    const changed=v!==previous.regs[n];
    if(n==='rax'||n==='rbx'){
      const before=word(t.before.regs[n]);
      const digits=word(v);
      const html=repeat(12,k=>(k&&k%4===0?' ':'')+'<span class="'+(digits[k]!==before[k]?'new':digits[k]==='0'?'zero':'')+'">'+digits[k]+'</span>');
      if(node.innerHTML!==html) node.innerHTML=html;
    }else node.textContent=n==='rsi'||n==='r10'?value(v).replace('0x00','0x'):hex(v);
    node.classList.toggle('change',changed);
  }
  for(const [flag,v] of Object.entries(state.cc)){
    $('flag-'+flag).textContent=v;
    $('flag-'+flag).classList.toggle('one',!!v);
  }
}

function render(){
  const f=frames[cursor], {i,j,t,state}=f;
  const rows=t.signals, stage=rows[j];
  const live=playing&&!byStage;
  $('status').innerHTML=`<i class="${state.stat===2?'halt':''}"></i>${state.stat===2?'HLT':'AOK'} <b>PC ${hex(state.pc)}</b>`;
  const line=$('line'+t.before.pc);
  if (!line.classList.contains('current')){
    document.querySelector('.current')?.classList.remove('current');
    line.classList.add('current');
    const panel=$('listing');
    if (line.offsetTop<panel.scrollTop||line.offsetTop+line.offsetHeight>panel.scrollTop+panel.clientHeight)
      panel.scrollTop=line.offsetTop-panel.clientHeight/2;
  }
  lightBoard(stage.paths,stage.extra,t,j,live);
  Array.from($('steps').children).forEach((el,k)=>{
    el.disabled=k>=rows.length;
    el.title=rows[k]?.line||'halt 在取指后停机';
    active(el,k===j);
  });
  if (!$('signals').hidden){
    $('signals').innerHTML=rows.map((s,k)=>`<button data-stage="${k}" aria-pressed="${k===j}"><b>${labels[k]}</b><span>${s.line}<small>${s.notes}</small></span></button>`).join('');
  }
  // 快速播放时保持整条指令的字幕稳定，暂停或逐阶段时显示当前信号。
  $('formula').textContent=live?hex(t.before.pc)+'   '+assembly(t):stage.line;
  $('story').textContent=live||j===5||state.stat===2?describe(f):stage.notes;
  renderStack(f);
  renderRegisters(f);
  $('timeline').value=i+1;
  $('timeline').style.setProperty('--fill',(i/(program.length-1)*100)+'%');
  $('count').innerHTML=`<b>${pad(i+1)}</b> / ${program.length}`;
  const selected=marks.filter(([step])=>i+1>=step).length-1;
  Array.from($('bookmarks').children).forEach((el,k)=>active(el,k===selected));
  $('prev').disabled=cursor===0;
  $('next').disabled=cursor===frames.length-1;
  active($('byInst'),!byStage);
  active($('byStage'),byStage);
  $('play').innerHTML=icon(playing?'pause':'play');
  $('play').setAttribute('aria-label',playing?'暂停':'播放');
  $('present').classList.toggle('running',presenting);
}

function pause(){
  playing=false;
  clearTimeout(timer);
}
function goto(index){
  pause();
  presenting=false;
  cursor=Math.max(0,Math.min(frames.length-1,index));
  render();
}
function jump(index){
  const t=program[marks[index][0]-1];
  goto(index===0?t.start:t.end);
}
function inspectStage(j){
  byStage=true;
  goto(frames[cursor].t.start+j);
}
function step(dir){
  const {i,t}=frames[cursor];
  if(byStage) goto(cursor+dir);
  else if(dir>0) goto(cursor<t.end?t.end:program[i+1]?.end??cursor);
  else goto(program[i-1]?.end??0);
}
function schedule(){
  clearTimeout(timer);
  const {j}=frames[cursor];
  const duration=byStage?1100:(j===5?450:150);
  timer=setTimeout(()=>{
    cursor++;
    if(cursor===frames.length-1 || (presenting&&cursor===program[47].end)){
      pause();
      presenting=false;
    }
    render();
    if(playing) schedule();
  },duration/Number($('speed').value));
}
function toggle(){
  if(playing) pause();
  else{
    if(cursor===frames.length-1)cursor=0;
    playing=true;
    schedule();
  }
  render();
}
function setMode(stage){
  byStage=stage;
  render();
  if(playing) schedule();
}
function setView(table){
  $('board').hidden=table;
  $('board').style.display=table?'none':'';
  $('signals').hidden=!table;
  active($('showBoard'),!table);
  active($('showSignals'),table);
  render();
}
function present(){
  goto(0);
  presenting=true;
  byStage=false;
  $('speed').value='1';
  setView(false);
  toggle();
}
async function full(){
  try{
    if(document.fullscreenElement) await document.exitFullscreen();
    else await document.documentElement.requestFullscreen();
  }catch{
    $('full').textContent='请按 F11';
  }
}
function help(){
  pause();
  render();
  $('manual').showModal();
}

program.forEach(t=>t.signals=signals(t));
initUI();
$('showBoard').onclick=()=>setView(false);
$('showSignals').onclick=()=>setView(true);
$('signals').onclick=ev=>{
  const el=ev.target.closest('button');
  if(el) inspectStage(Number(el.dataset.stage));
};
$('byInst').onclick=()=>setMode(false);
$('byStage').onclick=()=>setMode(true);
$('timeline').oninput=ev=>goto(program[Number(ev.target.value)-1].end);
$('speed').onchange=()=>{if(playing)schedule(); $('speed').blur();};
$('prev').onclick=()=>step(-1);
$('next').onclick=()=>step(1);
$('play').onclick=toggle;
$('reset').onclick=()=>goto(0);
$('present').onclick=present;
$('full').onclick=full;
$('help').onclick=help;
$('close').onclick=()=>$('manual').close();
$('manual').onclick=e=>{ if(e.target===$('manual')) $('manual').close(); };
document.addEventListener('fullscreenchange',()=>{
  $('full').innerHTML=document.fullscreenElement?icon('shrink')+'退出全屏':icon('full')+'全屏';
});
document.addEventListener('visibilitychange',()=>{
  if(document.hidden&&playing){pause();render();}
});
document.addEventListener('keydown',ev=>{
  if(ev.altKey||ev.ctrlKey||ev.metaKey||$('manual').open||ev.target.tagName==='SELECT') return;
  const key=ev.key.toLowerCase();
  const actions={' ':toggle,arrowright:()=>step(1),arrowleft:()=>step(-1),r:()=>goto(0),
    home:()=>goto(0),end:()=>goto(frames.length-1),f:full,d:present,m:()=>setMode(!byStage),'?':help};
  if(actions[key]){ev.preventDefault();if(!ev.repeat||key.startsWith('arrow'))actions[key]();}
  if(/^[1-5]$/.test(key)) jump(Number(key)-1);
});
render();
