// Light/dark toggle shared by every Gild page. Light is the default; a choice
// is remembered in this browser only. The <head> of each page sets the theme
// before first paint, so this file only adds the button.
(() => {
  const root = document.documentElement;
  const KEY = "gild.theme";
  const meta = document.querySelector('meta[name="theme-color"]');
  const apply = (t) => {
    if (t === "dark") root.dataset.theme = "dark";
    else delete root.dataset.theme;
    if (meta) meta.content = t === "dark" ? "#0D0D0F" : "#FFFFFF";
  };
  apply(root.dataset.theme === "dark" ? "dark" : "light");

  const mount = () => {
    const anchor = document.querySelector("button#wallet") || document.querySelector('header nav a[href="/app#/me"]');
    if (!anchor || document.querySelector(".thm")) return;
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "thm";
    const label = () => (root.dataset.theme === "dark" ? "Switch to light mode" : "Switch to dark mode");
    btn.setAttribute("aria-label", label());
    btn.title = label();
    btn.innerHTML =
      '<svg class="moon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z"/></svg>' +
      '<svg class="sun" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M4.6 4.6l1.4 1.4M18 18l1.4 1.4M2.5 12h2M19.5 12h2M4.6 19.4L6 18M18 6l1.4-1.4"/></svg>';
    btn.onclick = () => {
      const next = root.dataset.theme === "dark" ? "light" : "dark";
      apply(next);
      try { localStorage.setItem(KEY, next); } catch {}
      btn.setAttribute("aria-label", label());
      btn.title = label();
    };
    const wrap = document.createElement("div");
    wrap.className = "navend";
    anchor.replaceWith(wrap);
    wrap.append(btn, anchor);
  };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", mount);
  else mount();
})();
