export const BRIDGE_SCRIPT_VERSION = '1.0.1';
export const BRIDGE_SCRIPT_FILENAME = 'exileflip-trade-bridge.user.js';

export const TAMPERMONKEY_BRIDGE_SCRIPT = `// ==UserScript==
// @name        ExileFlip PoE 2 Trade Bridge
// @namespace   https://exileflip.vercel.app/
// @version     1.0.1
// @description Connects ExileFlip to official PoE 2 Bulk Item Exchange using your browser session (read-only, rate-limit safe).
// @match       https://exileflip.vercel.app/*
// @match       https://*.exileflip.vercel.app/*
// @match       http://localhost:*/*
// @match       http://127.0.0.1:*/*
// @connect     www.pathofexile.com
// @grant       GM_xmlhttpRequest
// @grant       unsafeWindow
// @run-at      document-idle
// ==/UserScript==

(function () {
  'use strict';

  const CHANNEL = 'EXILEFLIP_BRIDGE';
  const VERSION = '1.0.1';
  const ORIGIN = window.location.origin;

  function reply(msg) {
    const target = typeof unsafeWindow !== 'undefined' ? unsafeWindow : window;
    target.postMessage(Object.assign({ channel: CHANNEL }, msg), ORIGIN);
  }

  function safeParseResponse(text, status) {
    const trimmed = (text || '').trim();
    if (!trimmed) return { ok: false, data: null, error: 'Empty response (HTTP ' + status + ')' };
    if (trimmed.startsWith('<')) {
      return {
        ok: false,
        data: null,
        error: status === 403
          ? 'Cloudflare challenge HTML received (HTTP 403)'
          : 'HTML response received instead of JSON (HTTP ' + status + ')'
      };
    }
    try {
      const json = JSON.parse(trimmed);
      return { ok: status >= 200 && status < 300, data: json, error: json && json.error ? (json.error.message || String(json.error)) : undefined };
    } catch (e) {
      return { ok: false, data: null, error: 'Invalid JSON response (HTTP ' + status + ')' };
    }
  }

  function gmRequest(opts, replyType, requestId) {
    GM_xmlhttpRequest({
      method: opts.method,
      url: opts.url,
      headers: opts.headers,
      data: opts.body,
      anonymous: false,
      timeout: 15000,
      onload: function (res) {
        const parsed = safeParseResponse(res.responseText, res.status);
        reply({
          type: replyType,
          requestId: requestId,
          ok: parsed.ok,
          status: res.status,
          data: parsed.data,
          responseHeaders: res.responseHeaders || '',
          error: parsed.error
        });
      },
      onerror: function () {
        reply({ type: replyType, requestId: requestId, ok: false, status: 0, data: null, responseHeaders: '', error: 'Network error contacting pathofexile.com' });
      },
      ontimeout: function () {
        reply({ type: replyType, requestId: requestId, ok: false, status: 0, data: null, responseHeaders: '', error: 'Request timed out (15s)' });
      }
    });
  }

  window.addEventListener('message', function (event) {
    if (event.origin !== ORIGIN) return;
    const msg = event.data;
    if (!msg || msg.channel !== CHANNEL) return;

    if (msg.type === 'PING') {
      reply({ type: 'PONG', version: VERSION });
      return;
    }

    if (msg.type === 'FETCH_STATIC_TAGS' && typeof msg.requestId === 'string') {
      gmRequest({
        method: 'GET',
        url: 'https://www.pathofexile.com/api/trade2/data/static',
        headers: { Accept: 'application/json' }
      }, 'STATIC_TAGS_RESULT', msg.requestId);
      return;
    }

    if (msg.type === 'EXCHANGE_QUERY' && typeof msg.requestId === 'string' && typeof msg.league === 'string') {
      const leagueSlug = encodeURIComponent(msg.league.trim() || 'Standard');
      gmRequest({
        method: 'POST',
        url: 'https://www.pathofexile.com/api/trade2/exchange/' + leagueSlug,
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify(msg.payload || {})
      }, 'EXCHANGE_RESULT', msg.requestId);
    }
  });

  // Proactively announce readiness on page load
  reply({ type: 'PONG', version: VERSION });
})();
`;
