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
// The headers of an answer that carries bytes a person gave (a stored picture), in one place for every host and add-on that serves one.
// Whatever the bytes are, nothing in them runs or loads when the address is opened as a page: no script, no plugin, no frame, no request,
// and no origin of ours (the policy and its sandbox); a browser does not guess another type than the one given; and what is not a plain
// picture (an SVG, any other type) is a download, not a page. As the src of an img or a url() in a style the picture shows as before:
// a policy and a disposition act on a document that is opened, not on a picture drawn in a page.
const PLAIN = /^image\/(png|jpeg|gif|webp)$/;
export const inertHeaders = (type) => ({ 'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; sandbox", 'x-content-type-options': 'nosniff', ...(PLAIN.test(String(type)) ? {} : { 'content-disposition': 'attachment' }) });
// raw: { type, data, immutable } as a handler answers it; cors: the host's own headers
export const rawHeaders = (raw, cors = {}) => ({ 'content-type': raw.type, 'cache-control': raw.immutable ? 'public, max-age=31536000, immutable' : 'no-store', ...cors, ...inertHeaders(raw.type) });
