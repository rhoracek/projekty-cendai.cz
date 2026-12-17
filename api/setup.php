<?php
/*
 * Založení prvního administrátora. Funguje jen dokud neexistuje žádný účet;
 * potom vrací chybu a nic nemění.
 */
require_once __DIR__ . '/_lib.php';
require_same_origin_post();
start_session();

if (count(users()) > 0) {
    json_out(['success' => false, 'message' => 'Administrátor už byl založen. Přihlaste se.'], 409);
}

$data = read_json_body();
$name = trim((string)($data['name'] ?? ''));
$email = trim((string)($data['email'] ?? ''));
$password = (string)($data['password'] ?? '');

if ($name === '' || mb_strlen($name) > 100) {
    json_out(['success' => false, 'message' => 'Vyplňte jméno.'], 400);
}
if (!filter_var($email, FILTER_VALIDATE_EMAIL)) {
    json_out(['success' => false, 'message' => 'Neplatný e-mail.'], 400);
}
if (strlen($password) < 10) {
    json_out(['success' => false, 'message' => 'Heslo musí mít alespoň 10 znaků.'], 400);
}

$user = [
    'name' => $name,
    'email' => $email,
    'password_hash' => password_hash($password, PASSWORD_DEFAULT),
    'created_at' => date('c'),
];

if (!is_dir(PROJEKTY_DATA_DIR)) {
    @mkdir(PROJEKTY_DATA_DIR, 0750, true);
}
$fp = fopen(PROJEKTY_DATA_DIR . '/.setup.lock', 'c');
if (!$fp || !flock($fp, LOCK_EX)) {
    json_out(['success' => false, 'message' => 'Chyba serveru.'], 500);
}
if (count(users()) > 0) {
    json_out(['success' => false, 'message' => 'Administrátor už byl založen. Přihlaste se.'], 409);
}
if (!data_write('users', ['users' => [$user]])) {
    json_out(['success' => false, 'message' => 'Nepodařilo se uložit účet. Zkontrolujte práva zápisu do složky data.'], 500);
}
flock($fp, LOCK_UN);

session_regenerate_id(true);
$_SESSION['projekty_user'] = $email;
log_change($user, 'setup', null);
json_out(['success' => true, 'user' => public_user($user)]);
