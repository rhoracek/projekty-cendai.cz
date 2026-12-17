<?php
/*
 * Samostatná administrace webu projekty.cendai.cz.
 * Nezávisí na cendai.cz: vlastní účty, vlastní přihlášení a vlastní úložiště obsahu.
 *
 * Data se ukládají do složky /data jako soubory .php, které začínají řádkem
 * „<?php exit; ?>“. Přímým otevřením v prohlížeči se tak nikdy nezobrazí jejich
 * obsah, a to ani na serveru, který ignoruje .htaccess.
 */

if (!defined('PROJEKTY_DATA_DIR')) {
    define('PROJEKTY_DATA_DIR', __DIR__ . '/../data');
}

const GUARD = "<?php exit; ?>\n";
const MAX_CONTENT_BYTES = 500000;
const LOGIN_MAX_FAILS = 5;
const LOGIN_WINDOW = 900; // 15 minut

function json_out($payload, $status = 200)
{
    http_response_code($status);
    header('Content-Type: application/json; charset=utf-8');
    header('Cache-Control: no-store');
    echo json_encode($payload, JSON_UNESCAPED_UNICODE);
    exit();
}

function start_session()
{
    $https = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off')
        || (($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? '') === 'https');
    session_name('PROJEKTY_SESSION');
    session_set_cookie_params([
        'lifetime' => 0,
        'path' => '/',
        'domain' => '',
        'secure' => $https,
        'httponly' => true,
        'samesite' => 'Strict',
    ]);
    session_start();
}

/* Zápisové požadavky musí přijít z téhož webu (ochrana proti CSRF). */
function require_same_origin_post()
{
    if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
        json_out(['success' => false, 'message' => 'Nepovolená metoda.'], 405);
    }
    $origin = $_SERVER['HTTP_ORIGIN'] ?? '';
    if ($origin !== '') {
        $host = parse_url($origin, PHP_URL_HOST);
        $port = parse_url($origin, PHP_URL_PORT);
        $originHost = $host . ($port ? ':' . $port : '');
        if (strcasecmp($originHost, $_SERVER['HTTP_HOST'] ?? '') !== 0) {
            json_out(['success' => false, 'message' => 'Nepovolený původ požadavku.'], 403);
        }
    }
    if (stripos($_SERVER['CONTENT_TYPE'] ?? '', 'application/json') !== 0) {
        json_out(['success' => false, 'message' => 'Očekáván JSON.'], 415);
    }
}

function read_json_body()
{
    $raw = file_get_contents('php://input', false, null, 0, MAX_CONTENT_BYTES + 1);
    if ($raw === false || strlen($raw) > MAX_CONTENT_BYTES) {
        json_out(['success' => false, 'message' => 'Požadavek je příliš velký.'], 413);
    }
    $data = json_decode($raw, true);
    if (!is_array($data)) {
        json_out(['success' => false, 'message' => 'Neplatná data.'], 400);
    }
    return $data;
}

function data_path($name)
{
    return PROJEKTY_DATA_DIR . '/' . $name . '.php';
}

function data_read($name, $default)
{
    $file = data_path($name);
    if (!is_file($file)) {
        return $default;
    }
    $raw = file_get_contents($file);
    if ($raw === false) {
        return $default;
    }
    if (strpos($raw, GUARD) === 0) {
        $raw = substr($raw, strlen(GUARD));
    }
    $value = json_decode($raw, true);
    return is_array($value) ? $value : $default;
}

function data_write($name, $value)
{
    if (!is_dir(PROJEKTY_DATA_DIR) && !mkdir(PROJEKTY_DATA_DIR, 0750, true)) {
        return false;
    }
    $file = data_path($name);
    $tmp = $file . '.' . bin2hex(random_bytes(4)) . '.tmp';
    $json = json_encode($value, JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT);
    if ($json === false || file_put_contents($tmp, GUARD . $json, LOCK_EX) === false) {
        @unlink($tmp);
        return false;
    }
    return rename($tmp, $file);
}

function log_change($user, $action, $detail)
{
    if (!is_dir(PROJEKTY_DATA_DIR)) {
        @mkdir(PROJEKTY_DATA_DIR, 0750, true);
    }
    $file = data_path('changes');
    $line = json_encode([
        'time' => date('c'),
        'user' => $user ? $user['email'] : null,
        'action' => $action,
        'detail' => $detail,
    ], JSON_UNESCAPED_UNICODE) . "\n";
    $prefix = is_file($file) ? '' : GUARD;
    file_put_contents($file, $prefix . $line, FILE_APPEND | LOCK_EX);
}

function users()
{
    $u = data_read('users', []);
    return isset($u['users']) && is_array($u['users']) ? $u['users'] : [];
}

function public_user($u)
{
    return [
        'name' => $u['name'],
        'email' => $u['email'],
        'can_edit_web' => true,
    ];
}

function current_user()
{
    if (empty($_SESSION['projekty_user'])) {
        return null;
    }
    foreach (users() as $u) {
        if (strcasecmp($u['email'], $_SESSION['projekty_user']) === 0 && empty($u['disabled'])) {
            return $u;
        }
    }
    return null;
}

function client_ip()
{
    return $_SERVER['REMOTE_ADDR'] ?? 'unknown';
}

/* Jednoduché omezení počtu neúspěšných přihlášení z jedné adresy. */
function login_blocked()
{
    $attempts = data_read('login_attempts', []);
    $key = client_ip();
    $now = time();
    $list = array_values(array_filter($attempts[$key] ?? [], function ($t) use ($now) {
        return $t > $now - LOGIN_WINDOW;
    }));
    return count($list) >= LOGIN_MAX_FAILS;
}

function login_failed()
{
    $attempts = data_read('login_attempts', []);
    $now = time();
    foreach ($attempts as $ip => $list) {
        $attempts[$ip] = array_values(array_filter($list, function ($t) use ($now) {
            return $t > $now - LOGIN_WINDOW;
        }));
        if (!$attempts[$ip]) {
            unset($attempts[$ip]);
        }
    }
    $attempts[client_ip()][] = $now;
    data_write('login_attempts', $attempts);
}

function login_reset()
{
    $attempts = data_read('login_attempts', []);
    unset($attempts[client_ip()]);
    data_write('login_attempts', $attempts);
}

/* ---------------- Komentáře a poznámky ---------------- */

const COMMENT_PROJECTS = ['ipodani', 'ispis', 'isoud'];
const COMMENT_MAX_TEXT = 3000;
const COMMENT_RATE_MAX = 5;      // nejvýše 5 komentářů …
const COMMENT_RATE_WINDOW = 600; // … za 10 minut z jedné adresy
// true = nový komentář se zobrazí až po schválení administrátorem
const COMMENTS_REQUIRE_APPROVAL = false;

function comments_all()
{
    $c = data_read('comments', []);
    return isset($c['comments']) && is_array($c['comments']) ? $c['comments'] : [];
}

function comments_save($list)
{
    return data_write('comments', ['comments' => array_values($list)]);
}

function comment_public($c)
{
    return [
        'id' => $c['id'],
        'project' => $c['project'],
        'name' => $c['name'],
        'text' => $c['text'],
        'created_at' => $c['created_at'],
    ];
}

function comment_rate_limited()
{
    $rate = data_read('comment_rate', []);
    $now = time();
    foreach ($rate as $ip => $list) {
        $rate[$ip] = array_values(array_filter($list, function ($t) use ($now) {
            return $t > $now - COMMENT_RATE_WINDOW;
        }));
        if (!$rate[$ip]) {
            unset($rate[$ip]);
        }
    }
    $key = hash('sha256', client_ip());
    if (count($rate[$key] ?? []) >= COMMENT_RATE_MAX) {
        return true;
    }
    $rate[$key][] = $now;
    data_write('comment_rate', $rate);
    return false;
}
