# projekty.cendai.cz

Statický web s přehledem projektů CENDAI (iPodání, iSpis, iSoud).
Grafika vychází z hlavního webu [cendai.cz](https://cendai.cz); menu odkazuje zpět na cendai.cz.

- `index.html` – celá stránka (styly jsou přímo v souboru)
- `img/` – logo a ikona převzaté z cendai.cz

Nasazení: obsah repozitáře nahrát do kořene webu pro doménu `projekty.cendai.cz`.

## Administrace (samostatná, nezávislá na cendai.cz)

Web má vlastní administraci: vlastní účty, přihlášení i úložiště obsahu. Databázi nepotřebuje,
stačí PHP 7.4+ a možnost zápisu do složky `data/`.

**První spuštění:** v patičce klikněte na „Administrace“ (nebo otevřete `…/#admin`). Dokud
neexistuje žádný účet, okno nabídne založení prvního administrátora (jméno, e-mail, heslo
alespoň 10 znaků). Poté se založení zablokuje a okno slouží jen k přihlášení.

**Úpravy:** po přihlášení je vpravo dole lišta „Upravit stránku“ – texty se upravují přímo
na stránce, „Odkaz…“ mění adresu tlačítka, „+ Přidat novinku“ přidá novinku; „Uložit“ uloží.

Struktura:

- `api/` – PHP rozhraní (`content.php` čtení, `save.php` uložení, `login.php`, `logout.php`, `me.php`, `setup.php`)
- `assets/projekty-edit.js` – redakční režim a přihlašovací okno
- `data/` – obsah (`content.php`), účty (`users.php`), záznam změn (`changes.php`).
  Soubory začínají `<?php exit; ?>`, takže je nelze stáhnout ani bez `.htaccess`.
  Do repozitáře se neukládají; **při nahrávání nové verze webu složku `data/` na serveru nepřepisujte.**

Ochrana: hesla jsou uložena jako hash, přihlášení je omezeno na 5 chybných pokusů za 15 minut
z jedné adresy, zápis je možný jen z téhož webu (kontrola původu, cookie SameSite=Strict).
Obsah se při zobrazení čistí od nepovolených značek a skriptů.

## Komentáře a poznámky

Každý projekt má sekci „Komentáře a poznámky“. Návštěvník napíše text; jméno a e-mail jsou nepovinné.
Veřejně se zobrazí jméno (nebo „Anonymní návštěvník“), datum a text – **e-mail se nezveřejňuje**,
vidí ho jen přihlášený administrátor. Administrátor může komentář smazat (zapíše se do záznamu změn).

- Ochrana proti spamu: nejvýše 5 komentářů za 10 minut z jedné adresy, skryté pole pro roboty, max. 3 000 znaků.
- Text se zobrazuje jako prostý text (bez HTML).
- Předběžné schvalování: v `api/_lib.php` nastavte `COMMENTS_REQUIRE_APPROVAL = true` – nové
  komentáře se pak zobrazí až po kliknutí na „Schválit“.
- Data: `data/comments.php`. API: `api/comments.php`, `api/comment_add.php`, `api/comment_admin.php`.
- Skript: `assets/projekty-comments.js`.

Další účet zatím nelze přidat přes web; případné přidání nebo obnovu hesla připraví správce webu.
