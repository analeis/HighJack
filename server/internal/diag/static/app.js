/*
 * Live log tail.
 *
 * Progressive enhancement only: the log page is fully usable as server-rendered
 * HTML. This adds an SSE stream, bounded to the last 200 lines so a long-running
 * tail cannot grow the DOM without limit.
 */
(() => {
  const toggle = document.getElementById('tail-toggle');
  const clear = document.getElementById('tail-clear');
  const tail = document.getElementById('log-tail');
  if (!toggle || !tail) return;

  let source = null;
  const lines = [];

  const push = (text) => {
    lines.push(text);
    while (lines.length > 200) lines.shift();
    tail.textContent = lines.join('\n');
    tail.scrollTop = tail.scrollHeight;
  };

  const start = () => {
    const level = document.getElementById('level')?.value ?? 'info';
    const q = document.getElementById('q')?.value ?? '';
    source = new EventSource(
      `./logs/stream?level=${encodeURIComponent(level)}&q=${encodeURIComponent(q)}`,
    );
    source.onmessage = (event) => push(event.data);
    toggle.textContent = 'Stop live tail';
  };

  const stop = () => {
    source?.close();
    source = null;
    toggle.textContent = 'Start live tail';
  };

  toggle.addEventListener('click', () => (source ? stop() : start()));
  clear?.addEventListener('click', () => {
    lines.length = 0;
    tail.textContent = '';
  });
  window.addEventListener('pagehide', stop);
})();
