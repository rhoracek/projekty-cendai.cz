/*
 * Redakční úpravy webu projekty.cendai.cz.
 *
 * Využívá redakční systém hlavního webu cendai.cz (přihlášení i data jsou tam):
 *   - obsah:      GET  /api/edit/get_section.php?section=projekty
 *   - uložení:    POST /api/edit/save_section.php  (kontrola oprávnění + log změn na serveru)
 *   - oprávnění:  GET  /api/admin/auth/me.php      (user.can_edit_web, stejně jako hlavní aplikace)
 *
 * Editovatelné prvky jsou v HTML označeny atributem data-edit="klíč".
 *   data-edit-type="html"  -> formátovaný blok (odstavce, seznamy, tučné písmo, odkazy)
 *   bez typu               -> prostý text
 *   data-edit-href="klíč"  -> adresa odkazu (upravuje se tlačítkem „Odkaz“)
 * Text v HTML slouží jako výchozí obsah, dokud není v databázi uložena jiná verze.
 */
(function () {
    'use strict';

    var SECTION = 'projekty';
    // Redakční systém běží na cendai.cz; pro test lze přepsat přes window.CENDAI_API.
    var API = window.CENDAI_API || 'https://cendai.cz/api';
    var state = { data_cz: {}, data_en: {}, styles: {}, is_visible: 1 };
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
        return fetch(API + '/edit/get_section.php?section=' + SECTION, { credentials: 'omit' })
            .then(function (r) { return r.json(); })
            .then(function (res) {
                if (res && res.success && res.data) {
                    state.data_cz = res.data.data_cz || {};
                    state.data_en = res.data.data_en || {};
                    state.styles = res.data.styles || {};
                    state.is_visible = res.data.is_visible == null ? 1 : parseInt(res.data.is_visible, 10);
                    apply(state.data_cz);
                }
            })
            .catch(function () { /* bez spojení s API zůstává výchozí obsah */ });
    }

    /* ---------------- Rozhraní pro úpravy ---------------- */

    var bar, btnToggle, btnSave, btnCancel, statusEl, snapshot;

    function injectStyles() {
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
            + 'body:not(.cms-editing) .cms-tool{display:none}';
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

    function buildBar() {
        injectStyles();
        bar = document.createElement('div');
        bar.className = 'cms-bar';
        bar.setAttribute('role', 'toolbar');
        bar.setAttribute('aria-label', 'Redakční úpravy');
        statusEl = document.createElement('span');
        statusEl.className = 'cms-status';
        btnToggle = button('Upravit stránku', 'primary', startEditing);
        btnSave = button('Uložit', 'save', save);
        btnCancel = button('Zrušit', 'ghost', cancel);
        bar.appendChild(statusEl);
        bar.appendChild(btnToggle);
        bar.appendChild(btnCancel);
        bar.appendChild(btnSave);
        document.body.appendChild(bar);
        renderBar();
        buildTools();
    }

    function renderBar() {
        btnToggle.style.display = editing ? 'none' : '';
        btnSave.style.display = editing ? '' : 'none';
        btnCancel.style.display = editing ? '' : 'none';
    }

    /* Pomocná tlačítka: změna odkazu a přidání novinky. */
    function buildTools() {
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
        fetch(API + '/edit/save_section.php', {
            method: 'POST',
            credentials: 'include',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                section: SECTION,
                data_cz: data,
                data_en: state.data_en,
                styles: state.styles,
                is_visible: state.is_visible
            })
        })
            .then(function (r) { return r.json(); })
            .then(function (res) {
                if (!res || !res.success) throw new Error(res && res.message ? res.message : 'Uložení se nezdařilo.');
                state.data_cz = data;
                stopEditing();
                apply(data);
                setStatus('Uloženo.');
            })
            .catch(function (err) {
                setStatus('Chyba: ' + (err.message === 'Unauthorized' ? 'nemáte oprávnění nebo vypršelo přihlášení.' : err.message));
            })
            .then(function () { btnSave.disabled = btnCancel.disabled = false; });
    }

    function checkPermission() {
        return fetch(API + '/admin/auth/me.php', { credentials: 'include' })
            .then(function (r) { return r.json(); })
            .then(function (res) { return !!(res && res.success && res.user && res.user.can_edit_web === true); })
            .catch(function () { return false; });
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
        Promise.all([load(), checkPermission()]).then(function (r) { if (r[1]) buildBar(); });
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
    else init();
})();
