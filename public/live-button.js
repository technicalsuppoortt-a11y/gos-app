/*
 * The "Talk to us now" button for any website:
 *   <script async src="https://app.upklick.net/live-button.js" data-desk="your-page-name" data-text="Talk to us now"></script>
 * Optional: data-color="#7C3AED", data-side="left", data-inline="true" to place the button where the script is.
 * With data-server, which the copied code has, and when the account switched it on, the team can see which page is open
 * and the button can say that someone is free. It stores no name for the visitor on their device.
 * src/pages/ai-sales-agent/here.ts does the same on the account's own pages. A change here belongs there too.
 */
(function () {
  var script = document.currentScript;
  if (!script || !script.dataset.desk) return;
  var options = script.dataset;
  var link = new URL('/live/' + encodeURIComponent(options.desk), new URL(script.src).origin);
  // Which page and which ad brought the visitor, so the call can be traced back to it.
  link.searchParams.set('from', location.origin + location.pathname);
  link.searchParams.set('title', document.title.slice(0, 200));
  new URLSearchParams(location.search).forEach(function (value, name) {
    if (/^(utm_\w+|fbclid|gclid|ttclid)$/.test(name)) link.searchParams.set(name, value);
  });
  // Letters outside plain English are written as codes: a website that does not say it is UTF-8 would garble them.
  var words = {
    ar: ['\u062a\u062d\u062f\u062b \u0645\u0639\u0646\u0627 \u0627\u0644\u0622\u0646', '\u064a\u0648\u062c\u062f \u0634\u062e\u0635 \u0645\u062a\u0627\u062d \u0627\u0644\u0622\u0646', '\u0625\u063a\u0644\u0627\u0642'],
    nl: ['Praat nu met ons', 'Er is nu iemand vrij', 'Sluiten'],
    de: ['Sprich jetzt mit uns', 'Gerade ist jemand frei', 'Schlie\u00dfen'],
    en: ['Talk to us now', 'Someone is free now', 'Close'],
  };
  var language = document.documentElement.lang.slice(0, 2).toLowerCase(), said = words[language] || words.en;
  var inline = options.inline === 'true', side = options.side === 'left' ? 'left' : 'right';
  var button = document.createElement('a');
  var color = /^#[0-9a-f]{6}$/i.test(options.color || '') ? options.color : '#7C3AED';
  button.href = link.href;
  button.dir = 'auto';
  button.textContent = options.text || said[0];
  var place = inline ? 'display:inline-flex;' : 'position:fixed;z-index:2147483000;bottom:calc(20px + env(safe-area-inset-bottom));' + side + ':20px;display:inline-flex;';
  button.style.cssText = place + 'align-items:center;min-height:52px;box-sizing:border-box;padding:0 24px;border-radius:14px;background:' + color + ';color:#fff;font:700 16px/1.2 system-ui,sans-serif;text-decoration:none;box-shadow:0 14px 30px -12px ' + color + ';';
  var server = '';
  try { server = options.server ? new URL('/publicSalesCall', options.server).href : ''; } catch (error) { /* The button works without it. */ }
  var memory = {};
  function read(name) { try { return sessionStorage.getItem(name); } catch (error) { return memory[name]; } }
  function keep(name) { memory[name] = '1'; try { sessionStorage.setItem(name, '1'); } catch (error) { /* A private window may keep nothing. */ } }

  function watch() {
    var off = 'gos.live.here.off.' + options.desk, once = 'gos.live.quiet';
    if (!server || window.self !== window.top || !window.crypto || !window.fetch || read(off)) return;
    var bytes = crypto.getRandomValues(new Uint8Array(20)), visitor = '';
    for (var i = 0; i < bytes.length; i++) visitor += ('0' + bytes[i].toString(16)).slice(-2);
    var opened = Date.now(), active = opened, visible = 0, last = 0, asked = 0, list = false, nudge = false, bubble = null, waiting = false, stopped = false;
    function send(more, leaving) {
      var data = { operation: 'here', slug: options.desk, visitor: visitor, page: location.origin + location.pathname, seconds: (Date.now() - opened) / 1000 };
      if (navigator.doNotTrack === '1') data.unseen = true; else data.title = document.title.slice(0, 160);
      for (var name in more) data[name] = more[name];
      return fetch(server, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ data: data }), keepalive: Boolean(leaving) })
        .then(function (response) { return response.ok ? response.json() : {}; }).then(function (answer) { return answer.result || {}; });
    }
    function quietly(promise) { promise.catch(function () { /* The page works the same without us. */ }); }
    function isTyping() { var field = document.activeElement; return Boolean(field && field.closest && field.closest('input, textarea, select, [contenteditable="true"]')); }
    function hide() { if (bubble) bubble.remove(); bubble = null; }
    function show() {
      keep(once);
      bubble = document.createElement('div');
      bubble.dir = 'auto';
      bubble.style.cssText = 'position:fixed;z-index:2147483000;bottom:calc(' + (inline ? '20px' : '84px') + ' + env(safe-area-inset-bottom));' + side + ':20px;display:flex;align-items:center;gap:4px;max-width:calc(100vw - 40px);box-sizing:border-box;border:1px solid #E4DFF7;border-radius:14px;background:#fff;color:#0E1033;font:600 15px/1.3 system-ui,sans-serif;box-shadow:0 18px 44px -18px rgba(14,16,51,.4);';
      var text = document.createElement('a'), dot = document.createElement('i'), close = document.createElement('button');
      text.href = link.href;
      text.style.cssText = 'display:flex;align-items:center;gap:10px;min-height:44px;padding:0 0 0 14px;color:inherit;text-decoration:none;';
      dot.style.cssText = 'flex:none;width:9px;height:9px;border-radius:50%;background:#22C55E;box-shadow:0 0 0 4px rgba(34,197,94,.2);';
      text.appendChild(dot);
      text.appendChild(document.createTextNode(said[1]));
      close.type = 'button';
      close.textContent = '\u00d7';
      close.setAttribute('aria-label', said[2]);
      close.style.cssText = 'flex:none;width:44px;height:44px;border:0;background:none;color:#4B5072;font:400 22px/1 system-ui,sans-serif;cursor:pointer;';
      text.addEventListener('click', function () { quietly(send({ did: 'pressed' }, true)); });
      close.addEventListener('click', function () { hide(); quietly(send({ did: 'closed' })); });
      bubble.appendChild(text);
      bubble.appendChild(close);
      document.body.appendChild(bubble);
      quietly(send({ did: 'shown' }));
    }
    function report(ask) {
      waiting = true;
      last = Date.now();
      if (ask) asked = last;
      quietly(send(ask ? { ask: true } : {}).then(function (answer) {
        if (answer.off) { keep(off); stopped = true; return; }
        list = answer.list === true;
        nudge = answer.nudge === true;
        if (!ask) return;
        if (bubble && answer.free !== true) hide();
        else if (!bubble && answer.free === true && !isTyping() && !read(once)) show();
      }).finally(function () { waiting = false; }));
    }
    ['pointerdown', 'pointermove', 'keydown', 'scroll', 'touchstart'].forEach(function (sign) { addEventListener(sign, function () { active = Date.now(); }, { passive: true }); });
    addEventListener('pagehide', function () { if (list) quietly(send({ gone: true }, true)); last = 0; });
    setTimeout(function () { if (document.visibilityState === 'visible') report(false); else list = true; }, 2500);
    setInterval(function () {
      if (stopped || document.visibilityState !== 'visible') return;
      var now = Date.now();
      visible += 5000;
      if (waiting || now - active > 600000) return;
      var wants = nudge && !bubble && visible >= 30000 && !isTyping() && !read(once);
      if (wants ? now - asked >= 45000 : now - last >= 45000 && (list || bubble)) report(wants || Boolean(bubble));
    }, 5000);
  }

  function add() { if (inline) script.after(button); else document.body.appendChild(button); watch(); }
  if (document.body) add(); else document.addEventListener('DOMContentLoaded', add);
})();
