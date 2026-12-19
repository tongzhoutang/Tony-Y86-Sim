// 六幅插图共用纸面和排线纹理。大图用于概览，小图标识纵向通路。
const repeat=(n,draw)=>Array.from({length:n},(_,i)=>draw(i)).join('');
const paint=['#cf714e','#759687','#dfa744','#87a5bc','#bc8979','#89a379'];
const parts=[
  // 取指，指令纸带
  `<g transform="rotate(-10 80 50)">
    <path fill="#fff9e9" d="M29 23h86l17 18v40H29z"/><path d="M115 23v18h17" fill="#d9cdb1"/>
    <path d="M29 34h83M29 70h103"/>
    ${repeat(12,i=>`<circle cx="${36+i*8}" cy="75" r="1.7" fill="#383831" stroke="none"/>`)}
    ${repeat(6,i=>`<path d="M${38+i*12} 44v17m3-17v17m5-17v17"/>`)}
    <path d="M19 86h104M26 90h92"/></g>
    <path fill="#262622" d="M103 53h42v9h-42v8L85 57l18-12z"/> `,
  // 译码，成组寄存器
  `<g transform="translate(6 -2)">
    ${repeat(4,i=>`<g transform="translate(0 ${i*15})"><path d="M25 32l28-15h67L93 32z" fill="#faf9ed"/>
    <path d="M25 32h68v10H25z" fill="${i===2?'#759687':'#fcf7e9'}"/>
    <path d="M93 32l27-15v10L93 42z" fill="url(#etch)"/>
    ${repeat(6,k=>`<path d="M${32+k*7} 35v4"/>`)}<path d="M79 37h8"/></g>`)}
    <path d="M130 20v58m-5-5 5 5 5-5"/></g>`,
  // 执行，ALU 轮廓
  `<path d="M25 28h36l15 18 15-18h36l-25 55H50z" fill="url(#etch)" transform="translate(5 6)"/>
    <path d="M25 28h36l15 18 15-18h36l-25 55H50z" fill="#fff9eb"/>
    <path d="M43 12v15m-4-6 4 6 4-6M109 12v15m-4-6 4 6 4-6M76 84v14"/>
    <path d="M62 61h28M76 48v26" stroke-width="5"/>`,
  // 访存，双列直插式封装
  `<g transform="rotate(-13 80 50)">
    ${repeat(10,i=>`<path d="M${36+i*10} 30V18h4v12m-4 42v12h4V72" fill="#f6f0de"/>`)}
    <path d="M27 34h106v40H27z" fill="url(#etch)"/><path d="M27 29h106v40H27V55a7 7 0 0 0 0-14Z" fill="#fbf6e7"/>
    <path d="M40 35h86v27H40" stroke-width=".9"/><circle cx="42" cy="57" r="2"/>
    <text x="82" y="55" fill="#181811" text-anchor="middle" stroke="none" font-family="Consolas,monospace" font-weight="bold" font-size="18">MEM</text></g>`,
  // 写回，两条写端口
  `<g transform="translate(0 3)">
    <path d="M30 60h98v20H30z" fill="url(#etch)"/><path d="M26 55h98v20H26z" fill="#fff9eb"/>
    ${repeat(7,i=>`<path d="M${38+i*12} 55v20"/>`)}
    <path d="M18 11h40v25h8L51 51 36 36h9V23H18z" fill="#faf5e5"/>
    <path d="M134 11H94v25h-8l15 15 15-15h-9V23h27z" fill="#35342d"/>
    <path d="M39 87h80M49 91h65"/></g>`,
  // PC 选择器
  `<path d="M39 23H80L112 49 80 75H39z" fill="url(#etch)" transform="translate(5 6)"/>
    <path d="M39 23H80L112 49 80 75H39z" fill="#fff9eb"/>
    <path d="M14 33h24M14 49h24M14 65h24M112 49h30m-7-6 7 6-7 6M100 28C96 2 21 4 21 27m-4-7 4 7 7-5"/>
    <text x="66" y="57" font-size="23" font-weight="bold" stroke="none" fill="#201f19" text-anchor="middle" font-family="Consolas,monospace">PC</text>`
];
function drawing(i){
  return `<svg class="figure" viewBox="0 0 156 104" aria-hidden="true">
    <g transform="rotate(${i%2?9:-7} 78 52)">
      <path d="M30 12L131 9 134 84 118 91 23 88Z" fill="${paint[i]}" opacity=".8"/>
      <path d="M30 12L131 9 134 84 118 91 23 88Z" fill="url(#speck)"/>
    </g>
    <g fill="none" stroke="#21221e" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.9">${parts[i]}</g></svg>`;
}
document.getElementById('mark').innerHTML=`<defs>
  <pattern id="etch" patternUnits="userSpaceOnUse" width="4" height="4"><rect width="4" height="4" fill="#eae2ce"/><path d="M-1 5L5-1" stroke="#32322b" stroke-width="1.6"/></pattern>
  <pattern id="speck" width="4" height="4" patternUnits="userSpaceOnUse"><circle cx="2" cy="2" r=".8" fill="#3c3020" opacity=".27"/></pattern>
  </defs>`+repeat(10,i=>`<path d="M${3+i*2.5} 36L${4+i*2.5} 23L${18+i*2.5} 16L${19+i*2.5} 3" stroke="currentColor" fill="none" stroke-width="1.75"/>`);
