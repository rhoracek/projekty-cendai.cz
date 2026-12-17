<?php
/*
 * Seznam komentářů. Veřejně jen zveřejněné komentáře bez e-mailu;
 * přihlášený administrátor vidí vše včetně e-mailu a stavu.
 */
require_once __DIR__ . '/_lib.php';
start_session();

$admin = current_user() !== null;
$project = (string)($_GET['project'] ?? '');

$out = [];
foreach (comments_all() as $c) {
    if ($project !== '' && $c['project'] !== $project) {
        continue;
    }
    if ($admin) {
        $out[] = comment_public($c) + ['email' => $c['email'], 'status' => $c['status']];
    } elseif ($c['status'] === 'approved') {
        $out[] = comment_public($c);
    }
}
usort($out, function ($a, $b) { return strcmp($b['created_at'], $a['created_at']); });

json_out(['success' => true, 'admin' => $admin, 'comments' => $out]);
