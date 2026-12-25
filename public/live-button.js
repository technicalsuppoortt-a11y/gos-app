/*
 * The "Talk to us now" button for any website:
 *   <script async src="https://app.upklick.net/live-button.js" data-desk="your-page-name" data-text="Talk to us now"></script>
 * Optional: data-color="#7C3AED", data-side="left", data-inline="true" to place the button where the script is.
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
  var button = document.createElement('a');
  var color = /^#[0-9a-f]{6}$/i.test(options.color || '') ? options.color : '#7C3AED';
  button.href = link.href;
  button.dir = 'auto';
  button.textContent = options.text || ({ ar: 'تحدث معنا الآن', nl: 'Praat nu met ons', de: 'Sprich jetzt mit uns' })[document.documentElement.lang.slice(0, 2).toLowerCase()] || 'Talk to us now';
  var place = options.inline === 'true' ? 'display:inline-flex;' : 'position:fixed;z-index:2147483000;bottom:calc(20px + env(safe-area-inset-bottom));' + (options.side === 'left' ? 'left' : 'right') + ':20px;display:inline-flex;';
  button.style.cssText = place + 'align-items:center;min-height:52px;box-sizing:border-box;padding:0 24px;border-radius:14px;background:' + color + ';color:#fff;font:700 16px/1.2 system-ui,sans-serif;text-decoration:none;box-shadow:0 14px 30px -12px ' + color + ';';
  function add() { if (options.inline === 'true') script.after(button); else document.body.appendChild(button); }
  if (document.body) add(); else document.addEventListener('DOMContentLoaded', add);
})();
