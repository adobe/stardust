/*
 * Copyright 2026 Adobe. All rights reserved.
 * This file is licensed to you under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License. You may obtain a copy
 * of the License at http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software distributed under
 * the License is distributed on an "AS IS" BASIS, WITHOUT WARRANTIES OR REPRESENTATIONS
 * OF ANY KIND, either express or implied. See the License for the specific language
 * governing permissions and limitations under the License.
 */
// Step 3b's page: laid out by its width, with what a picture of it has to get right: a script that reads the width once and again, an opening as
// tall as the window, a sheet filled by a script, a drawing, a picture that fails and says so, parts shown as one scrolls to them.
const tile = (n) => `<div class="tile late"><h3>Tile ${n}</h3><p>Words of the tile ${n}, enough of them to take more than one line.</p></div>`;
const page = `<!doctype html><html lang="en" data-look="calm"><head><meta charset="utf-8"><title>Widths</title><style>
:root{--ground:#fff8ec}html{scroll-behavior:auto}body{margin:0;font:16px/1.5 system-ui;background:var(--ground)}header{padding:18px;background:#dfe7ff}.open{height:100vh;display:grid;place-items:center;background:#cfe3d8}
.tiles{display:grid;grid-template-columns:repeat(3,1fr);gap:20px;padding:40px}.tile{padding:30px;background:#eef;min-height:160px}.late{opacity:0;transform:translateY(20px);transition:opacity .3s}.late.in{opacity:1;transform:none}.wide-only{display:block}h1{font-weight:400}[data-look=calm] h1{color:rgb(20,60,90)}
@media (max-width:800px){.tiles{grid-template-columns:repeat(2,1fr)}}@media (max-width:600px){.tiles{grid-template-columns:1fr}.wide-only{display:none}}</style><style id="filled"></style></head>
<body style="--side:3px"><header><span class="wide-only">Only on a wide window</span></header><main><div class="section open hero"><h1>Notes at every width</h1></div><div class="section"><canvas id="chart" width="200" height="80"></canvas><p class="filled">Coloured by a script's sheet</p><form><input id="field" value="A field"></form><img id="broken" src="/no-such-picture.png" alt="Gone" onerror="window.t_errors=(window.t_errors||0)+1"><iframe id="inner" srcdoc="A frame"></iframe></div><div class="section tiles">${[1, 2, 3, 4, 5, 6].map(tile).join('')}</div></main><footer id="end">The end</footer>
<script>window.t_sniffed=[innerWidth];addEventListener('resize',function(){window.t_sniffed.push(innerWidth)});document.documentElement.classList.add(innerWidth<600?'small':'large');
document.getElementById('filled').sheet.insertRule('.filled{color:rgb(1,2,3)}');var c=document.getElementById('chart').getContext('2d');c.fillStyle='#c00';c.fillRect(0,0,200,80);
window.t_clicks=0;document.body.addEventListener('click',function(){window.t_clicks+=1});
new IntersectionObserver(function(l,o){l.forEach(function(e){if(e.isIntersecting){e.target.classList.add('in');o.unobserve(e.target)}})}).observe(document.querySelector('.late'));</script></body></html>`;
// what counts a visit: a picture of one pixel by what came, by its attributes, stretched to hold a place open; beside them
// a picture of the page's own
const counted = `<script>window.t_counted=0;window.t_count=function(){[['a',''],['b',' width="1" height="1"'],['held',' style="width:120px;height:4px"']].forEach(function(x){var s=document.createElement('span');s.innerHTML='<img id="'+x[0]+'" alt=""'+x[1]+'>';var i=s.firstChild;i.onload=function(){window.t_counted+=1};i.src='/pixel?ev='+x[0];document.body.appendChild(i);});var p=document.createElement('img');p.id='photo';p.alt='A photo';p.src='data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="40" height="30"/>');document.querySelector('main').appendChild(p);};</script></body>`;
export const pages = {
  '/widths': page,
  '/widths-counted': page.replace('</body>', () => counted),
  '/pixel': (req, res) => { res.writeHead(200, { 'content-type': 'image/gif', 'cache-control': 'no-store' }); res.end(Buffer.from('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7', 'base64')); return true; },
};
