<?php
require_once __DIR__ . '/_lib.php';
require_same_origin_post();
start_session();

$_SESSION = [];
$p = session_get_cookie_params();
setcookie(session_name(), '', [
    'expires' => time() - 42000,
    'path' => $p['path'],
    'domain' => $p['domain'],
    'secure' => $p['secure'],
    'httponly' => $p['httponly'],
    'samesite' => 'Strict',
]);
session_destroy();
json_out(['success' => true]);
