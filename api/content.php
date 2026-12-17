<?php
/* Veřejné čtení obsahu stránky (bez přihlášení). */
require_once __DIR__ . '/_lib.php';

$content = data_read('content', []);
json_out([
    'success' => true,
    'data' => isset($content['fields']) && is_array($content['fields']) ? $content['fields'] : new stdClass(),
    'updated_at' => $content['updated_at'] ?? null,
]);
