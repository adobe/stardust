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
// Who is asking. An auth is { config, user(ctx, req), route?(req, ctx), open?(route), message?, forwarded? }:
//   config   what the overlay and the extension are told at GET /api/auth/config: { required, signIn } (an object, or a function of ctx)
//   user     the person behind a request; null (401 when the route needs a person); or a refusal: an Error, or an object/function with its
//            own `error`. A refusal's status is an integer from 400 through 599, else 401; its text is a non-empty string `error`, else
//            `message` (or the default). An Error's message is not shown
//   route    the auth's own routes (e.g. trading a sign-in token for a session); null when the route is not its own
//   open     routes it lets through without a person
//   forget   ends every session of a person (who deletes everything of theirs): the number ended; absent when the auth keeps none
//   forwarded  promises that every string req.bearer uses forwardedAuth's own user and route, never another auth, so each accepted identity
//              is checked with IMS; the host cannot check it. A spread carries the mark; replacing user or route takes the promise over
// The core ships three: anonymous (here), imsAuth (auth-ims.mjs: sessions from IMS tokens), and forwardedAuth (auth-forwarded.mjs: an IMS
// token added by a trusted forwarding service). Anonymous asks for no sign-in; threads and versions are still kept per browser ("space"), so two visitors never see each other's
// comments. It answers this computer only: the host says whether a request is local (req.local: the Node host checks where it comes from;
// a Worker's never is), and a request that is not is refused, unless whoever deploys it opens it on purpose: a passcode (SL_CODE, asked for
// every model call) or SL_OPEN=1 (anyone may use it, and spend its model key). A host that does not say (req.local undefined) is trusted.
const openToAll = (ctx) => ctx?.env?.SL_OPEN === '1' || !!ctx?.env?.SL_CODE;
export function anonymous() {
  return { config: { required: false, signIn: null },
    message: 'This Stardust server answers its own computer only. Whoever runs it can open it to others with a passcode (SL_CODE) or SL_OPEN=1.',
    user: async (ctx, req) => (req?.local === false && !openToAll(ctx) ? null : { email: '', name: '', first: '', via: 'anonymous' }) };
}
