/* Shared shell of the static prototype: language, theme, navigation, command palette.
   A page sets window.PAGE = { nav, title:[he,en], crumbs?:[[he,en,href]], actions?():html, body():html, bare?:true, after?() } and loads this file. */
(function () {
  const qs = new URLSearchParams(location.search);
  const store = { get: (k) => { try { return localStorage.getItem(k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* private window */ } } };
  let lang = qs.get('lang') || store.get('ymt.proto.lang') || 'he';
  let theme = qs.get('theme') || store.get('ymt.proto.theme') || 'light';

  window.T = (he, en) => (lang === 'he' ? he : en);
  window.icon = (name, size = 16, cls = '') => `<svg class="i ${cls}" width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true">${window.ICONS[name] || ''}</svg>`;
  /** Arrows that follow reading direction. */
  window.fwd = (size = 16) => icon('arrow-right', size, 'flip');
  window.chev = (size = 14) => icon('chevron-right', size, 'flip');
  window.initials = (name) => name.split(/\s+/).slice(0, 2).map((w) => w[0]).join('');
  window.link = (page) => `${page}${page.includes('?') ? '&' : '?'}lang=${lang}&theme=${theme}`;

  const NAV = [
    { group: ['עבודה', 'Work'], items: [
      { id: 'today', href: 'today.html', icon: 'sun', label: ['היום', 'Today'], key: 'T', tab: true },
      { id: 'review', href: 'review.html', icon: 'scan-search', label: ['סקירה', 'Review'], key: 'R', count: 6, hot: true, tab: true },
      { id: 'flow', href: 'flow.html', icon: 'route', label: ['תהליך לידים', 'Lead flow'], key: 'F', count: 4, hot: true, tab: true },
      { id: 'outreach', href: 'drafts.html', icon: 'send', label: ['פניות', 'Outreach'], key: 'O', count: 3, hot: true, tab: true },
      { id: 'meetings', href: '#', icon: 'calendar-days', label: ['פגישות', 'Meetings'], key: 'M' },
      { id: 'companies', href: 'companies.html', icon: 'building-2', label: ['חברות', 'Companies'], key: 'C' },
    ] },
    { group: ['מחקר', 'Research'], items: [
      { id: 'search', href: 'template.html', icon: 'target', label: ['תבניות חיפוש', 'Search templates'], key: 'S' },
      { id: 'lists', href: '#', icon: 'clipboard-list', label: ['רשימות', 'Lists'], key: 'L' },
      { id: 'reports', href: '#', icon: 'chart-column', label: ['דוחות', 'Reports'], key: 'P' },
    ] },
  ];
  const items = NAV.flatMap((g) => g.items);

  function sidebar(page) {
    const groups = NAV.map((g, gi) => `${gi ? '<div class="nav-sep"></div>' : ''}<div class="nav-label">${T(...g.group)}</div>` + g.items.map((it) => `
      <a class="nav-item" href="${link(it.href)}" ${page.nav === it.id ? 'aria-current="page"' : ''} title="${T(...it.label)}  (G ${it.key})">
        ${icon(it.icon, 17)}<span>${T(...it.label)}</span>${it.count ? `<span class="count ${it.hot ? 'hot' : ''}">${it.count}</span>` : ''}</a>`).join('')).join('');
    return `<aside class="sidebar" aria-label="${T('ניווט ראשי', 'Main navigation')}">
      <a class="brand" href="${link('today.html')}"><img src="assets/ymt-mark.svg" alt=""><div><b>YMT Group</b><small>${T('כניסה לשווקי אסיה', 'Entry to Asian markets')}</small></div></a>
      <button class="search-btn" data-act="palette">${icon('search', 15)}<span class="grow">${T('חיפוש או פקודה…', 'Search or jump to…')}</span><span class="kbd">Ctrl K</span></button>
      ${groups}
      <div class="sidebar-foot">
        <a class="nav-item" href="#" title="${T('הגדרות', 'Settings')}">${icon('settings', 17)}<span>${T('הגדרות', 'Settings')}</span></a>
        <div class="user"><span class="avatar">${T('ש', 'S')}</span><div class="grow"><b style="font-size:13px;font-weight:600;display:block;line-height:16px">${T('שיר מזרחי', 'Shir Mizrahi')}</b><small class="subtle" style="font-size:11px">${T('הסוכן מחובר', 'Agent connected')}</small></div>
          <span class="foot-btns row" style="gap:2px">
            <button class="btn ghost icon sm" data-act="lang" title="${T('English', 'עברית')}">${icon('languages', 15)}</button>
            <button class="btn ghost icon sm" data-act="theme" title="${T('ערכת צבעים', 'Theme')}">${icon(theme === 'dark' ? 'sun' : 'moon', 15)}</button>
          </span></div>
      </div></aside>`;
  }
  function tabbar(page) {
    const tabs = items.filter((it) => it.tab).map((it) => `<a href="${link(it.href)}" ${page.nav === it.id ? 'aria-current="page"' : ''}>${icon(it.icon, 21)}<span>${T(...it.label)}</span>${it.count ? `<span class="count hot">${it.count}</span>` : ''}</a>`).join('');
    return `<nav class="tabbar" aria-label="${T('ניווט', 'Navigation')}">${tabs}<a href="${link('companies.html')}" ${['companies', 'search', 'meetings', 'lists', 'reports'].includes(page.nav) ? 'aria-current="page"' : ''}>${icon('menu', 21)}<span>${T('עוד', 'More')}</span></a></nav>`;
  }
  function palette() {
    const opt = (ic, he, en, end = '', on = false) => `<div class="opt ${on ? 'on' : ''}">${icon(ic, 16)}<span>${T(he, en)}</span><span class="end">${end}</span></div>`;
    return `<div class="palette" id="palette" role="dialog" aria-modal="true" aria-label="${T('חיפוש ופקודות', 'Search and commands')}"><div class="box">
      <div class="q">${icon('search', 18)}<input placeholder="${T('חברה, איש קשר, עסקה או פקודה…', 'Company, person, deal or command…')}"><span class="kbd">Esc</span></div>
      <div class="grp">${T('הצעד הבא שלך', 'Your next step')}</div>
      ${opt('file-search', 'לסקור 6 כרטיסי ליד חדשים', 'Review 6 new lead cards', '<span class="kbd">G</span><span class="kbd">R</span>', true)}
      ${opt('send', 'לאשר 3 טיוטות', 'Approve 3 drafts', '<span class="kbd">G</span><span class="kbd">O</span>')}
      <div class="grp">${T('חברות', 'Companies')}</div>
      ${opt('building-2', 'אגרוטק נגב', 'Negev AgroTech', T('ממתינים לתשובה', 'Waiting for reply'))}
      ${opt('building-2', 'אקווה פיור מערכות', 'AquaPure Systems', T('פגישה', 'Meeting'))}
      <div class="grp">${T('פעולות', 'Actions')}</div>
      ${opt('plus', 'חברה חדשה', 'New company', '<span class="kbd">N</span>')}
      ${opt('calendar-plus', 'קביעת פגישה', 'Schedule a meeting')}
      ${opt('languages', 'החלפת שפה ל-English', 'Switch language to עברית')}
      ${opt('moon', 'ערכת צבעים כהה / בהירה', 'Toggle dark / light theme')}
      <footer><span><span class="kbd">↑</span> <span class="kbd">↓</span> ${T('ניווט', 'navigate')}</span><span><span class="kbd">↵</span> ${T('פתיחה', 'open')}</span><span><span class="kbd">?</span> ${T('כל הקיצורים', 'all shortcuts')}</span></footer>
    </div></div>`;
  }

  function render() {
    const page = window.PAGE;
    const html = document.documentElement;
    html.lang = lang; html.dir = lang === 'he' ? 'rtl' : 'ltr'; html.dataset.theme = theme;
    document.title = `${T(...page.title)} · YMT`;
    const root = document.getElementById('app');
    if (page.bare) { root.innerHTML = page.body(); if (page.after) page.after(); return; }
    const crumbs = (page.crumbs || []).map(([he, en, href]) => `<a href="${link(href)}">${T(he, en)}</a>${chev(12)}`).join('');
    root.innerHTML = `<div class="app">${sidebar(page)}
      <header class="topbar"><img src="assets/ymt-mark.svg" alt="">${page.crumbs ? `<a class="btn ghost icon" href="${link(page.crumbs[page.crumbs.length - 1][2])}" aria-label="${T('חזרה', 'Back')}">${icon('arrow-left', 18, 'flip')}</a>` : ''}<h1>${T(...page.title)}</h1>
        <button class="btn ghost icon" data-act="lang" aria-label="language">${icon('languages', 18)}</button><button class="btn ghost icon" data-act="theme" aria-label="theme">${icon(theme === 'dark' ? 'sun' : 'moon', 18)}</button><button class="btn ghost icon" data-act="palette" aria-label="${T('חיפוש', 'Search')}">${icon('search', 18)}</button></header>
      <main class="main" id="main">
        <div class="page-head"><div class="crumbs">${crumbs}<h1>${T(...page.title)}</h1>${page.titleExtra ? page.titleExtra() : ''}</div><div class="actions">${page.actions ? page.actions() : ''}</div></div>
        ${page.sub ? page.sub() : ''}
        <div class="page-scroll">${page.body()}</div>
        ${page.overlay ? page.overlay() : ''}
      </main>${tabbar(page)}</div>${palette()}`;
    if (page.after) page.after();
  }

  document.addEventListener('click', (e) => {
    const el = e.target.closest('[data-act]');
    if (e.target.id === 'palette') e.target.classList.remove('open');
    if (!el) return;
    const act = el.dataset.act;
    if (act === 'lang') { lang = lang === 'he' ? 'en' : 'he'; store.set('ymt.proto.lang', lang); sync(); render(); }
    else if (act === 'theme') { theme = theme === 'dark' ? 'light' : 'dark'; store.set('ymt.proto.theme', theme); sync(); render(); }
    else if (act === 'palette') document.getElementById('palette').classList.add('open');
    else if (act === 'set') { /* data-key / data-val: a view switch kept in PAGE.state */ window.PAGE.state[el.dataset.key] = el.dataset.val; render(); }
    else if (act === 'open') { document.getElementById(el.dataset.target).classList.add('open'); }
    else if (act === 'close') { el.closest('.panel').classList.remove('open'); }
  });
  document.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); document.getElementById('palette')?.classList.toggle('open'); }
    if (e.key === 'Escape') { document.getElementById('palette')?.classList.remove('open'); document.querySelector('.panel.open')?.classList.remove('open'); }
  });
  function sync() { const u = new URL(location.href); u.searchParams.set('lang', lang); u.searchParams.set('theme', theme); history.replaceState(null, '', u); }

  window.PAGE.state = Object.assign({}, window.PAGE.state, Object.fromEntries([...qs].filter(([k]) => !['lang', 'theme'].includes(k))));
  render();
})();
