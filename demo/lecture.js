const $=id=>document.getElementById(id);
const {examples,questions,program,code}=data;
const names=['取指','译码','执行','访存','写回','更新 PC'];
const terms=['Fetch','Decode','Execute','Memory','Write back','PC update'];
const meaning=['拆出指令字段','读取源寄存器','运算或判断条件','读写数据内存','写入目标寄存器','选择下条指令'];
const opcodes=['halt','nop','rrmovq / cmovXX','irmovq','rmmovq','mrmovq','OPq','jXX','call','ret','pushq','popq'];
const groups=[
  ['系统控制',[0,1],'停在当前地址，或前进一个字节。'],
  ['数据传送',[2,3,4,5],'在立即数、寄存器与内存之间传送数据。'],
  ['算术与逻辑',[6],'计算结果，并设置 ZF、SF 和 OF。'],
  ['控制转移',[7,8,9],'选择顺序地址、跳转目标或栈中的返回地址。'],
  ['栈操作',[10,11],'每次移动栈指针 8 字节，保存或取回一个值。']
];
const lessons=[
  '取指一旦识别 halt，立即记录 HLT，后五个阶段不再执行。',
  'nop 只占一个字节。PC 前进一字节，寄存器、内存和条件码都不变。',
  'rrmovq 总是传送，cmove 只有在 ZF 为 1 时才写回。按 Z 切换条件。',
  '立即数来自指令自身。取指读到 valC，执行阶段把它交给写回通路。',
  '存数时，valE 是地址，valA 才是写进内存的数据。',
  '取数时，ALU 算出地址。写回寄存器的值来自内存读出的 valM。',
  '结果写入第二个操作数。只有 OPq 更新条件码，地址计算不会改写它们。',
  'cmove 用条件控制写回，je 用同一条件选择下一条指令。按 Z 切换条件。',
  'call 同时用到两个地址。把顺序地址 valP 压入栈，跳到目标 valC。',
  'ret 从旧栈顶取回返回地址 valM，同时把栈指针加 8。',
  '压栈先算出新栈顶，再向新地址写入译码时读出的值。',
  '弹栈从旧栈顶读取，写回阶段同时更新 %rsp 和目标寄存器。'
];
const hx=(n,w=3)=>n<0?'−'+hx(-n,w):'0x'+n.toString(16).toUpperCase().padStart(w,'0');
const val=n=>n<0?String(n).replace('-','−'):n<100?String(n):hx(n);
const op=n=>'0x'+n.toString(16).toUpperCase();
const two=n=>String(n).padStart(2,'0');
const btn=(text,action,arg='',on=false)=>`<button data-action="${action}" data-n="${arg}" aria-pressed="${on}">${text}</button>`;
const route=[1,0,3,4,5,6,2,7,10,11,8,9];
let page=0, selected=1, variant=0, step=0, index=0, quiz=0, revealed=false;
let playing=false,timer,autoBreak=false,unit='指令',speed=1;
const sample=()=>page===3?program[index]:examples[selected][variant];

function init(){
  $('ribbon').innerHTML=names.map((name,j)=>btn(`${drawing(j)}<strong>${two(j+1)}　${name}</strong><small>${meaning[j]}</small>`,'preview',j)).join('');
  $('families').innerHTML=groups.map(([group,ids,desc],i)=>`
    <div><h3><small>${two(i+1)}</small>${group}</h3><div>${ids.map(n=>btn(opcodes[n],'pick',n)).join('')}</div><p>${desc}</p></div>`).join('');
  $('keys').innerHTML=[['← →','前后讲解节点'],['↑ ↓','后退或前进一步'],['空格','播放、暂停或揭晓'],['1–4','跳至相应章节'],['D','从头演示递归'],['F','全屏'],['R','重置当前演示'],['Z','切换 cmove 或 je 的 ZF']].map(([k,d])=>`<div><kbd>${k}</kbd> ${d}</div>`).join('');
  document.querySelectorAll('nav button').forEach((el,i)=>el.onclick=()=>go(i));
  document.querySelectorAll('#quizTabs button').forEach((el,i)=>el.onclick=()=>go(2,i));
}

// 按指令语义选择可见数据，所有数值来自执行记录。空操作和提前停机分开展示。
function explain(t){
  const {icode:k,ifun:f,rA,rB,valA:a,valB:b,valC:c,valP:p,valE:e,valM:m,access,stages}=t;
  const rows=[], put=(line,detail)=>rows.push({line,detail});
  if(!k)return [{line:'STAT ← HLT',detail:'PC 停在 '+hx(t.before.pc)}];
  const stack=k>=8, fromStack=k===9||k===11;
  const hasC=[3,4,5,7,8].includes(k);
  put('valP = '+hx(p)+(hasC?'　valC = '+([7,8].includes(k)?hx(c):val(c)):''),
    'icode '+op(k)+'　ifun '+op(f)+(rA?'　rA %'+rA:'')+(rB?'　rB %'+rB:''));
  const A=fromStack?'rsp':[2,4,6,10].includes(k)?rA:null;
  const B=stack?'rsp':[4,5,6].includes(k)?rB:null;
  const format=(reg,v)=>['rsp','rdi'].includes(reg)?hx(v):val(v);
  put([A&&'%'+A+' → valA',B&&'%'+B+' → valB'].filter(Boolean).join('　'),
    [A&&'valA = '+format(A,a),B&&'valB = '+format(B,b)].filter(Boolean).join('　'));
  if(k===2)put('valA → valE = '+val(e),'Cnd = '+Number(t.Cnd)+(f?'　取决于 ZF':'　无条件传送'));
  else if(k===3)put('valC → valE = '+format(rB,e),'立即数直通，保留条件码');
  else if(k===4||k===5)put(hx(b)+' + '+val(c)+' → valE = '+hx(e),'基址 valB + 位移 valC');
  else if(k===6){
    const {ZF,SF,OF}=stages[2].cc;
    put('valB '+['+','−','&','⊕'][f]+' valA → valE = '+val(e),'ZF = '+ZF+'　SF = '+SF+'　OF = '+OF);
  }else if(k===7)put((f===1?'(SF ⊕ OF) ∨ ZF':f?'ZF':'1')+' → Cnd = '+Number(t.Cnd),t.Cnd?'选择跳转目标':'选择顺序地址');
  else if(stack)put(hx(b)+(fromStack?' + 8':' − 8')+' → valE = '+hx(e),'新栈顶已算出，%rsp 尚未写回');
  else put('');
  if(access){
    const [mode,at,v]=access;
    const address='M['+hx(at)+']';
    const s=[8,9].includes(k)?hx(v):val(v);
    if(mode==='write')put((k===8?'valP':'valA')+' = '+s+' → '+address,k===8?'把顺序地址作为返回地址保存':'按 valE 指定的地址写入 8 字节');
    else put(address+' → valM = '+s,fromStack?'用 valA 读取旧栈顶':'用 valE 读取有效地址');
  }else put('');
  if(stack)put('%rsp ← '+hx(e)+(k===11?'　%'+rA+' ← '+val(m):''),k===11?'先写 valE，再写 valM':'valE 写回栈指针');
  else if(k===5)put('valM → %'+rA+' = '+val(m),'读出的数据写入寄存器');
  else if(k===2&&!t.Cnd)put('Cnd = 0，取消写回','%'+rB+' 保留原值 '+val(t.before.regs[rB]));
  else if([2,3,6].includes(k))put('valE → %'+rB+' = '+format(rB,e),'原值 '+format(rB,t.before.regs[rB]));
  else put('');
  const src=k===9?'valM':k===8||(k===7&&t.Cnd)?'valC':'valP';
  put(src+' → PC = '+hx(stages[5].pc),{valM:'从栈中取回的返回地址',valC:'指令中的目标地址',valP:'顺序执行下一条指令'}[src]);
  return rows;
}

function rail(t){
  if(page===1){
    return '<h2>指令集 <small>ICODE</small></h2><div class="menu">'+groups.map(([g,ids])=>
      '<h4>'+g+'</h4>'+ids.map(k=>btn('<small>'+op(k)+'</small>'+opcodes[k],'pick',k,k===selected)).join('')).join('')+'</div>';
  }
  return '<h2>汇编程序 <small>asumr.yo</small></h2><div class="menu code">'+Object.entries(code).map(([pc,str])=>
    btn('<small>'+hx(+pc)+'</small>'+str.replace(/,\s*/g,', '),'locate',pc,+pc===t.before.pc)).join('')+'</div>';
}

function choices(){
  if(page===3)return '<span>指令 '+two(index+1)+' / 63</span>';
  const tabs={2:['rrmovq','cmove · ZF=1','cmove · ZF=0'],6:['addq','subq','andq','xorq'],7:['je · ZF=1','je · ZF=0','jmp']};
  return tabs[selected]?.map((s,i)=>btn(s,'variant',i,i===variant)).join('')||'<span>icode '+op(selected)+'</span>';
}

function flags(s){
  return '<div class="flags">'+Object.entries(s.cc).map(([key,v])=>`<span>${key} <b class="${v?'set':''}">${v}</b></span>`).join('')+'</div>';
}
function inspection(t,s){
  const before=t.before;
  const line=(key,l,r)=>`<div class="metric ${l!==r?'changed':''}"><span>${key}</span><code>${l}</code><i>→</i><code>${r}</code></div>`;
  const regs=['rax','rdx','rbx','rsp'];
  let html='<h2>机器状态 <small>'+ (s.stat===2?'HLT':'AOK')+'</small></h2>';
  html+='<div class="legend"><span>指令前</span><span>当前</span></div>';
  html+=line('PC',hx(before.pc),hx(s.pc))+regs.map(n=>line('%'+n,val(before.regs[n]),val(s.regs[n]))).join('');
  html+='<h4>条件码</h4>'+flags(s)+'<h4>数据内存</h4>';
  if(t.access){
    const [mode,at,v]=t.access;
    const prev=t.memBefore[at]||0;
    const show=[8,9].includes(t.icode)?hx:val;
    html+=line('M['+hx(at)+']',show(prev),show(mode==='write'&&step>=3?v:prev));
    html+='<p>'+(mode==='write'?'写入':'读取')+' 8 字节 · '+(step<3?'等待访存':'访存完成')+'</p>';
  }else html+='<p>本条指令不访问数据内存。</p>';
  return html;
}

// 保留已弹出的内存字，显式追踪写零的槽位。
let depth=0, words={};
program.forEach(t=>{
  t.asm=code[t.before.pc];
  t.frames=t.stages.map((s,j)=>{
    if(j===3&&t.access?.[0]==='write'){
      const [,at,v]=t.access;
      words={...words,[at]:{v,ret:t.icode===8}};
    }
    if(j===5&&t.icode===8&&s.pc===0x56)depth++;
    if(j===5&&t.icode===9&&depth)depth--;
    return {depth,words};
  });
});
function stack(t,s){
  const frame=t.frames[step],sp=s.regs.rsp;
  return '<h2>调用栈 <small>深度 '+frame.depth+' / 5</small></h2><div class="slots">'+repeat(10,i=>{
    const at=504-i*8, slot=frame.words[at],access=step===3&&t.access?.[1]===at;
    const dim=at<sp&&!access;
    return `<div class="${slot&&!dim?slot.ret?'ret':'save':''} ${access?'touch':''} ${sp===at?'top':''}"><span>${hx(at)}</span>
      <code>${slot?slot.ret?'RET':'%rbx':''}</code><b>${slot?slot.ret?hx(slot.v):hx(slot.v,12).slice(2):'—'}</b></div>`;
  })+'</div><div class="row stackfoot">%rsp '+hx(sp)+'<span>已用 '+(sp?512-sp:0)+' B</span></div>';
}

function liveRegs(t,s){
  return ['rax','rbx','rdi','rsi','r10','rsp'].map((n,i)=>{
    const v=s.regs[n], changed=v!==t.before.regs[n];
    const number=i<2?hx(v,12).slice(2).match(/.{4}/g).join(' '):hx(v);
    return `<span>%${n}<b class="${changed?'changed':''}">${number}</b></span>`;
  }).join('')+flags(s);
}

function renderLab(){
  const t=sample(),s=t.stages[step],rows=explain(t);
  const railKey=page+'-'+(page===1?selected:index);
  if($('catalog').dataset.key!==railKey){
    $('catalog').dataset.key=railKey;
    $('catalog').innerHTML=rail(t);
    const menu=$('catalog').querySelector('.menu'),current=menu.querySelector('[aria-pressed=true]');
    if(current.offsetTop+current.offsetHeight>menu.clientHeight)menu.scrollTop=current.offsetTop-menu.clientHeight/2;
  }
  $('asm').textContent=t.asm;
  $('length').textContent=hx(t.before.pc)+' · '+t.bytes.length/2+' B';
  $('machine').textContent=t.bytes.toUpperCase().match(/../g).join(' ');
  $('options').innerHTML=choices();
  const idle=['','无需读取源寄存器','无需计算','无需读写数据内存','无需写回寄存器'];
  $('stages').style.setProperty('--stage',step);
  $('stages').innerHTML=names.map((name,j)=>{
    const row=rows[j], muted=!row?.line;
    return `<button data-action="stage" data-n="${j}" ${!row?'disabled':''} class="${muted?'idle':''} ${step>j?'done':''}" aria-pressed="${step===j}">
      <span class="num">${j+1}</span>${drawing(j)}
      <span class="stageName">${name}<small>${terms[j]}</small></span>
      <span class="expression">${row?(row.line||idle[j]):'已停机'}<small>${row?.detail||''}</small></span>
    </button>`;
  }).join('');
  $('inspect').innerHTML=page===1?inspection(t,s):stack(t,s);
  $('below').innerHTML=page===1?'<b>讲解要点</b><span>'+lessons[selected]+'</span>':liveRegs(t,s);
}

function showQuiz(){
  const t=questions[quiz], old=hx(t.before.regs.rsp);
  document.querySelectorAll('#quizTabs button').forEach((el,i)=>el.setAttribute('aria-pressed',i===quiz));
  $('quizSource').textContent=(quiz?'poptest.yo':'pushquestion.yo')+'　/　'+hx(t.before.pc);
  $('quizAsm').textContent=quiz?'popq %rsp':'pushq %rsp';
  $('given').textContent='%rsp = '+old+(quiz?'　 M['+old+'] = '+hx(t.valM):'');
  $('ask').textContent=quiz?'写回结束后，%rsp 是多少？':'压入内存的是旧栈顶，还是新栈顶？';
  $('choices').innerHTML=[hx(t.valE),hx(quiz?t.valM:t.valA)].map((v,i)=>btn(v,'guess',i)).join('');
  $('feedback').textContent='选择一个值，或按空格查看结果。';
  const writes=t.rspWrites.slice(-2);
  const actions=quiz?[
    [2,'执行',old+' + 8 → valE = '+hx(t.valE)],
    [3,'访存','M['+old+'] → valM = '+hx(t.valM)],
    [4,'写回 E','%rsp ← '+hx(writes[0])],
    [4,'写回 M','%rsp ← '+hx(writes[1])]
  ]:[
    [1,'译码','valA = valB = '+old],
    [2,'执行',old+' − 8 → valE = '+hx(t.valE)],
    [3,'访存','M['+hx(t.access[1])+'] ← '+hx(t.access[2])],
    [4,'写回','%rsp ← '+hx(t.stages[4].regs.rsp)]
  ];
  $('sequence').innerHTML=actions.map(([j,title,expression],i)=>`<div style="--i:${i}">${drawing(j)}<b>${title}</b><code>${expression}</code></div>`).join('');
  $('moral').textContent=quiz?'两个写回目标都指向 %rsp。先写 valE，再写 valM，内存读出的值最终保留。':'译码时就把旧 %rsp 存进 valA。访存用新栈顶作地址，用旧栈顶作数据。';
  resetQuiz();
}
function resetQuiz(){
  revealed=false;
  $('experiment').classList.remove('revealed');
  $('choices').querySelectorAll('button').forEach(el=>el.className='');
  $('feedback').textContent='选择一个值，或按空格查看结果。';
  $('replay').disabled=true;
}
function reveal(guess){
  if(revealed)return;
  revealed=true;
  $('experiment').classList.add('revealed');
  const buttons=$('choices').children;
  buttons[1].className='right';
  if(guess===0)buttons[0].className='wrong';
  $('feedback').textContent=(guess===1?'预测正确。':guess===0?'再看一次先后顺序。':'')+(quiz?'最终 %rsp = ':'实际压入 ')+buttons[1].textContent+'。';
  $('replay').disabled=false;
  controls();
}

function controls(){
  $('location').innerHTML='<b>'+two(page+1)+'</b> / 04　'+['指令分类','六阶段执行','实现心得','递归求和'][page];
  $('back').disabled=page===0;
  $('forward').textContent=['开始讲解',route.indexOf(selected)===route.length-1?'实现心得':'下一示例',!revealed?'揭晓结果':quiz?'递归求和':'弹栈问题','主板演示'][page]+'  →';
  let tools='';
  if(page===1||page===3){
    tools=btn('↺','reset')+btn('◀','prev')+btn(playing?'Ⅱ 暂停':'▶ 播放','play')+btn('▶','next');
    if(page===1)tools+='<span>阶段 '+(step+1)+' / '+sample().stages.length+'</span>';
    else tools+=btn(unit,'unit')+`<input type="range" min="1" max="63" aria-label="定位指令" value="${index+1}">`+btn('从头演示','start');
    tools+=btn(speed+'×','speed');
  }else if(page===2)tools='<span>问题 '+(quiz+1)+' / 2</span>';
  else tools='<span>选择任一指令，查看六阶段数据流</span>';
  $('controls').innerHTML=tools;
  if(page===1||page===3){
    $('controls').querySelector('[data-action=prev]').disabled=step===0&&(page===1||index===0);
    $('controls').querySelector('[data-action=next]').disabled=atEnd();
    $('controls').querySelector('[data-action=play]').disabled=page===1&&selected===0;
  }
  const descriptions={reset:'重置',prev:'上一步',next:'下一步',unit:'切换单步粒度',speed:'切换播放速度',start:'从头播放，在第 48 步暂停'};
  $('controls').querySelectorAll('button').forEach(el=>el.title=descriptions[el.dataset.action]||el.textContent);
}

function render(){
  document.querySelectorAll('nav button').forEach((el,i)=>el.setAttribute('aria-pressed',page===i));
  $('intro').hidden=page!==0;
  $('lab').hidden=page!==1&&page!==3;
  $('lab').classList.toggle('recursive',page===3);
  $('insight').hidden=page!==2;
  if(page===1||page===3)renderLab();
  if(page===2)showQuiz();
  controls();
}

function stop(){playing=false;clearTimeout(timer);}
function go(where,n=where===1?1:0){
  stop();
  page=where;step=0;variant=0;index=0;autoBreak=false;speed=1;unit='指令';
  if(page===1){selected=n;variant=n===2?1:0;}
  if(page===2)quiz=n;
  render();
}
function navigate(dir){
  if(page===0){if(dir>0)go(1,route[0]);return;}
  if(page===1){
    const k=route.indexOf(selected);
    const next=route[k+dir];
    if(next!==undefined)go(1,next);else go(dir>0?2:0);
  }else if(page===2){
    if(dir>0&&!revealed){reveal();return;}
    if(quiz+dir===-1)go(1,9);
    else if(quiz+dir===2)go(3);
    else go(2,quiz+dir);
  }else if(dir<0)go(2,1);
  else location.href='asumr.html#start';
}
function atEnd(){
  return step===sample().stages.length-1&&(page===1||index===program.length-1);
}
function advance(dir,manual=false){
  if(manual&&page===3&&unit==='指令'){
    if(dir<0&&index===0){step=0;return;}
    if(dir<0||step===sample().stages.length-1)index=Math.max(0,Math.min(program.length-1,index+dir));
    step=sample().stages.length-1;
  }else if(step+dir>=0&&step+dir<sample().stages.length)step+=dir;
  else if(page===3&&dir>0&&index<62){index++;step=0;}
  else if(page===3&&dir<0&&index>0){index--;step=sample().stages.length-1;}
}
function tick(){
  const ms=page===1||unit==='阶段'?1350:step===5?450:150;
  timer=setTimeout(()=>{
    advance(1);
    if(atEnd()||(page===3&&autoBreak&&index===47&&step===5)){stop();autoBreak=false;}
    render();
    if(playing)tick();
  },ms/speed);
}
function play(){
  if(page===0){go(1,1);return;}
  if(page===2){if(!revealed)reveal();else navigate(1);return;}
  if(playing)stop();
  else{
    if(atEnd()){index=0;step=0;}
    if(!atEnd()){playing=true;tick();}
  }
  render();
}
function start(){go(3);autoBreak=true;play();}
function action(name,n){
  if(name==='play'){play();return;}
  if(name==='speed'){speed=({'0.5':1,1:2,2:4,4:0.5})[speed];controls();return;}
  if(name==='guess'){reveal(n);return;}
  stop();
  if(name==='preview'){go(1,8);step=n;}
  if(name==='pick'){go(1,n);return;}
  if(name==='variant')variant=n;
  if(name==='stage'){step=n;unit='阶段';}
  if(name==='locate'){
    const match=program.findIndex((t,i)=>i>index&&t.before.pc===n);
    index=match<0?program.findIndex(t=>t.before.pc===n):match;
    step=0;
  }
  if(name==='reset'){step=index=0;autoBreak=false;}
  if(name==='start'){start();return;}
  if(name==='unit')unit=unit==='指令'?'阶段':'指令';
  if(name==='prev'||name==='next')advance(name==='next'?1:-1,true);
  render();
}
document.addEventListener('click',ev=>{
  const el=ev.target.closest('button[data-action]');
  if(el)action(el.dataset.action,Number(el.dataset.n));
});
$('controls').oninput=ev=>{
  if(ev.target.type!=='range')return;
  stop();index=Number(ev.target.value)-1;step=sample().stages.length-1;
  renderLab();
  $('controls').querySelector('[data-action=play]').textContent='▶ 播放';
  $('controls').querySelector('[data-action=prev]').disabled=false;
  $('controls').querySelector('[data-action=next]').disabled=atEnd();
};
$('help').onclick=()=>{stop();controls();$('guide').showModal();};
$('close').onclick=()=>$('guide').close();
$('full').onclick=async()=>{
  try{if(document.fullscreenElement)await document.exitFullscreen();else await document.documentElement.requestFullscreen();}
  catch{$('full').textContent='F11';}
};
$('back').onclick=()=>navigate(-1);
$('forward').onclick=()=>navigate(1);
$('replay').onclick=()=>{resetQuiz();controls();};
document.addEventListener('visibilitychange',()=>{if(document.hidden){stop();controls();}});
document.addEventListener('keydown',ev=>{
  if(ev.ctrlKey||ev.altKey||ev.metaKey||$('guide').open)return;
  const k=ev.key.toLowerCase();
  if(/^[1-4]$/.test(k)){go(Number(k)-1,k==='2'?1:0);return;}
  const keys={arrowright:()=>navigate(1),arrowleft:()=>navigate(-1),pageup:()=>navigate(-1),pagedown:()=>navigate(1),
    ' ':play,d:start,f:()=>$('full').click(),r:()=>action('reset'),'?':()=>$('help').click()};
  if(page===1||page===3){keys.arrowup=()=>action('prev');keys.arrowdown=()=>action('next');}
  if(page===1&&selected===2)keys.z=()=>action('variant',variant===1?2:1);
  if(page===1&&selected===7)keys.z=()=>action('variant',variant===0?1:0);
  if(keys[k]){ev.preventDefault();if(!ev.repeat||['arrowup','arrowdown'].includes(k))keys[k]();}
});
init();render();

