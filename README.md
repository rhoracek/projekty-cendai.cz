# projekty.cendai.cz

Statický web s přehledem projektů CENDAI (iPodání, iSpis, iSoud).
Grafika vychází z hlavního webu [cendai.cz](https://cendai.cz); menu odkazuje zpět na cendai.cz.

- `index.html` – celá stránka (styly jsou přímo v souboru)
- `img/` – logo a ikona převzaté z cendai.cz

Nasazení: obsah repozitáře nahrát do kořene webu pro doménu `projekty.cendai.cz`.

## Redakční úpravy

Texty, odkazy a novinky lze upravovat přímo na stránce. Úpravy využívají redakční systém
hlavního webu cendai.cz (sekce `projekty` v tabulce `site_sections`, změny se logují do `site_changes_logs`):

1. Přihlaste se do administrace na https://cendai.cz (účet s oprávněním upravovat web).
2. Ve stejném prohlížeči otevřete https://projekty.cendai.cz – vpravo dole se zobrazí „Upravit stránku“.
3. Upravte texty, případně „Odkaz…“ / „+ Přidat novinku“, a dejte „Uložit“.

Na straně cendai.cz je k tomu potřeba, aby `api/admin/auth/session.php` povoloval původ
`https://projekty.cendai.cz` (CORS) a `api/edit/save_section.php` uměl sekci `projekty` založit.
Skript: `assets/projekty-edit.js`.
