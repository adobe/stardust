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
// A page whose own text holds what the server does not keep: an HTML comment, a link that runs a script. And a round picture.
const pic = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="200" height="200"><rect width="100%" height="100%" fill="#c7d2fe"/></svg>')}`;
export const pages = {
  '/hand-odd': `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Odd words</title><style>body{margin:0;font:16px/1.5 system-ui;color:#243047}main>.section{padding:40px 60px}h1{font-size:40px;margin:0 0 16px}p{margin:0 0 12px}.round{display:block;width:200px;height:200px;border-radius:50%}</style></head><body><header></header><main><div class="section hero"><h1>Odd words</h1><p class="noted">Words with a <!-- note --> comment.</p><p class="press">Press <a href="javascript:void(0)">here</a> or there.</p><img class="round" alt="Round" src="${pic}"></div></main><footer></footer></body></html>`,
};
const last = (req) => { const m = (req.messages || []).filter((x) => x.role === 'user').at(-1)?.content; return typeof m === 'string' ? m : (m || []).map((x) => x.text || '').join('\n'); };
export const answers = [
  (req, how) => { if (!/zz-uthin/.test(last(req))) return undefined; return how === 'create' ? undefined : '<title>The picture</title>\n<did>Made it a little lighter</did>\n<note>A little lighter.</note>\n<patch>{"ops":[{"op":"style","css":".round { opacity: 0.9; }"}]}</patch>'; },
];
