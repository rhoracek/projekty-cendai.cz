<?php
/* Uložení obsahu stránky – jen pro přihlášeného administrátora. */
require_once __DIR__ . '/_lib.php';
require_same_origin_post();
start_session();

$user = current_user();
if (!$user) {
    json_out(['success' => false, 'message' => 'Unauthorized'], 401);
}

$data = read_json_body();
$fields = $data['data'] ?? null;
if (!is_array($fields)) {
    json_out(['success' => false, 'message' => 'Neplatná data.'], 400);
}

$clean = [];
foreach ($fields as $key => $value) {
    if (!is_string($key) || !preg_match('/^[a-z0-9_]+\.[a-z0-9_]+$/', $key) || !is_string($value)) {
        json_out(['success' => false, 'message' => 'Neplatné pole: ' . (is_string($key) ? $key : '?')], 400);
    }
    $clean[$key] = $value;
}

$old = data_read('content', []);
$oldFields = isset($old['fields']) && is_array($old['fields']) ? $old['fields'] : [];
$changed = [];
foreach ($clean as $key => $value) {
    if (!array_key_exists($key, $oldFields) || $oldFields[$key] !== $value) {
        $changed[] = $key;
    }
}

if (!data_write('content', ['fields' => $clean, 'updated_at' => date('c'), 'updated_by' => $user['email']])) {
    json_out(['success' => false, 'message' => 'Nepodařilo se uložit. Zkontrolujte práva zápisu do složky data.'], 500);
}
log_change($user, 'save', $changed);
json_out(['success' => true, 'changed' => $changed]);
