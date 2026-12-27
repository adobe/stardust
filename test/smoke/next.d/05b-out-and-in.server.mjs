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
// Step 5's pages: long, scrolled smoothly by its own style, with a script that never stops, one that measures, and a listener of its own to Back and Forward.
const part = (n) => `<div class="section"><div class="part block" data-block-name="part" data-block-status="loaded"><h2 id="h${n}">Part ${n}</h2><p>Words that make the page long enough to scroll, in part ${n}.</p></div></div>`;
const page = (head = '') => `<!doctype html><html><head><meta charset="utf-8"><title>Tall</title><style>html{scroll-behavior:smooth}body{margin:0;font:16px/1.5 system-ui;background:#fffdf5}header{position:sticky;top:0;z-index:50;padding:20px;background:#dfe7ff}main{display:grid;gap:12px;max-width:1100px;margin:0 auto;padding:24px}.section{padding:90px 40px;background:#eef}footer{padding:40px;background:#ddd}</style>
<script>window.t_ticks=0;(function f(){window.t_ticks+=1;requestAnimationFrame(f);})();window.t_measures=function(){var m=document.querySelector('main');return JSON.stringify([m.offsetWidth,m.offsetHeight,[].slice.call(m.querySelectorAll('.section')).map(function(e){return [e.offsetTop,e.offsetWidth,e.offsetHeight]})]);};window.t_pops=0;addEventListener('popstate',function(){window.t_pops+=1;});</script>${head}</head><body><header>Tall</header><main>${[1, 2, 3, 4, 5, 6].map(part).join('')}</main><footer>The end</footer></body></html>`;
export const pages = {
  '/tall': page(),
  // what makes main, or body, the box that fixed things stand in; a page as tall as the window; one whose html has an overflow of its own
  '/tall-held': page('<style>@keyframes in{from{transform:translateY(20px)}to{transform:none}}main{animation:in .1s both}</style>'),
  '/tall-filter': page('<style>main{filter:brightness(1);will-change:transform;contain:paint}</style>'),
  '/tall-body': page('<style>body{transform:translateY(0)}</style>'),
  '/tall-high': page('<style>html,body{height:100%}body{overflow-x:hidden}</style>'),
  '/tall-own': page('<style>html{overflow-x:hidden;overflow-y:auto}</style>'),
  '/tall-wide': page('<style>html{width:100%}</style>'),
  // one that loads the page again on Back and Forward
  '/tall-loads': page('<script>addEventListener("popstate",function(){location.reload();});</script>'),
  // a site that empties its storage again and again, once told to (window.t_wipe)
  '/tall-wiped': page('<script>window.t_wiped=0;(function w(){if(window.t_wipe){localStorage.clear();sessionStorage.clear();window.t_wiped+=1;}setTimeout(w,20);})();</script>'),
};
