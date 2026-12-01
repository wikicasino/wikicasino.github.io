// ==UserScript==
// @name         Wikiparis – pont WikiMasters
// @namespace    https://julesdev3001.github.io/wikiparis/
// @version      1.2.0
// @description  Permet à l'Admin Wikiparis de synchroniser ta collection WikiMasters et de créer les échanges des cartes gagnées.
// @match        https://julesdev3001.github.io/wikiparis/*
// @grant        GM_xmlhttpRequest
// @connect      www.wiki-masters.com
// @run-at       document-idle
// @updateURL    https://julesdev3001.github.io/wikiparis/wikiparis.user.js
// @downloadURL  https://julesdev3001.github.io/wikiparis/wikiparis.user.js
// ==/UserScript==
(function () {
  'use strict';
  var BASE = 'https://www.wiki-masters.com';
  // Seules ces requêtes sont autorisées (collection, amis, prix, échanges)
  var ALLOWED = [
    /^GET \/api\/my-collection(\/stats)?\?[\w=&]*$/,
    /^GET \/api\/friends$/,
    /^GET \/api\/profile\/[^\/?#]+\/collection\?page=0$/,
    /^GET \/api\/trades\?active=1$/,
    /^PATCH \/api\/trades\/[\w-]+$/,
    /^GET \/api\/marketplace\/cards\/[\w-]+\/price-history$/,
    /^POST \/api\/trades$/
  ];
  function reply(o) { window.postMessage(o, location.origin); }
  window.addEventListener('message', function (e) {
    if (e.origin !== location.origin || !e.data || typeof e.data !== 'object') return;
    var d = e.data;
    if (d.type === 'wpx-ping') { reply({ type: 'wpx-ready', version: '1.2.0' }); return; }
    if (d.type !== 'wpx-req') return;
    var method = String(d.method || 'GET').toUpperCase();
    var path = String(d.path || '');
    if (!ALLOWED.some(function (r) { return r.test(method + ' ' + path); })) {
      reply({ type: 'wpx-res', id: d.id, status: 0, text: 'Requête non autorisée' });
      return;
    }
    GM_xmlhttpRequest({
      method: method,
      url: BASE + path,
      timeout: 30000,
      headers: d.body ? { 'Content-Type': 'application/json' } : {},
      data: d.body ? JSON.stringify(d.body) : undefined,
      onload: function (r) {
        var ct = ((r.responseHeaders || '').match(/content-type:\s*([^\r\n]*)/i) || [])[1] || '';
        reply({ type: 'wpx-res', id: d.id, status: r.status, text: r.responseText, ct: ct });
      },
      onerror: function () { reply({ type: 'wpx-res', id: d.id, status: 0, text: 'Erreur réseau' }); },
      ontimeout: function () { reply({ type: 'wpx-res', id: d.id, status: 0, text: 'Délai dépassé' }); }
    });
  });
  reply({ type: 'wpx-ready', version: '1.2.0' });
})();
