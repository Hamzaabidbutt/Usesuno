// Ctrl+K (or /) opens a quick finder for every tool and main page.
export function startPalette(items) {
  const dialog = document.querySelector('#palette'), input = dialog.querySelector('input'), list = dialog.querySelector('ul');
  let shown = [], at = 0;
  const paint = () => {
    const words = input.value.trim().toLowerCase().split(/\s+/).filter(Boolean);
    shown = items.filter(i => words.every(w => i.text.includes(w))).slice(0, 12);
    at = Math.min(at, Math.max(0, shown.length - 1));
    list.replaceChildren(...shown.map((i, n) => {
      const li = document.createElement('li'), a = document.createElement('a'), small = document.createElement('small');
      a.href = i.url; a.textContent = i.name; small.textContent = i.group; a.append(small);
      a.setAttribute('aria-selected', String(n === at)); li.append(a); return li;
    }));
    if (!shown.length) { const li = document.createElement('li'); li.textContent = 'Nothing matches. Try a shorter word.'; li.style.padding = '10px 12px'; list.append(li); }
  };
  const open = () => { input.value = ''; at = 0; paint(); dialog.showModal(); input.focus(); };
  document.querySelector('.search-open').addEventListener('click', open);
  input.addEventListener('input', () => { at = 0; paint(); });
  input.addEventListener('keydown', e => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); at = (at + (e.key === 'ArrowDown' ? 1 : -1) + shown.length) % (shown.length || 1); paint(); }
    if (e.key === 'Enter' && shown[at]) { e.preventDefault(); location.href = shown[at].url; }
  });
  dialog.addEventListener('click', e => { if (e.target === dialog) dialog.close(); });
  document.addEventListener('keydown', e => {
    const typing = /INPUT|TEXTAREA|SELECT/.test(e.target.tagName) || e.target.isContentEditable;
    if ((e.key.toLowerCase() === 'k' && (e.ctrlKey || e.metaKey)) || (e.key === '/' && !typing)) { e.preventDefault(); if (!dialog.open) open(); }
  });
}
