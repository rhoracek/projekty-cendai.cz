<?php
/* Vložení komentáře návštěvníkem. Jméno a e-mail jsou nepovinné. */
require_once __DIR__ . '/_lib.php';
require_same_origin_post();
start_session();

$data = read_json_body();

// Skryté pole, které vyplňují jen roboti.
if (trim((string)($data['website'] ?? '')) !== '') {
    json_out(['success' => true, 'pending' => true]);
}

$project = (string)($data['project'] ?? '');
$name = trim(preg_replace('/\s+/u', ' ', (string)($data['name'] ?? '')));
$email = trim((string)($data['email'] ?? ''));
$text = trim(str_replace("\r\n", "\n", (string)($data['text'] ?? '')));

if (!in_array($project, COMMENT_PROJECTS, true)) {
    json_out(['success' => false, 'message' => 'Neznámý projekt.'], 400);
}
if ($text === '') {
    json_out(['success' => false, 'message' => 'Napište text komentáře.'], 400);
}
if (mb_strlen($text) > COMMENT_MAX_TEXT) {
    json_out(['success' => false, 'message' => 'Komentář je příliš dlouhý (nejvýše ' . COMMENT_MAX_TEXT . ' znaků).'], 400);
}
if (mb_strlen($name) > 100) {
    json_out(['success' => false, 'message' => 'Jméno je příliš dlouhé.'], 400);
}
if ($email !== '' && (!filter_var($email, FILTER_VALIDATE_EMAIL) || strlen($email) > 200)) {
    json_out(['success' => false, 'message' => 'Neplatný e-mail. Pole můžete nechat prázdné.'], 400);
}
if (comment_rate_limited()) {
    json_out(['success' => false, 'message' => 'Odeslali jste příliš mnoho komentářů. Zkuste to prosím později.'], 429);
}

$isAdmin = current_user() !== null;
$comment = [
    'id' => bin2hex(random_bytes(8)),
    'project' => $project,
    'name' => $name,
    'email' => $email,
    'text' => $text,
    'created_at' => date('c'),
    'status' => (COMMENTS_REQUIRE_APPROVAL && !$isAdmin) ? 'pending' : 'approved',
];

if (!is_dir(PROJEKTY_DATA_DIR)) {
    @mkdir(PROJEKTY_DATA_DIR, 0750, true);
}
$fp = fopen(PROJEKTY_DATA_DIR . '/.comments.lock', 'c');
if ($fp) {
    flock($fp, LOCK_EX);
}
$list = comments_all();
$list[] = $comment;
$ok = comments_save($list);
if ($fp) {
    flock($fp, LOCK_UN);
}
if (!$ok) {
    json_out(['success' => false, 'message' => 'Komentář se nepodařilo uložit.'], 500);
}

json_out([
    'success' => true,
    'pending' => $comment['status'] === 'pending',
    'comment' => comment_public($comment),
]);
