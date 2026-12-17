<?php
require_once __DIR__ . '/_lib.php';
require_same_origin_post();
start_session();

if (login_blocked()) {
    json_out(['success' => false, 'message' => 'Příliš mnoho neúspěšných pokusů. Zkuste to za 15 minut.'], 429);
}

$data = read_json_body();
$email = trim((string)($data['email'] ?? ''));
$password = (string)($data['password'] ?? '');

foreach (users() as $u) {
    if (strcasecmp($u['email'], $email) === 0 && empty($u['disabled'])
        && password_verify($password, $u['password_hash'])) {
        session_regenerate_id(true);
        $_SESSION['projekty_user'] = $u['email'];
        login_reset();
        log_change($u, 'login', null);
        json_out(['success' => true, 'user' => public_user($u)]);
    }
}

login_failed();
json_out(['success' => false, 'message' => 'Nesprávný e-mail nebo heslo.'], 401);
