<?php
/* Přihlášený uživatel; setup_required = zatím neexistuje žádný účet. */
require_once __DIR__ . '/_lib.php';
start_session();

$user = current_user();
json_out([
    'success' => $user !== null,
    'user' => $user ? public_user($user) : null,
    'setup_required' => count(users()) === 0,
]);
