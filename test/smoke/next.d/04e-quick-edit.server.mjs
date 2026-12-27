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
// What the quick edit is answered on the page of by-hand (/hand, 04c): the heading's sliders after a moment, none for the words under the second
// heading, with a sentence. Every other part gets the server's fixed answer: its size.
export const answers = [
  (req, how) => {
    if (how !== 'create' || !JSON.stringify(req.system || '').includes('they have just selected')) return undefined;
    const s = JSON.stringify(req.messages);
    const part = /The part \((.*?)\):/.exec(s)?.[1];
    const row = (label, property, unit, min, max, step) => ({ label, selector: part, property, unit, min, max, step, why: '' });
    if (s.includes('>Forty is where it starts<')) return { text: JSON.stringify({ tuners: [row('Size', 'font-size', 'px', 12, 36, 1), row('Weight', 'font-weight', '', 100, 900, 100), row('Colour', 'color', '', 0, 0, 0)] }), wait: 900 };
    if (s.includes('>Words that are not touched')) return '{"tuners":[],"none":"These words follow the page’s own."}';
    return undefined;
  },
];
