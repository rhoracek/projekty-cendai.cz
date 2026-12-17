/*
 * Redakční úpravy webu projekty.cendai.cz – samostatná administrace,
 * nezávislá na cendai.cz (vlastní účty, přihlášení i úložiště).
 *
 * Serverová část je ve složce /api:
 *   - content.php  GET   obsah stránky (veřejně)
 *   - save.php     POST  uložení obsahu (jen přihlášený administrátor)
 *   - me.php       GET   přihlášený uživatel / zda je potřeba založit prvního administrátora
 *   - login.php, logout.php, setup.php
 *
 * Přihlašovací okno otevře odkaz „Administrace“ v patičce (nebo adresa …/#admin).
 *
 * Editovatelné prvky jsou v HTML označeny atributem data-edit="klíč".
 *   data-edit-type="html"  -> formátovaný blok (odstavce, seznamy, tučné písmo, odkazy)
 *   bez typu               -> prostý text
 *   data-edit-href="klíč"  -> adresa odkazu (upravuje se tlačítkem „Odkaz“)
 * Text v HTML slouží jako výchozí obsah, dokud není uložena jiná verze.
 */
(function () {
    'use strict';

    var API = window.PROJEKTY_API || '/api';
    var state = { fields: {} };
    var defaults = null;
    var editing = false;

    var ALLOWED_TAGS = {
        P: [], BR: [], STRONG: [], B: [], EM: [], I: [], U: [], UL: ['class'], OL: ['class'], LI: ['class'],
        H3: [], A: ['href', 'target', 'rel'], TIME: ['datetime'], DIV: ['class'], SPAN: ['class']
    };
    var ALLOWED_CLASSES = ['notice', 'points', 'steps', 'empty', 'hint'];

    function $all(sel) { return Array.prototype.slice.call(document.querySelectorAll(sel)); }

    function safeUrl(url) {
        url = (url || '').trim();
        if (!url) return '';
        if (/^(https?:|mailto:)/i.test(url) || /^[\/#]/.test(url)) return url;
        return '';
    }

    /* Ponechá jen povolené značky a atributy – obrana proti vložení skriptu do obsahu. */
    function sanitize(html) {
        var doc = new DOMParser().parseFromString('<div>' + (html || '') + '</div>', 'text/html');
        var root = doc.body.firstChild;
        (function clean(node) {
            Array.prototype.slice.call(node.childNodes).forEach(function (child) {
                if (child.nodeType === 3) return;
                if (child.nodeType !== 1) { node.removeChild(child); return; }
                var allowed = ALLOWED_TAGS[child.tagName];
                if (!allowed) {
                    if (/^(SCRIPT|STYLE|IFRAME|OBJECT|EMBED)$/.test(child.tagName)) { node.removeChild(child); return; }
                    clean(child);
                    while (child.firstChild) node.insertBefore(child.firstChild, child);
                    node.removeChild(child);
                    return;
                }
                Array.prototype.slice.call(child.attributes).forEach(function (attr) {
                    var name = attr.name.toLowerCase();
                    if (allowed.indexOf(name) === -1) { child.removeAttribute(attr.name); return; }
                    if (name === 'href') {
                        var u = safeUrl(attr.value);
                        if (u) child.setAttribute('href', u); else child.removeAttribute('href');
                    }
                    if (name === 'class') {
                        var cls = attr.value.split(/\s+/).filter(function (c) { return ALLOWED_CLASSES.indexOf(c) !== -1; });
                        if (cls.length) child.setAttribute('class', cls.join(' ')); else child.removeAttribute('class');
                    }
                });
                if (child.tagName === 'A' && child.getAttribute('target') === '_blank') child.setAttribute('rel', 'noopener');
                clean(child);
            });
        })(root);
        return root.innerHTML.trim();
    }

    function readField(el) {
        return el.getAttribute('data-edit-type') === 'html' ? sanitize(el.innerHTML) : el.textContent.trim();
    }

    function writeField(el, value) {
        if (typeof value !== 'string') return;
        if (el.getAttribute('data-edit-type') === 'html') el.innerHTML = sanitize(value);
        else el.textContent = value;
    }

    function applyHref(el, url) {
        url = safeUrl(url);
        if (url) {
            el.setAttribute('href', url);
            el.classList.remove('disabled');
            el.removeAttribute('aria-disabled');
            if (/^https?:/i.test(url)) { el.setAttribute('target', '_blank'); el.setAttribute('rel', 'noopener'); }
            else { el.removeAttribute('target'); el.removeAttribute('rel'); }
        } else {
            el.removeAttribute('href');
            el.removeAttribute('target');
            el.classList.add('disabled');
            el.setAttribute('aria-disabled', 'true');
        }
    }

    function collect() {
        var out = {};
        $all('[data-edit]').forEach(function (el) { out[el.getAttribute('data-edit')] = readField(el); });
        $all('[data-edit-href]').forEach(function (el) {
            out[el.getAttribute('data-edit-href')] = el.getAttribute('data-pending-href') !== null
                ? el.getAttribute('data-pending-href')
                : (el.getAttribute('href') || '');
        });
        return out;
    }

    function apply(data) {
        $all('[data-edit]').forEach(function (el) {
            var key = el.getAttribute('data-edit');
            if (Object.prototype.hasOwnProperty.call(data, key)) writeField(el, data[key]);
        });
        $all('[data-edit-href]').forEach(function (el) {
            var key = el.getAttribute('data-edit-href');
            applyHref(el, Object.prototype.hasOwnProperty.call(data, key) ? data[key] : el.getAttribute('href'));
            el.removeAttribute('data-pending-href');
        });
    }

    function load() {
        defaults = collect();
        apply(defaults);
        return fetch(API + '/content.php', { credentials: 'same-origin', cache: 'no-store' })
            .then(function (r) { return r.json(); })
            .then(function (res) {
                if (res && res.success && res.data) {
                    state.fields = res.data;
                    apply(state.fields);
                }
            })
            .catch(function () { /* bez spojení s API zůstává výchozí obsah */ });
    }

    /* ---------------- Rozhraní pro úpravy ---------------- */

    var bar, btnToggle, btnSave, btnCancel, btnLogout, statusEl, userEl, snapshot;
    var stylesInjected = false, toolsBuilt = false, loginModal = null;

    function injectStyles() {
        if (stylesInjected) return;
        stylesInjected = true;
        var css = ''
            + '.cms-bar{position:fixed;right:1.25rem;bottom:1.25rem;z-index:1000;display:flex;gap:.5rem;align-items:center;'
            + 'background:#0f172a;color:#fff;padding:.6rem;border-radius:1rem;box-shadow:0 10px 30px rgba(15,23,42,.35);font:600 .85rem system-ui,sans-serif}'
            + '.cms-bar button{border:0;border-radius:.6rem;padding:.55rem .9rem;font:inherit;cursor:pointer}'
            + '.cms-bar .primary{background:#06b6d4;color:#fff}.cms-bar .ghost{background:#1e293b;color:#e2e8f0}'
            + '.cms-bar .save{background:#22c55e;color:#fff}.cms-bar button[disabled]{opacity:.5;cursor:wait}'
            + '.cms-status{padding:0 .4rem;color:#cbd5e1;font-weight:500;max-width:22rem}'
            + 'body.cms-editing [data-edit]{outline:2px dashed #06b6d4;outline-offset:4px;border-radius:4px;cursor:text}'
            + 'body.cms-editing [data-edit]:focus{outline-style:solid;background:rgba(6,182,212,.06)}'
            + 'body.cms-editing .hero [data-edit]{outline-color:#67e8f9}'
            + '.cms-tool{display:inline-flex;gap:.4rem;margin:.5rem 0 0}'
            + '.cms-tool button{border:1px solid #06b6d4;background:#ecfeff;color:#0e7490;border-radius:.5rem;padding:.3rem .7rem;font:600 .8rem system-ui,sans-serif;cursor:pointer}'
            + 'body:not(.cms-editing) .cms-tool{display:none}'
            + '.cms-user{padding:0 .4rem;color:#67e8f9;font-weight:600;white-space:nowrap}'
            + '.cms-modal{position:fixed;inset:0;z-index:1100;display:flex;align-items:center;justify-content:center;padding:1rem;background:rgba(15,23,42,.55);backdrop-filter:blur(4px)}'
            + '.cms-modal form{width:100%;max-width:24rem;background:#fff;border-radius:1rem;padding:2rem;box-shadow:0 20px 50px rgba(15,23,42,.35);font-family:system-ui,sans-serif}'
            + '.cms-modal h2{margin:0 0 .25rem;font-size:1.375rem;color:#0f172a}.cms-modal p.sub{margin:0 0 1.25rem;color:#64748b;font-size:.9rem}'
            + '.cms-modal label{display:block;font-size:.8rem;font-weight:700;color:#334155;margin:.9rem 0 .3rem}'
            + '.cms-modal input{width:100%;padding:.7rem .85rem;border:1px solid #cbd5e1;border-radius:.6rem;font:inherit;font-size:.95rem}'
            + '.cms-modal input:focus{outline:2px solid #2563eb;outline-offset:1px;border-color:#2563eb}'
            + '.cms-modal .err{min-height:1.25rem;margin:.9rem 0 0;color:#dc2626;font-size:.85rem}'
            + '.cms-modal .row{display:flex;gap:.6rem;justify-content:flex-end;margin-top:1rem}'
            + '.cms-modal button{border:0;border-radius:.6rem;padding:.65rem 1.1rem;font:700 .9rem system-ui,sans-serif;cursor:pointer}'
            + '.cms-modal .go{background:#2563eb;color:#fff}.cms-modal .go[disabled]{opacity:.6;cursor:wait}.cms-modal .no{background:#f1f5f9;color:#334155}';
        var st = document.createElement('style');
        st.textContent = css;
        document.head.appendChild(st);
    }

    function setStatus(msg) { statusEl.textContent = msg || ''; }

    function button(label, cls, onClick) {
        var b = document.createElement('button');
        b.type = 'button';
        b.className = cls;
        b.textContent = label;
        b.addEventListener('click', onClick);
        return b;
    }

    function buildBar(user) {
        injectStyles();
        if (bar) return;
        bar = document.createElement('div');
        bar.className = 'cms-bar';
        bar.setAttribute('role', 'toolbar');
        bar.setAttribute('aria-label', 'Redakční úpravy');
        statusEl = document.createElement('span');
        statusEl.className = 'cms-status';
        btnToggle = button('Upravit stránku', 'primary', startEditing);
        btnSave = button('Uložit', 'save', save);
        btnCancel = button('Zrušit', 'ghost', cancel);
        btnLogout = button('Odhlásit', 'ghost', logout);
        userEl = document.createElement('span');
        userEl.className = 'cms-user';
        userEl.textContent = user && (user.name || user.surname) ? ((user.name || '') + ' ' + (user.surname || '')).trim() : '';
        bar.appendChild(userEl);
        bar.appendChild(statusEl);
        bar.appendChild(btnToggle);
        bar.appendChild(btnCancel);
        bar.appendChild(btnSave);
        bar.appendChild(btnLogout);
        document.body.appendChild(bar);
        renderBar();
        buildTools();
        document.dispatchEvent(new CustomEvent('projekty:auth', { detail: { loggedIn: true } }));
    }

    function removeBar() {
        if (!bar) return;
        bar.parentNode.removeChild(bar);
        bar = null;
        document.dispatchEvent(new CustomEvent('projekty:auth', { detail: { loggedIn: false } }));
    }

    function renderBar() {
        btnToggle.style.display = editing ? 'none' : '';
        btnSave.style.display = editing ? '' : 'none';
        btnCancel.style.display = editing ? '' : 'none';
        btnLogout.style.display = editing ? 'none' : '';
    }

    /* Pomocná tlačítka: změna odkazu a přidání novinky. */
    function buildTools() {
        if (toolsBuilt) return;
        toolsBuilt = true;
        $all('[data-edit-href]').forEach(function (link) {
            var tool = document.createElement('span');
            tool.className = 'cms-tool';
            tool.appendChild(button('Odkaz…', '', function () {
                var current = link.getAttribute('data-pending-href');
                if (current === null) current = link.getAttribute('href') || '';
                var url = window.prompt('Adresa odkazu (https://…). Prázdné pole = odkaz zatím není k dispozici.', current);
                if (url === null) return;
                url = url.trim();
                if (url && !safeUrl(url)) { window.alert('Adresa musí začínat https://, http://, mailto: nebo /.'); return; }
                link.setAttribute('data-pending-href', url);
                applyHref(link, url);
                link.removeAttribute('href'); // během úprav odkaz neodvádí ze stránky
            }));
            link.parentNode.insertBefore(tool, link.nextSibling);
        });

        $all('.news-list[data-edit]').forEach(function (list) {
            var tool = document.createElement('span');
            tool.className = 'cms-tool';
            tool.appendChild(button('+ Přidat novinku', '', function () {
                var empty = list.querySelector('li.empty');
                if (empty) empty.parentNode.removeChild(empty);
                var d = new Date();
                var iso = d.toISOString().slice(0, 10);
                var cz = d.getDate() + '. ' + (d.getMonth() + 1) + '. ' + d.getFullYear();
                var li = document.createElement('li');
                li.innerHTML = '<time datetime="' + iso + '">' + cz + '</time><p>Text novinky…</p>';
                list.insertBefore(li, list.firstChild);
                var p = li.querySelector('p');
                p.focus();
                var r = document.createRange(); r.selectNodeContents(p);
                var sel = window.getSelection(); sel.removeAllRanges(); sel.addRange(r);
            }));
            list.parentNode.appendChild(tool);
        });
    }

    function onPaste(e) {
        e.preventDefault();
        var text = (e.clipboardData || window.clipboardData).getData('text/plain');
        document.execCommand('insertText', false, text);
    }

    function onSummaryClick(e) { if (editing) e.preventDefault(); }
    function onSummaryKey(e) {
        if (!editing) return;
        if (e.key === ' ' || e.key === 'Enter') {
            e.preventDefault();
            if (e.key === ' ') document.execCommand('insertText', false, ' ');
        }
    }
    function onPlainKey(e) { if (e.key === 'Enter') e.preventDefault(); }
    function onLinkClick(e) { if (editing) e.preventDefault(); }

    function setEditable(on) {
        $all('[data-edit]').forEach(function (el) {
            if (on) {
                el.setAttribute('contenteditable', 'true');
                el.addEventListener('paste', onPaste);
                if (el.getAttribute('data-edit-type') !== 'html') el.addEventListener('keydown', onPlainKey);
            } else {
                el.removeAttribute('contenteditable');
                el.removeEventListener('paste', onPaste);
                el.removeEventListener('keydown', onPlainKey);
            }
        });
        $all('details.news').forEach(function (d) { if (on) d.open = true; });
        document.body.classList.toggle('cms-editing', on);
    }

    function startEditing() {
        editing = true;
        snapshot = collect();
        setEditable(true);
        $all('[data-edit-href]').forEach(function (a) {
            a.setAttribute('data-pending-href', a.getAttribute('href') || '');
            a.removeAttribute('href');
        });
        setStatus('Režim úprav – klikněte do textu a pište.');
        renderBar();
    }

    function stopEditing() {
        editing = false;
        setEditable(false);
        $all('[data-edit-href]').forEach(function (a) {
            var url = a.getAttribute('data-pending-href');
            a.removeAttribute('data-pending-href');
            applyHref(a, url);
        });
        renderBar();
    }

    function cancel() {
        if (!window.confirm('Zahodit neuložené změny?')) return;
        stopEditing();
        apply(snapshot);
        setStatus('Změny zahozeny.');
    }

    function save() {
        var data = collect();
        btnSave.disabled = btnCancel.disabled = true;
        setStatus('Ukládám…');
        fetch(API + '/save.php', {
            method: 'POST',
            credentials: 'same-origin',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ data: data })
        })
            .then(function (r) { return r.json(); })
            .then(function (res) {
                if (!res || !res.success) throw new Error(res && res.message ? res.message : 'Uložení se nezdařilo.');
                state.fields = data;
                stopEditing();
                apply(data);
                setStatus('Uloženo.');
            })
            .catch(function (err) {
                setStatus('Chyba: ' + (err.message === 'Unauthorized' ? 'nemáte oprávnění nebo vypršelo přihlášení.' : err.message));
            })
            .then(function () { btnSave.disabled = btnCancel.disabled = false; });
    }

    /* Vrací přihlášeného uživatele (objekt), nebo null. */
    function currentUser() {
        return fetch(API + '/me.php', { credentials: 'same-origin', cache: 'no-store' })
            .then(function (r) { return r.json(); })
            .then(function (res) {
                setupRequired = !!(res && res.setup_required);
                return res && res.success && res.user ? res.user : null;
            })
            .catch(function () { return null; });
    }

    function canEdit(user) { return !!(user && user.can_edit_web === true); }

    /* ---------------- Přihlášení a odhlášení ---------------- */

    function closeLogin() {
        if (!loginModal) return;
        loginModal.parentNode.removeChild(loginModal);
        loginModal = null;
        if (location.hash === '#admin') history.replaceState(null, '', location.pathname + location.search);
    }

    var setupRequired = false;

    function openLogin() {
        injectStyles();
        if (bar) { setStatus('Jste přihlášen(a).'); return; }
        if (loginModal) return;
        var setup = setupRequired;
        loginModal = document.createElement('div');
        loginModal.className = 'cms-modal';
        loginModal.innerHTML = ''
            + '<form role="dialog" aria-modal="true" aria-labelledby="cms-login-title" novalidate>'
            + '<h2 id="cms-login-title">' + (setup ? 'Založení administrátora' : 'Administrace') + '</h2>'
            + '<p class="sub">' + (setup
                ? 'Zatím neexistuje žádný účet. Založte první účet administrátora tohoto webu.'
                : 'Přihlaste se účtem administrace webu projekty.cendai.cz.') + '</p>'
            + (setup ? '<label for="cms-name">Jméno a příjmení</label><input id="cms-name" name="fullname" type="text" autocomplete="name" required>' : '')
            + '<label for="cms-email">E-mail</label>'
            + '<input id="cms-email" name="email" type="email" autocomplete="username" required>'
            + '<label for="cms-pass">Heslo' + (setup ? ' (alespoň 10 znaků)' : '') + '</label>'
            + '<input id="cms-pass" name="password" type="password" autocomplete="' + (setup ? 'new-password' : 'current-password') + '" required>'
            + (setup ? '<label for="cms-pass2">Heslo znovu</label><input id="cms-pass2" name="password2" type="password" autocomplete="new-password" required>' : '')
            + '<p class="err" role="alert"></p>'
            + '<div class="row"><button type="button" class="no">Zavřít</button><button type="submit" class="go">' + (setup ? 'Založit účet' : 'Přihlásit') + '</button></div>'
            + '</form>';
        document.body.appendChild(loginModal);
        var form = loginModal.querySelector('form');
        var err = loginModal.querySelector('.err');
        var go = loginModal.querySelector('.go');
        loginModal.querySelector('.no').addEventListener('click', closeLogin);
        loginModal.addEventListener('click', function (e) { if (e.target === loginModal) closeLogin(); });
        loginModal.addEventListener('keydown', function (e) { if (e.key === 'Escape') closeLogin(); });
        form.addEventListener('submit', function (e) {
            e.preventDefault();
            var email = form.email.value.trim();
            var password = form.password.value;
            if (!email || !password) { err.textContent = 'Vyplňte e-mail a heslo.'; return; }
            var body = { email: email, password: password };
            if (setup) {
                body.name = form.fullname.value.trim();
                if (!body.name) { err.textContent = 'Vyplňte jméno.'; return; }
                if (password.length < 10) { err.textContent = 'Heslo musí mít alespoň 10 znaků.'; return; }
                if (password !== form.password2.value) { err.textContent = 'Hesla se neshodují.'; return; }
            }
            go.disabled = true;
            err.textContent = '';
            fetch(API + (setup ? '/setup.php' : '/login.php'), {
                method: 'POST',
                credentials: 'same-origin',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(body)
            })
                .then(function (r) { return r.json(); })
                .then(function (res) {
                    if (!res || !res.success) throw new Error(res && res.message ? res.message : 'Přihlášení se nezdařilo.');
                    setupRequired = false;
                    closeLogin();
                    buildBar(res.user);
                    setStatus(setup ? 'Účet administrátora založen.' : 'Přihlášeno.');
                })
                .catch(function (ex) {
                    err.textContent = ex && ex.message && ex.message !== 'Failed to fetch'
                        ? ex.message : 'Nepodařilo se spojit se serverem.';
                })
                .then(function () { go.disabled = false; });
        });
        (setup ? form.fullname : form.email).focus();
    }

    function logout() {
        if (editing) return;
        fetch(API + '/logout.php', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: '{}' })
            .catch(function () {})
            .then(function () { removeBar(); });
    }

    function init() {
        $all('details.news summary').forEach(function (s) {
            s.addEventListener('click', onSummaryClick);
            s.addEventListener('keydown', onSummaryKey);
        });
        $all('[data-edit-href]').forEach(function (a) { a.addEventListener('click', onLinkClick); });
        window.addEventListener('beforeunload', function (e) {
            if (editing) { e.preventDefault(); e.returnValue = ''; }
        });
        $all('[data-cms-login]').forEach(function (a) {
            a.addEventListener('click', function (e) { e.preventDefault(); openLogin(); });
        });
        Promise.all([load(), currentUser()]).then(function (r) {
            if (canEdit(r[1])) buildBar(r[1]);
            else if (location.hash === '#admin') openLogin();
        });
        window.addEventListener('hashchange', function () { if (location.hash === '#admin') openLogin(); });
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
    else init();
})();
