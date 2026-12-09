// Light or dark look for the pages: "auto" (follows the phone's dark mode), "light" or "dark" – remembered on this phone.
// Loaded in <head> before the styles so a page never flashes the wrong colours. Sets <html data-theme="light|dark">;
// pages style both with CSS variables. Theme.picker(select) wires a select (auto/light/dark); Theme.onChange(f) for canvases.
(function () {
  const KEY = 'theme', mq = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null, subs = [];
  const get = () => { try { return localStorage.getItem(KEY) || 'auto'; } catch (e) { return 'auto'; } };
  const isDark = () => { const t = get(); return t === 'dark' || (t === 'auto' && !!(mq && mq.matches)); };
  const apply = () => { document.documentElement.dataset.theme = isDark() ? 'dark' : 'light'; for (const f of subs) { try { f(isDark()); } catch (e) { } } };
  window.Theme = {
    get, isDark,
    set(t) { try { localStorage.setItem(KEY, t); } catch (e) { } apply(); },
    onChange(f) { subs.push(f); },
    picker(sel) { if (!sel) return; sel.value = get(); sel.addEventListener('change', () => window.Theme.set(sel.value)); },
  };
  if (mq) { if (mq.addEventListener) mq.addEventListener('change', apply); else if (mq.addListener) mq.addListener(apply); }
  window.addEventListener('storage', e => { if (e.key === KEY) apply(); });   // changed on another page
  apply();
})();
