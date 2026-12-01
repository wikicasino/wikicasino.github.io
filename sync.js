// Wikiparis — synchro depuis WikiMasters.
// Lancé par le favori « Synchro Wikiparis » sur www.wiki-masters.com.
// Lit ta collection (cartes non favorites), l'envoie à Wikiparis, puis récupère
// progressivement les prix moyens du marché. Aucune donnée ne part ailleurs.
(function () {
  if (window.__wpSync) { window.__wpSync.style.display = 'block'; return; }
  var WP = 'https://julesdev3001.github.io';
  var WP_URL = WP + '/wikiparis/#sync';
  var RAR = { C: 'commune', PC: 'peu-commune', R: 'rare', SR: 'super-rare', UR: 'ultra-rare', L: 'legendaire' };
  var CODE = { 'commune': 'C', 'peu-commune': 'PC', 'rare': 'R', 'super-rare': 'SR', 'ultra-rare': 'UR', 'legendaire': 'L' };
  var PRICE_LIMIT = 3000;   // prix récupérés au maximum par synchro
  var PAGE_DELAY = 250;     // ms entre deux pages de collection
  var PRICE_DELAY = 2100;   // ms entre deux prix (WikiMasters limite à ~30/min)
  var sleep = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };

  // ---------- Panneau ----------
  var box = document.createElement('div');
  window.__wpSync = box;
  box.style.cssText = 'position:fixed;z-index:2147483647;right:16px;bottom:16px;width:340px;max-width:calc(100vw - 32px);background:#16181d;color:#eceef2;font:14px/1.45 system-ui,sans-serif;border:1px solid #3366cc;border-radius:12px;padding:14px;box-shadow:0 10px 30px rgba(0,0,0,.5)';
  var title = document.createElement('div');
  title.textContent = 'Synchro Wikiparis';
  title.style.cssText = 'font-weight:700;font-size:16px;margin-bottom:6px';
  var msgEl = document.createElement('div');
  msgEl.style.cssText = 'white-space:pre-line;margin-bottom:10px';
  msgEl.textContent = "Livrer les gains : crée un échange pour chaque gagnant avec ses cartes.\nSynchroniser : envoie tes cartes non favorites vers Wikiparis et met à jour les prix du marché (jusqu'à " + PRICE_LIMIT + ' prix par synchro, environ 30 par minute).\nGarde cet onglet ouvert pendant la synchro ; tu peux l’arrêter quand tu veux, les prix déjà récupérés sont gardés.';
  var bar = document.createElement('div');
  bar.style.cssText = 'height:6px;background:#2c3039;border-radius:3px;overflow:hidden;margin-bottom:10px;display:none';
  var fill = document.createElement('div');
  fill.style.cssText = 'height:100%;width:0;background:#3366cc;transition:width .2s';
  bar.appendChild(fill);
  var row = document.createElement('div');
  row.style.cssText = 'display:flex;gap:8px';
  var go = document.createElement('button');
  go.textContent = 'Synchroniser';
  var dl = document.createElement('button');
  dl.textContent = 'Livrer les gains';
  var stop = document.createElement('button');
  stop.textContent = 'Fermer';
  [go, dl, stop].forEach(function (b) { b.style.cssText = 'flex:1;min-height:40px;border-radius:8px;border:1px solid #3366cc;font:600 14px system-ui,sans-serif;cursor:pointer;background:#3366cc;color:#fff'; });
  stop.style.background = 'transparent';
  row.appendChild(go); row.appendChild(dl); row.appendChild(stop);
  box.appendChild(title); box.appendChild(msgEl); box.appendChild(bar); box.appendChild(row);
  document.body.appendChild(box);

  var running = false, cancelled = false;
  function msg(t) { msgEl.textContent = t; }
  function progress(p) { bar.style.display = 'block'; fill.style.width = Math.max(0, Math.min(100, p)) + '%'; }
  stop.onclick = function () { if (running) { cancelled = true; msg('Arrêt demandé…'); } else { box.style.display = 'none'; } };

  // ---------- Échanges avec la fenêtre Wikiparis ----------
  var win = null, waiters = {};
  window.addEventListener('message', function (e) {
    if (e.origin !== WP || !e.data || typeof e.data !== 'object') return;
    var d = e.data;
    if (d.type === 'wp-status') { msg(String(d.text || '')); return; }
    var w = waiters[d.type];
    if (w) { delete waiters[d.type]; w(d); }
  });
  function waitFor(type, ms) {
    return new Promise(function (res, rej) {
      waiters[type] = res;
      setTimeout(function () { if (waiters[type] === res) { delete waiters[type]; rej(new Error('Wikiparis ne répond pas (' + type + ').')); } }, ms);
    });
  }
  function send(o) { if (win && !win.closed) win.postMessage(o, WP); }

  // ---------- Appels WikiMasters ----------
  function getJSON(url) {
    var attempt = 0;
    function once() {
      return fetch(url, { credentials: 'include' }).then(function (r) {
        var ct = r.headers.get('content-type') || '';
        if (r.ok && ct.indexOf('json') !== -1) return r.json();
        if (r.status === 429) { var e429 = new Error('limite'); e429.rate = true; throw e429; }
        if (r.status === 403 || (r.ok && ct.indexOf('json') === -1)) {
          throw new Error('WikiMasters demande une vérification ou limite les requêtes. Fais la vérification sur le site puis relance la synchro.');
        }
        throw new Error('Erreur WikiMasters (' + r.status + ')');
      }).catch(function (err) {
        attempt++;
        if (err.rate || attempt >= 3 || /vérification/.test(err.message)) throw err;
        return sleep(1500 * attempt).then(once);
      });
    }
    return once();
  }

  function priceFrom(ph, code) {
    var by = (ph && ph.by_rarity) || {};
    var entry = by[code];
    if (!entry) {
      var best = null, bestN = -1;
      Object.keys(by).forEach(function (k) {
        var n = (by[k].weekly || []).reduce(function (a, w) { return a + (w.count || 0); }, 0);
        if (n > bestN) { bestN = n; best = by[k]; }
      });
      entry = best;
    }
    var weeks = (entry && entry.weekly) || [];
    for (var i = weeks.length - 1; i >= 0; i--) {
      if (weeks[i] && weeks[i].count > 0 && weeks[i].avg > 0) return Math.round(weeks[i].avg);
    }
    return null;
  }

  // ---------- Synchro ----------
  async function run() {
    running = true; cancelled = false; go.disabled = true; go.style.opacity = '.5';
    win = window.open(WP_URL, 'wikiparis-sync');
    if (!win) throw new Error('Fenêtre bloquée : autorise les pop-ups pour wiki-masters.com, puis relance.');
    var readyP = waitFor('wp-ready', 300000);
    readyP.catch(function () {});

    // 1. Lecture de la collection
    var cards = [], page = 0, starred = 0, locked = 0, total = 0, pending = null, expected = 0;
    try { var st = await getJSON('/api/my-collection/stats?sort=rarity'); expected = st.totalUnique || 0; } catch (e) { expected = 0; }
    while (true) {
      if (cancelled) throw new Error('Synchro arrêtée.');
      msg('Lecture de ta collection… page ' + (page + 1) + (expected ? ' / ' + Math.ceil(expected / 100) : ''));
      if (expected) progress(page * 100 / expected * 100 * 0.5);
      var d = await getJSON('/api/my-collection?sort=added&page=' + page + '&stats=0');
      if (!pending) pending = new Set(d.pendingTradeCardIds || []);
      var rows = d.collection || [];
      if (!rows.length) break;
      rows.forEach(function (u) {
        total++;
        if (u.starred) { starred++; return; }
        if (pending.has(u.id) || pending.has(u.card_id)) { locked++; return; }
        var c = u.card || {};
        var n = Math.max(1, Math.min(50, Number(u.count) || 1));
        for (var i = 0; i < n; i++) {
          cards.push({
            wm_id: u.id + ':' + i,
            wm_card_id: u.card_id || c.id,
            name: c.wikipedia_title || 'Sans titre',
            rarity: RAR[c.rarity] || 'commune',
            image_url: c.hide_image ? null : (c.image_url || null)
          });
        }
      });
      page++;
      if (page > 3000) break;
      await sleep(PAGE_DELAY);
    }
    if (!total) throw new Error('Collection vide ou illisible : vérifie que tu es connecté à WikiMasters.');

    msg(cards.length + ' cartes non favorites trouvées (' + starred + ' favorites ignorées' + (locked ? ', ' + locked + ' en échange' : '') + ').\nEnvoi à Wikiparis…');
    var ready = await readyP.catch(function () { return null; });
    if (!ready) throw new Error("Wikiparis ne répond pas : connecte-toi en admin dans la fenêtre Wikiparis, puis relance.");
    if (!ready.admin) throw new Error("Connecte-toi avec le compte admin dans la fenêtre Wikiparis, puis relance.");
    send({ type: 'wp-cards', cards: cards, seen: cards.length });
    var synced = await waitFor('wp-synced', 900000);
    if (synced.error) throw new Error(synced.error);
    progress(55);

    // 2. Prix du marché (progressif)
    var need = (synced.needPrices || []).slice(0, PRICE_LIMIT);
    var done = 0, priced = 0, batch = [], stoppedBy = '', waits = 0;
    for (var k = 0; k < need.length; k++) {
      if (cancelled) { stoppedBy = 'arrêt demandé'; break; }
      var item = need[k], value = null;
      try {
        var ph = await getJSON('/api/marketplace/cards/' + encodeURIComponent(item.id) + '/price-history');
        value = priceFrom(ph, CODE[item.r] || '');
        waits = 0;
      } catch (err) {
        if (err.rate && waits < 5) {
          waits++;
          if (batch.length) { send({ type: 'wp-prices', prices: batch }); batch = []; }
          msg('WikiMasters limite le rythme : pause d’une minute… (' + done + ' / ' + need.length + ' prix)');
          await sleep(65000); k--; continue;
        }
        stoppedBy = err.rate ? 'WikiMasters limite trop les requêtes, réessaie plus tard.' : err.message; break;
      }
      batch.push({ wm_card_id: item.id, value: value });
      done++; if (value) priced++;
      if (batch.length >= 20) { send({ type: 'wp-prices', prices: batch }); batch = []; }
      if (done % 5 === 0) { msg('Prix du marché : ' + done + ' / ' + need.length + ' (' + priced + ' avec ventes)…'); progress(55 + done / need.length * 45); }
      await sleep(PRICE_DELAY);
    }
    if (batch.length) send({ type: 'wp-prices', prices: batch });
    send({ type: 'wp-prices-done' });
    var fin = await waitFor('wp-done', 300000).catch(function () { return {}; });
    progress(100);
    msg('Synchro terminée ✓\n' +
        '+' + synced.added + ' ajoutées, ' + synced.removed + ' retirées, ' + synced.updated + ' déjà en jeu.\n' +
        priced + ' prix du marché mis à jour' + (need.length > done ? ' (' + (need.length - done) + ' restants pour la prochaine synchro)' : '') + '.' +
        (stoppedBy ? '\nPrix interrompus : ' + stoppedBy : '') +
        (fin && fin.remaining ? '\nCartes encore sans prix : ' + fin.remaining + '.' : ''));
  }

  // ---------- Livraison des gains par échange ----------
  async function deliver() {
    running = true; cancelled = false; dl.disabled = true; go.disabled = true; dl.style.opacity = go.style.opacity = '.5';
    win = window.open(WP_URL, 'wikiparis-sync');
    if (!win) throw new Error('Fenêtre bloquée : autorise les pop-ups pour wiki-masters.com, puis relance.');
    msg('Connexion à Wikiparis…');
    var ready = await waitFor('wp-ready', 300000);
    if (!ready.admin) throw new Error('Connecte-toi avec le compte admin dans la fenêtre Wikiparis, puis relance.');
    send({ type: 'wp-get-deliveries' });
    var res = await waitFor('wp-deliveries', 60000);
    if (res.error) throw new Error('Wikiparis : ' + res.error);
    var list = res.list || [];
    if (!list.length) { msg('Rien à livrer ✓'); return; }
    msg(list.length + ' carte(s) à livrer. Lecture de tes amis WikiMasters…');
    var me = await getJSON('/api/my-collection?sort=added&page=0&stats=0');
    var myId = me.collection && me.collection[0] && me.collection[0].user_id;
    if (!myId) throw new Error('Impossible de lire ton identifiant WikiMasters.');
    var fr = await getJSON('/api/friends');
    var friends = {};
    (fr.friendships || []).forEach(function (f) {
      if (f.status && f.status !== 'accepted') return;
      var other = f.requester_id === myId ? f.addressee : f.requester;
      if (other && other.username) friends[other.username.toLowerCase()] = other.id;
    });
    var groups = {}, problems = [];
    list.forEach(function (x) {
      var u = (x.wm_username || '').trim();
      if (!u) { problems.push(x.winner + ' : pseudo WikiMasters non renseigné'); return; }
      var rid = friends[u.toLowerCase()];
      if (!rid) { problems.push(x.winner + ' : « ' + u + ' » n’est pas dans tes amis WikiMasters'); return; }
      (groups[rid] = groups[rid] || { name: u, items: [], plays: [], seen: {} });
      var ucid = String(x.wm_id || '').split(':')[0];
      if (!ucid || groups[rid].seen[ucid]) { problems.push(x.winner + ' : « ' + x.card_name + ' » en double, à livrer à la main'); return; }
      groups[rid].seen[ucid] = 1;
      groups[rid].items.push({ user_card_id: ucid, card_id: x.wm_card_id, offered_by: myId });
      groups[rid].plays.push(x.play_id);
    });
    var made = 0, cardsSent = 0;
    for (var rid in groups) {
      var g = groups[rid];
      msg('Création de l’échange pour ' + g.name + ' (' + g.items.length + ' carte(s))…');
      var r = await fetch('/api/trades', {
        method: 'POST', credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ recipient_id: rid, items: g.items, initiator_wikibidous: 0, recipient_wikibidous: 0 })
      });
      if (r.ok) {
        made++; cardsSent += g.items.length;
        send({ type: 'wp-delivered', plays: g.plays });
      } else {
        var t = ''; try { var j = await r.json(); t = j.error || j.message || ''; } catch (e) {}
        problems.push(g.name + ' : échange refusé par WikiMasters' + (t ? ' (' + t + ')' : ' (' + r.status + ')'));
      }
      await sleep(800);
    }
    msg((made ? made + ' échange(s) créé(s), ' + cardsSent + ' carte(s) envoyée(s) ✓' : 'Aucun échange créé.') +
        (problems.length ? '\nÀ régler :\n• ' + problems.join('\n• ') : ''));
  }
  dl.onclick = function () {
    deliver().catch(function (err) { msg('⚠ ' + err.message); }).then(function () {
      running = false; dl.disabled = false; go.disabled = false; dl.style.opacity = go.style.opacity = '1';
    });
  };

  go.onclick = function () {
    run().catch(function (err) { msg('⚠ ' + err.message); }).then(function () {
      running = false; go.disabled = false; go.style.opacity = '1'; go.textContent = 'Relancer';
    });
  };
})();
