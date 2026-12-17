<?php
/* Správa komentářů administrátorem: smazání, případně schválení. */
require_once __DIR__ . '/_lib.php';
require_same_origin_post();
start_session();

$user = current_user();
if (!$user) {
    json_out(['success' => false, 'message' => 'Unauthorized'], 401);
}

$data = read_json_body();
$id = (string)($data['id'] ?? '');
$action = (string)($data['action'] ?? '');
if (!in_array($action, ['delete', 'approve'], true)) {
    json_out(['success' => false, 'message' => 'Neznámá akce.'], 400);
}

if (!is_dir(PROJEKTY_DATA_DIR)) {
    @mkdir(PROJEKTY_DATA_DIR, 0750, true);
}
$fp = fopen(PROJEKTY_DATA_DIR . '/.comments.lock', 'c');
if ($fp) {
    flock($fp, LOCK_EX);
}
$list = comments_all();
$found = null;
foreach ($list as $i => $c) {
    if ($c['id'] === $id) {
        $found = $c;
        if ($action === 'delete') {
            unset($list[$i]);
        } else {
            $list[$i]['status'] = 'approved';
        }
        break;
    }
}
$ok = $found ? comments_save($list) : false;
if ($fp) {
    flock($fp, LOCK_UN);
}
if (!$found) {
    json_out(['success' => false, 'message' => 'Komentář nenalezen.'], 404);
}
if (!$ok) {
    json_out(['success' => false, 'message' => 'Změnu se nepodařilo uložit.'], 500);
}

log_change($user, 'comment_' . $action, ['id' => $id, 'project' => $found['project'], 'name' => $found['name']]);
json_out(['success' => true]);
