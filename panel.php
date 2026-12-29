<?php
/**
 * Panel de visitas. Usuario y clave en private/panel.php (se crean con scripts/clave-panel.sh).
 * Solo funciona por HTTPS. Sin JavaScript ni estilos en línea: la CSP del sitio no los permite.
 */
declare(strict_types=1);

require __DIR__ . '/medicion.php';

const DURACION_SESION = 8 * 3600;
const INTENTOS = 5;
const ESPERA_SEG = 900;

header('Cache-Control: no-store');
header('X-Robots-Tag: noindex, nofollow');

function e(string $s): string
{
    return htmlspecialchars($s, ENT_QUOTES, 'UTF-8');
}

function abrir_sesion(): void
{
    $carpeta = CARPETA_PRIVADA . '/sesiones';  // la temporal del hosting es compartida
    if (!is_dir($carpeta)) {
        @mkdir($carpeta, 0700, true);
    }
    session_save_path($carpeta);
    session_name('__Host-cgc');  // el prefijo impide que otro sitio de *.ferozo.com escriba esta cookie
    session_start([
        'use_strict_mode' => 1,
        'gc_maxlifetime' => DURACION_SESION,
        'gc_probability' => 1,
        'gc_divisor' => 20,
        'cookie_path' => '/',
        'cookie_secure' => true,
        'cookie_httponly' => true,
        'cookie_samesite' => 'Strict',
    ]);
}

function cerrar_sesion(): void
{
    $_SESSION = [];
    session_destroy();
    setcookie('__Host-cgc', '', ['expires' => 1, 'path' => '/', 'secure' => true, 'httponly' => true, 'samesite' => 'Strict']);
}

/** Devuelve el mensaje de error, o null si ingresó. */
function ingresar(array $cfg): ?string
{
    // Mismo código parcial de IP que contacto.php. Cada intento fallido suma un byte al archivo.
    if (!is_dir(CARPETA_MEDICION)) {
        @mkdir(CARPETA_MEDICION, 0700, true);
    }
    foreach (glob(CARPETA_MEDICION . '/*.intentos') ?: [] as $viejo) {
        if (time() - (int) @filemtime($viejo) >= ESPERA_SEG) {
            @unlink($viejo);
        }
    }
    $marca = CARPETA_MEDICION . '/' . substr(hash('sha256', $_SERVER['REMOTE_ADDR'] ?? ''), 0, 4) . '.intentos';
    if (is_file($marca) && filesize($marca) >= INTENTOS) {
        return 'Demasiados intentos. Esperá 15 minutos y probá de nuevo.';
    }
    $usuario = is_string($_POST['usuario'] ?? null) ? trim($_POST['usuario']) : '';
    $clave = is_string($_POST['clave'] ?? null) ? $_POST['clave'] : '';
    $claveOk = password_verify($clave, $cfg['clave']);
    if (!$claveOk || !hash_equals($cfg['usuario'], $usuario)) {
        file_put_contents($marca, '.', FILE_APPEND | LOCK_EX);
        return 'El usuario o la contraseña no coinciden.';
    }
    @unlink($marca);
    abrir_sesion();
    session_regenerate_id(true);
    // Si se cambia la clave, las sesiones abiertas dejan de valer
    $_SESSION = ['clave' => $cfg['clave'], 'vence' => time() + DURACION_SESION];
    return null;
}

function cabeza(string $titulo): void
{
    ?>
<!doctype html>
<html lang="es-AR">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="color-scheme" content="only light">
  <meta name="robots" content="noindex">
  <title><?= e($titulo) ?> | CGC Construcciones</title>
  <link rel="icon" href="assets/marca/favicon-cgc-construcciones.svg" type="image/svg+xml">
  <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Archivo:wdth,wght@62..125,100..900&display=swap">
  <link rel="stylesheet" href="assets/css/styles.css?v=20270146">
  <link rel="stylesheet" href="assets/css/panel.css?v=20270146">
</head>
<body>
<main class="panel">
    <?php
}

function pie(): never
{
    echo "</main>\n</body>\n</html>\n";
    exit;
}

function aviso(int $codigo, string $texto): never
{
    http_response_code($codigo);
    cabeza('Panel');
    echo '<p class="panel__aviso">' . e($texto) . '</p>';
    pie();
}

function numero(int $n): string
{
    return number_format($n, 0, ',', '.');
}

/** Información que aparece al apuntar, tocar o enfocar con el teclado el elemento que la contiene. */
function ayuda(string $texto): string
{
    return '<span class="panel__ayuda" role="tooltip">' . e($texto) . '</span>';
}

/** $filas: nombre => cantidad. $ayudas: nombre => qué significa. $unidad: [singular, plural]. */
function barras(string $titulo, array $filas, array $ayudas, array $unidad, string $nota): void
{
    $max = max(1, ...array_values($filas));
    $total = max(1, array_sum($filas));
    echo '<section><h2>' . e($titulo) . '</h2>';
    foreach ($filas as $nombre => $n) {
        $detalle = numero($n) . ' ' . $unidad[$n === 1 ? 0 : 1] . ', el ' . round($n / $total * 100) . ' % del total. ' . $ayudas[$nombre];
        printf(
            '<div class="panel__barra" tabindex="0"><span>%s</span><b>%s</b><svg aria-hidden="true"><rect width="%.1F%%" height="10" rx="3"/></svg>%s</div>',
            e($nombre), numero($n), $n / $max * 100, ayuda($detalle)
        );
    }
    echo '<p class="panel__nota panel__leer">' . e($nota) . '</p></section>';
}

const NIVELES = ['Sin actividad', 'Muy baja', 'Baja', 'Media baja', 'Media', 'Media alta', 'Alta', 'Muy alta'];

/** Nivel de calor: de 1 (verde) a 7 (rojo) según el máximo de su columna en el período; 0 = sin actividad. */
function nivel(int $n, int $max): int
{
    return $n > 0 ? min(7, 1 + intdiv($n * 7, $max)) : 0;
}

function celda(int $n, int $max, int $total, string $texto, string $que): string
{
    $nivel = nivel($n, $max);
    $detalle = $n ? 'Actividad ' . mb_strtolower(NIVELES[$nivel]) . ': ' . round($n / $total * 100) . " % $que." : 'Sin actividad en este período.';
    return "<td class=\"calor-$nivel\" tabindex=\"0\">" . e($texto) . ayuda($detalle) . '</td>';
}

/** Valores que abarca un nivel, con el mismo corte que nivel(). */
function rango(int $nivel, int $max, callable $formato): string
{
    $desde = max(1, (int) ceil(($nivel - 1) * $max / 7));
    $hasta = $nivel === 7 ? $max : (int) ceil($nivel * $max / 7) - 1;
    if ($max < 1 || $desde > $hasta) {
        return '–';
    }
    $a = $formato($desde);
    $b = $formato($hasta);
    return $a === $b ? $a : "$a a $b";
}

function duracion(int $seg): string
{
    return $seg < 60 ? "$seg s" : number_format((int) round($seg / 60), 0, ',', '.') . ' min';
}

// ===== Acceso =====
if (!in_array(strtolower((string) ($_SERVER['HTTPS'] ?? '')), ['on', '1'], true)) {
    aviso(403, 'Este panel solo se abre por una dirección segura (https).');
}
$cfg = is_file(CARPETA_PRIVADA . '/panel.php') ? require CARPETA_PRIVADA . '/panel.php' : null;
if (!is_array($cfg) || !isset($cfg['usuario'], $cfg['clave'])) {
    aviso(503, 'El panel todavía no tiene usuario y contraseña.');
}
if (isset($_COOKIE['__Host-cgc'])) {
    abrir_sesion();
}
$error = null;
if ($_SERVER['REQUEST_METHOD'] === 'POST') {
    // SameSite no alcanza: los demás *.ferozo.com cuentan como el mismo sitio
    if (($_SERVER['HTTP_ORIGIN'] ?? '') !== 'https://' . $_SERVER['HTTP_HOST']) {
        aviso(403, 'No pudimos validar el pedido. Volvé a abrir el panel.');
    }
    if (isset($_POST['salir'])) {
        if (session_status() === PHP_SESSION_ACTIVE) {
            cerrar_sesion();
        }
    } else {
        $error = ingresar($cfg);
    }
    if ($error === null) {
        header('Location: panel.php', true, 303);
        exit;
    }
}
$adentro = ($_SESSION['clave'] ?? '') === $cfg['clave'] && ($_SESSION['vence'] ?? 0) > time();

if (!$adentro) {
    cabeza('Ingresar');
    ?>
  <form class="panel__ingreso" method="post" action="panel.php">
    <img src="assets/marca/logo-cgc-construcciones.svg" width="158" height="72" alt="CGC Construcciones">
    <?php if ($error) echo '<p class="panel__error" role="alert">' . e($error) . '</p>'; ?>
    <label for="usuario">Usuario</label>
    <input id="usuario" name="usuario" autocomplete="username" autocapitalize="none" required>
    <label for="clave">Contraseña</label>
    <input id="clave" name="clave" type="password" autocomplete="current-password" required>
    <button type="submit">Ingresar</button>
  </form>
    <?php
    pie();
}

// ===== Datos del período =====
$periodos = ['mes' => 'Este mes', 'anterior' => 'Mes pasado', 'anio' => '12 meses'];
$periodo = is_string($_GET['p'] ?? null) && isset($periodos[$_GET['p']]) ? $_GET['p'] : 'mes';
$primero = new DateTimeImmutable('first day of this month');
$t = [];
$columnas = [];  // etiqueta => visitas
try {
    if ($periodo === 'anio') {
        for ($i = 11; $i >= 0; $i--) {
            $mes = $primero->modify("-$i months");
            $datos = leer_mes($mes->format('Y-m'));
            foreach ($datos as $k => $n) {
                $t[$k] = ($t[$k] ?? 0) + $n;
            }
            $columnas[$mes->format('m/Y')] = $datos['visitas'] ?? 0;
        }
    } else {
        $mes = $periodo === 'mes' ? $primero : $primero->modify('-1 month');
        $t = leer_mes($mes->format('Y-m'));
        $ultimo = (int) ($periodo === 'mes' ? date('j') : $mes->format('t'));
        for ($d = 1; $d <= $ultimo; $d++) {
            $columnas[(string) $d] = $t[sprintf('dia.%02d', $d)] ?? 0;
        }
    }
} catch (Throwable $ex) {
    error_log('Panel CGC: ' . $ex->getMessage());
    $t = null;
}

cabeza('Visitas');
?>
  <header class="panel__cabecera">
    <img src="assets/marca/logo-cgc-construcciones.svg" width="105" height="48" alt="CGC Construcciones">
    <form method="post" action="panel.php"><button name="salir" value="1">Salir</button></form>
  </header>
  <nav class="panel__periodos" aria-label="Período">
<?php foreach ($periodos as $k => $nombre) {
    printf('<a href="panel.php?p=%s"%s>%s</a>', $k, $k === $periodo ? ' aria-current="page"' : '', $nombre);
} ?>
  </nav>
<?php
if ($t === null) {
    echo '<p class="panel__aviso">No pudimos leer los datos. Probá de nuevo.</p>';
    pie();
}
if (!$t) {
    echo '<p class="panel__aviso">Todavía no hay visitas en este período.</p>';
    pie();
}
$v = fn (string $k): int => (int) ($t[$k] ?? 0);
$grupo = function (array $nombres, string $prefijo) use ($v): array {
    $filas = [];
    foreach ($nombres as $k => $nombre) {
        $filas[$nombre] = $v("$prefijo.$k");
    }
    return $filas;
};
$visitas = $v('visitas');
$contactos = $v('contacto');
$max = max(1, ...array_values($columnas));
$paso = 310 / count($columnas);
$etiquetas = array_map('strval', array_keys($columnas));
?>
  <div class="panel__dos panel__dos--inicio">
    <section>
      <h1>Visitas al sitio</h1>
      <p class="panel__numero"><?= numero($visitas) ?></p>
      <p class="panel__nota">En <?= $contactos === 1 ? '1 visita' : numero($contactos) . ' visitas' ?> tocaron WhatsApp o enviaron el formulario.</p>
      <p class="panel__nota panel__leer">Una visita se cuenta cuando alguien se queda 3 segundos o toca algo. Si entra dos veces, suma dos.</p>
    </section>
    <section>
      <h2><?= $periodo === 'anio' ? 'Visitas por mes' : 'Visitas por día' ?></h2>
      <svg class="panel__columnas" viewBox="0 -16 310 106" role="img" aria-label="<?php
        echo e(implode(', ', array_map(fn ($c, $n) => "$c: $n", $etiquetas, $columnas))); ?>">
<?php $i = 0;
foreach ($columnas as $c => $n) {
    $alto = $n / $max * 90;
    $x = $i++ * $paso;
    $ancla = $x < 60 ? 'start' : ($x > 250 ? 'end' : 'middle');
    printf('<g><rect class="panel__zona" x="%.2F" y="-16" width="%.2F" height="106"/><rect x="%.2F" y="%.2F" width="%.2F" height="%.2F" rx="1.5"/><text x="%.2F" y="-5" text-anchor="%s">%s: %s</text></g>',
        $x, $paso, $x, 90 - $alto, min(20, $paso * .75), $alto, $x + ($ancla === 'end' ? $paso : 0), $ancla,
        e($periodo === 'anio' ? (string) $c : "Día $c"), numero($n) . ($n === 1 ? ' visita' : ' visitas'));
} ?>
      </svg>
      <p class="panel__nota panel__ejes"><span><?= e($etiquetas[0]) ?></span><span><?= count($etiquetas) > 1 ? e(end($etiquetas)) : '' ?></span></p>
      <p class="panel__nota panel__leer">Cada columna es un <?= $periodo === 'anio' ? 'mes' : 'día' ?>: cuanto más alta, más visitas. Un pico suele coincidir con una publicación o una recomendación.</p>
    </section>
  </div>
  <div class="panel__dos">
    <section>
      <h2>Mapa de calor: qué partes miran más</h2>
<?php
$segundos = $grupo(SECCIONES, 'seg');
$clics = $grupo(SECCIONES, 'clic');
?>
      <p class="panel__nota">Las secciones, en el orden del sitio. El rojo marca el máximo del período, en <?= numero($visitas) ?> visitas.</p>
      <table>
        <thead><tr><th scope="col">Sección</th><th scope="col">Tiempo</th><th scope="col">Clics</th></tr></thead>
        <tbody>
<?php
foreach (SECCIONES as $nombre) {
    echo '<tr><th scope="row">' . e($nombre) . '</th>'
        . celda($segundos[$nombre], max($segundos), max(1, array_sum($segundos)), duracion($segundos[$nombre]), 'de todo el tiempo en el sitio')
        . celda($clics[$nombre], max($clics), max(1, array_sum($clics)), numero($clics[$nombre]), 'de todos los clics en secciones') . "</tr>\n";
}
?>
        </tbody>
      </table>
      <p class="panel__nota panel__leer"><strong>Tiempo:</strong> lo que sumaron todas las visitas con esa sección en pantalla. Las secciones largas acumulan más. <strong>Clics:</strong> toques en cualquier parte de la sección, no solo en botones.</p>

      <h3>Cómo se compone la escala</h3>
      <p class="panel__nota">Tomamos la sección con más actividad y dividimos ese valor en siete partes iguales. Tiempo y clics tienen cada uno su máximo.</p>
      <table class="panel__escala">
        <thead><tr><th scope="col">Actividad</th><th scope="col">Tiempo</th><th scope="col">Clics</th></tr></thead>
        <tbody>
<?php
for ($n = 7; $n >= 0; $n--) {
    printf('<tr><th scope="row"><i class="calor-%d"></i>%s</th><td>%s</td><td>%s</td></tr>', $n, NIVELES[$n],
        $n ? e(rango($n, max($segundos), 'duracion')) : '0', $n ? e(rango($n, max($clics), 'numero')) : '0');
}
?>
        </tbody>
      </table>
      <p class="panel__nota panel__leer">Los valores se recalculan solos con cada visita. Rojo no es malo: es lo que más se mira. El color compara secciones entre sí; para comparar un mes con otro, mirá los números.<?= $visitas < 30 ? ' Con pocas visitas, los colores pueden cambiar mucho.' : '' ?></p>
    </section>
    <div>
<?php
$botones = $grupo(BOTONES, 'boton');
arsort($botones);
barras('Qué botones tocan', $botones, [
    'WhatsApp' => 'Abrieron el chat. No sabemos si llegaron a escribir.',
    'Formulario enviado' => 'Consultas que se enviaron bien.',
    'Correo' => 'Tocaron la dirección de correo.',
    'Cómo llegar' => 'Abrieron el mapa para ir a la oficina.',
    'Dirección' => 'Tocaron la dirección, que también abre el mapa.',
    'Fichas de obra' => 'Obras que se abrieron para ver el detalle.',
], ['vez', 'veces'], 'Cuenta todas las veces: una misma visita puede sumar varias. WhatsApp y Formulario enviado son los que muestran interés en contratar.');
// Cada visita suma una vez al pasar cada marca: el tramo es la resta entre marcas
$pasaron = [$visitas, $v('dur.10'), $v('dur.30'), $v('dur.60'), $v('dur.180'), 0];
$tramos = [];
foreach (['Menos de 10 s', '10 a 30 s', '30 a 60 s', '1 a 3 min', 'Más de 3 min'] as $i => $nombre) {
    $tramos[$nombre] = max(0, $pasaron[$i] - $pasaron[$i + 1]);
}
barras('Cuánto se quedan', $tramos, [
    'Menos de 10 s' => 'Miraron la portada y se fueron.',
    '10 a 30 s' => 'Dieron un vistazo rápido.',
    '30 a 60 s' => 'Recorrieron parte del sitio.',
    '1 a 3 min' => 'Leyeron con atención.',
    'Más de 3 min' => 'Recorrieron el sitio a fondo.',
], ['visita', 'visitas'], 'Cada visita está en un solo tramo. El tiempo se frena si cambian de pestaña o pasan un minuto sin hacer nada.');
barras('Desde qué dispositivo', $grupo(DISPOSITIVOS, 'disp'), [
    'Teléfono' => 'Entraron desde un celular.',
    'Computadora' => 'Entraron desde una computadora de escritorio o portátil.',
    'Tablet' => 'Entraron desde una tablet o un iPad.',
], ['visita', 'visitas'], 'Indica en qué pantalla conviene revisar primero cada cambio del sitio.');
barras('De dónde llegan', $grupo(ORIGENES, 'origen'), [
    'Directo' => 'Escribieron la dirección o abrieron un enlace que no informa de dónde viene.',
    'Buscador' => 'Llegaron desde Google, Bing u otro buscador.',
    'Redes' => 'Llegaron desde Instagram, Facebook, LinkedIn u otra red.',
    'Otro' => 'Llegaron desde un enlace en otro sitio.',
], ['visita', 'visitas'], 'Muchos enlaces abiertos desde WhatsApp o Instagram no avisan su origen y aparecen como Directo.');
?>
    </div>
  </div>
  <p class="panel__nota panel__final">Contamos visitas, no personas. Los números son orientativos: algunas visitas no llegan a registrarse. Apuntá o tocá cualquier dato para ver qué significa.</p>
<?php
pie();
