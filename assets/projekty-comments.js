/*
 * Komentáře a poznámky k projektům (projekty.cendai.cz).
 *
 * Každý projekt má v HTML blok <details class="comments" data-comments="klíč">.
 * Skript do něj načte komentáře a formulář pro vložení nového.
 * Jméno a e-mail jsou nepovinné; e-mail se veřejně nezobrazuje (vidí ho jen administrátor).
 *
 * Serverová část: api/comments.php (seznam), api/comment_add.php (vložení),
 * api/comment_admin.php (smazání / schválení – jen administrátor).
 */
(function () {
    'use strict';

    var API = window.PROJEKTY_API || '/api';
    var MAX_TEXT = 3000;
    var isAdmin = false;
    var cache = {};

    function $all(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }

    function el(tag, attrs, text) {
        var e = document.createElement(tag);
        if (attrs) Object.keys(attrs).forEach(function (k) { e.setAttribute(k, attrs[k]); });
        if (text != null) e.textContent = text;
        return e;
    }

    function formatDate(iso) {
        var d = new Date(iso);
        if (isNaN(d)) return '';
        return d.getDate() + '. ' + (d.getMonth() + 1) + '. ' + d.getFullYear() + ' '
            + d.getHours() + ':' + String(d.getMinutes()).padStart(2, '0');
    }

    function post(path, body) {
        return fetch(API + path, {
            method: 'POST',
            credentials: 'same-origin',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body)
        }).then(function (r) { return r.json(); });
    }

    /* ---------- Seznam ---------- */

    function renderList(box) {
        var project = box.getAttribute('data-comments');
        var list = box.querySelector('.comment-list');
        var comments = cache[project] || [];
        list.textContent = '';
        var visible = comments.filter(function (c) { return c.status !== 'pending'; }).length;
        box.querySelector('.count').textContent = visible ? String(visible) : '';

        if (!comments.length) {
            list.appendChild(el('li', { 'class': 'empty' }, 'Zatím zde nejsou žádné komentáře. Buďte první.'));
            return;
        }
        comments.forEach(function (c) {
            var li = el('li');
            var meta = el('div', { 'class': 'meta' });
            meta.appendChild(el('span', { 'class': 'who' }, c.name || 'Anonymní návštěvník'));
            meta.appendChild(el('time', { datetime: c.created_at }, formatDate(c.created_at)));
            if (isAdmin && c.email) {
                var mail = el('a', { href: 'mailto:' + c.email }, c.email);
                meta.appendChild(mail);
            }
            if (c.status === 'pending') meta.appendChild(el('span', { 'class': 'pending' }, 'čeká na schválení'));
            if (isAdmin) {
                var tools = el('span', { 'class': 'admin' });
                if (c.status === 'pending') {
                    var ok = el('button', { type: 'button' }, 'Schválit');
                    ok.addEventListener('click', function () { manage(box, c, 'approve'); });
                    tools.appendChild(ok);
                }
                var del = el('button', { type: 'button', 'class': 'del' }, 'Smazat');
                del.addEventListener('click', function () { manage(box, c, 'delete'); });
                tools.appendChild(del);
                meta.appendChild(tools);
            }
            li.appendChild(meta);
            li.appendChild(el('p', { 'class': 'text' }, c.text));
            list.appendChild(li);
        });
    }

    function load(box) {
        var project = box.getAttribute('data-comments');
        return fetch(API + '/comments.php?project=' + encodeURIComponent(project), { credentials: 'same-origin', cache: 'no-store' })
            .then(function (r) { return r.json(); })
            .then(function (res) {
                if (res && res.success) {
                    isAdmin = !!res.admin;
                    cache[project] = res.comments || [];
                    renderList(box);
                }
            })
            .catch(function () {
                var list = box.querySelector('.comment-list');
                list.textContent = '';
                list.appendChild(el('li', { 'class': 'empty' }, 'Komentáře se nepodařilo načíst.'));
            });
    }

    function manage(box, c, action) {
        if (action === 'delete' && !window.confirm('Opravdu smazat tento komentář?')) return;
        post('/comment_admin.php', { id: c.id, action: action })
            .then(function (res) {
                if (!res || !res.success) throw new Error(res && res.message ? res.message : 'Akce se nezdařila.');
                return load(box);
            })
            .catch(function (e) { window.alert(e.message); });
    }

    /* ---------- Formulář ---------- */

    function buildForm(box) {
        var project = box.getAttribute('data-comments');
        var id = function (n) { return 'c-' + project + '-' + n; };
        var form = el('form', { 'class': 'comment-form', novalidate: '' });
        form.innerHTML = ''
            + '<h4>Přidat komentář nebo poznámku</h4>'
            + '<div><label for="' + id('name') + '">Jméno <span class="opt">(nepovinné)</span></label>'
            + '<input id="' + id('name') + '" name="name" type="text" maxlength="100" autocomplete="name"></div>'
            + '<div><label for="' + id('email') + '">E-mail <span class="opt">(nepovinné, nezveřejní se)</span></label>'
            + '<input id="' + id('email') + '" name="email" type="email" maxlength="200" autocomplete="email"></div>'
            + '<div class="full"><label for="' + id('text') + '">Komentář nebo poznámka</label>'
            + '<textarea id="' + id('text') + '" name="text" maxlength="' + MAX_TEXT + '" required></textarea></div>'
            + '<div class="hp" aria-hidden="true"><label>Web<input name="website" type="text" tabindex="-1" autocomplete="off"></label></div>'
            + '<p class="note">Jméno se zobrazí u komentáře; bez něj bude komentář uveden jako anonymní. '
            + 'E-mail uvidí jen správce webu, a to pro případnou odpověď.</p>'
            + '<div class="actions-row"><button type="submit">Odeslat</button><span class="msg" role="status"></span></div>';

        form.addEventListener('submit', function (e) {
            e.preventDefault();
            var msg = form.querySelector('.msg');
            var btn = form.querySelector('button');
            var text = form.text.value.trim();
            var email = form.email.value.trim();
            msg.className = 'msg err';
            if (!text) { msg.textContent = 'Napište text komentáře.'; form.text.focus(); return; }
            if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { msg.textContent = 'Zkontrolujte e-mail, nebo pole nechte prázdné.'; form.email.focus(); return; }
            btn.disabled = true;
            msg.className = 'msg';
            msg.textContent = 'Odesílám…';
            post('/comment_add.php', {
                project: project,
                name: form.name.value.trim(),
                email: email,
                text: text,
                website: form.website.value
            })
                .then(function (res) {
                    if (!res || !res.success) throw new Error(res && res.message ? res.message : 'Komentář se nepodařilo odeslat.');
                    form.text.value = '';
                    msg.className = 'msg';
                    msg.textContent = res.pending ? 'Děkujeme, komentář se zobrazí po schválení.' : 'Děkujeme, komentář byl přidán.';
                    return load(box);
                })
                .catch(function (err) {
                    msg.className = 'msg err';
                    msg.textContent = err.message === 'Failed to fetch' ? 'Nepodařilo se spojit se serverem.' : err.message;
                })
                .then(function () { btn.disabled = false; });
        });
        return form;
    }

    function init() {
        var boxes = $all('details.comments[data-comments]');
        boxes.forEach(function (box) {
            var body = box.querySelector('.comments-body');
            body.appendChild(el('ul', { 'class': 'comment-list', 'aria-live': 'polite' }));
            body.appendChild(buildForm(box));
            load(box);
        });
        document.addEventListener('projekty:auth', function () { boxes.forEach(load); });
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
    else init();
})();
