<?php
/**
 * Panel de visitas. Usuario y clave en private/panel.php (se crean con scripts/clave-panel.sh).
 * Dirección: ?p=hoy|semana|mes|anio (con n = cuántos períodos atrás) o ?p=rango&desde=…&hasta=…; csv=resumen|diario descarga.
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
  <link rel="icon" href="favicon.ico" sizes="48x48">
  <link rel="icon" href="assets/marca/favicon-cgc-construcciones.svg?v=20261229" type="image/svg+xml">
  <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Archivo:wdth,wght@62..125,100..900&display=swap">
  <link rel="stylesheet" href="assets/css/styles.css?v=20270147">
  <link rel="stylesheet" href="assets/css/panel.css?v=20270148">
</head>
<body class="panel-pagina">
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
    echo '<p class="ancho aviso">' . e($texto) . '</p>';
    pie();
}

/** null = sin datos guardados. */
function numero(?int $n): string
{
    return $n === null ? '–' : number_format($n, 0, ',', '.');
}

/** Información que aparece al apuntar, tocar o enfocar con el teclado el elemento que la contiene. */
function ayuda(string $texto): string
{
    return '<span class="panel__ayuda" role="tooltip">' . e($texto) . '</span>';
}

// ===== Períodos y datos =====

/** Datos de un mes ('AAAA-MM'), leídos una sola vez por pedido. */
function mes(string $ym): array
{
    static $leidos = [];
    return $leidos[$ym] ??= completar_dia(leer_mes($ym));
}

/**
 * La primera versión sumaba el detalle solo al mes. Si a un único día le faltan visitas con detalle,
 * lo que el mes tiene de más es de ese día. La hora no se guardó y no se puede deducir.
 */
function completar_dia(array $mes): array
{
    $dias = $mes['dias'] ?? [];
    $faltan = [];
    foreach ($mes as $k => $n) {
        if (str_starts_with((string) $k, 'dia.') && $n > ($dias[substr($k, 4)]['visitas'] ?? 0)) {
            $faltan[] = substr($k, 4);
        }
    }
    if (count($faltan) !== 1) {
        return $mes;
    }
    foreach ($mes as $k => $n) {
        $resto = is_int($n) && !str_starts_with((string) $k, 'dia.') ? $n - array_sum(array_column($dias, $k)) : 0;
        if ($resto > 0) {
            $mes['dias'][$faltan[0]][$k] = ($dias[$faltan[0]][$k] ?? 0) + $resto;
        }
    }
    return $mes;
}

/** Primer día con visitas, o null si todavía no hay ninguna. */
function primer_dia(): ?DateTimeImmutable
{
    $archivos = glob(CARPETA_MEDICION . '/[0-9][0-9][0-9][0-9]-[0-9][0-9].json') ?: [];
    sort($archivos);
    foreach ($archivos as $ruta) {
        $ym = basename($ruta, '.json');
        $dias = [];
        foreach (mes($ym) as $k => $_) {
            if (str_starts_with((string) $k, 'dia.')) {
                $dias[] = substr($k, 4);
            }
        }
        if ($dias) {
            return new DateTimeImmutable($ym . '-' . min($dias));
        }
    }
    return null;
}

function visitas_del_dia(DateTimeImmutable $d): int
{
    return (int) (mes($d->format('Y-m'))['dia.' . $d->format('d')] ?? 0);
}

/** Totales de un día; vacío si es anterior a guardar el detalle por día. */
function detalle_del_dia(DateTimeImmutable $d): array
{
    return mes($d->format('Y-m'))['dias'][$d->format('d')] ?? [];
}

function dias_entre(DateTimeImmutable $a, DateTimeImmutable $b): int
{
    return (int) $a->diff($b)->format('%r%a') + 1;
}

/**
 * Totales entre dos días. Los meses enteros salen del total del mes; los demás, de la suma de sus días.
 * 'conDetalle' son las visitas que además tienen botones, tiempos, dispositivo y origen.
 */
function juntar(DateTimeImmutable $a, DateTimeImmutable $b): array
{
    $t = ['visitas' => 0, 'conDetalle' => 0];
    $hoy = new DateTimeImmutable('today');
    for ($d = $a; $d <= $b;) {
        $fin = $d->modify('last day of this month');
        $entero = $d->format('j') === '1' && ($b >= $fin || $b >= $hoy);
        $hasta = min($fin, $b);
        if ($entero) {
            $partes = [mes($d->format('Y-m'))];
            $t['conDetalle'] += $partes[0]['visitas'] ?? 0;
        } else {
            $partes = [];
            for ($x = $d; $x <= $hasta; $x = $x->modify('+1 day')) {
                $det = detalle_del_dia($x);
                $t['conDetalle'] += $det['visitas'] ?? 0;
                $det['visitas'] = visitas_del_dia($x);
                $partes[] = $det;
            }
        }
        foreach ($partes as $parte) {
            foreach ($parte as $k => $n) {
                if (is_int($n) && !str_starts_with((string) $k, 'dia.')) {
                    $t[$k] = ($t[$k] ?? 0) + $n;
                }
            }
        }
        $d = $fin->modify('+1 day');
    }
    return $t;
}

/** Hay visitas contadas, pero ningún otro dato de ellas: un 0 diría que no pasó nada. */
function sin_detalle(array $t): bool
{
    return $t['visitas'] > 0 && !array_diff_key($t, ['visitas' => 0, 'conDetalle' => 0]);
}

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const SEMANA = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];

function nombre_mes(DateTimeImmutable $d): string
{
    return MESES[(int) $d->format('n') - 1];
}

function nombre_dia(DateTimeImmutable $d): string
{
    return SEMANA[(int) $d->format('w')];
}

function mayuscula(string $s): string
{
    return mb_strtoupper(mb_substr($s, 0, 1)) . mb_substr($s, 1);
}

/** "Del 1 al 29 de diciembre de 2026": no repite el mes ni el año si coinciden. */
function titulo(DateTimeImmutable $a, DateTimeImmutable $b): string
{
    $fin = $b->format('j') . ' de ' . nombre_mes($b) . ' de ' . $b->format('Y');
    if ($a == $b) {
        return mayuscula(nombre_dia($a)) . " $fin";
    }
    $inicio = $a->format('j');
    if ($a->format('Y-m') !== $b->format('Y-m')) {
        $inicio .= ' de ' . nombre_mes($a);
    }
    if ($a->format('Y') !== $b->format('Y')) {
        $inicio .= ' de ' . $a->format('Y');
    }
    return "Del $inicio al $fin";
}

/** Fecha 'AAAA-MM-DD' de un parámetro, o null si no es válida. */
function fecha(mixed $s): ?DateTimeImmutable
{
    if (!is_string($s) || !preg_match('/^(\d{4})-(\d\d)-(\d\d)$/', $s, $m) || !checkdate((int) $m[2], (int) $m[3], (int) $m[1])) {
        return null;
    }
    return new DateTimeImmutable($s);
}

const PERIODOS = ['hoy' => 'Hoy', 'semana' => 'Semana', 'mes' => 'Mes', 'anio' => '12 meses', 'rango' => 'Elegir período'];

/**
 * Período pedido por la dirección. a y b: primer y último día; pa y pb: el tramo anterior del mismo largo;
 * n: cuántos períodos atrás; unidad: qué es cada columna; cierre: último día del gráfico (el mes en curso muestra los que faltan).
 */
function periodo(array $q, ?DateTimeImmutable $primero): array
{
    $hoy = new DateTimeImmutable('today');
    $p = is_string($q['p'] ?? null) && isset(PERIODOS[$q['p']]) ? $q['p'] : 'mes';
    $n = is_string($q['n'] ?? null) && ctype_digit($q['n']) ? min(1000, (int) $q['n']) : 0;
    $mes = $hoy->modify('first day of this month');
    $unidad = 'dia';
    $cierre = null;
    if ($p === 'hoy') {
        $a = $b = $hoy->modify("-$n days");
        $pa = $pb = $a->modify('-1 day');
        $unidad = 'hora';
        $antes = $n ? 'el día anterior' : 'ayer hasta las ' . date('G') . ' h';
    } elseif ($p === 'semana') {
        $b = $hoy->modify('-' . 7 * $n . ' days');
        $a = $b->modify('-6 days');
        $pb = $a->modify('-1 day');
        $pa = $pb->modify('-6 days');
        $antes = 'en los 7 días anteriores';
    } elseif ($p === 'mes') {
        $a = $mes->modify("-$n months");
        $cierre = $a->modify('last day of this month');
        $b = min($hoy, $cierre);
        $pa = $a->modify('-1 month');
        $pb = $n ? $a->modify('-1 day') : min($a->modify('-1 day'), $pa->modify('+' . (dias_entre($a, $b) - 1) . ' days'));
        $antes = $n ? 'en ' . nombre_mes($pa) : 'del 1 al ' . $pb->format('j') . ' de ' . nombre_mes($pa);
    } elseif ($p === 'anio') {
        $a = $mes->modify('-' . (12 * $n + 11) . ' months');
        $b = min($hoy, $a->modify('+12 months -1 day'));
        $pa = $a->modify('-12 months');
        $pb = $a->modify('-1 day');
        $unidad = 'mes';
        $antes = 'en los 12 meses anteriores';
    } else {
        $n = 0;
        $b = min($hoy, fecha($q['hasta'] ?? null) ?? $hoy);
        $a = min($hoy, fecha($q['desde'] ?? null) ?? $b->modify('-6 days'));
        if ($a > $b) {
            [$a, $b] = [$b, $a];
        }
        $a = max($a, min($b, $primero ?? $b), $b->modify('-5 years'));  // antes de la primera visita no hay nada que recorrer
        $largo = dias_entre($a, $b);
        $pb = $a->modify('-1 day');
        $pa = $pb->modify('-' . ($largo - 1) . ' days');
        $unidad = $largo <= 31 ? 'dia' : 'mes';
        $antes = $largo === 1 ? 'el día anterior' : "en los $largo días anteriores";
    }
    return compact('p', 'n', 'a', 'b', 'pa', 'pb', 'unidad', 'antes') + ['cierre' => $cierre ?? $b];
}

/** Columnas del gráfico: [nombre completo, visitas, etiqueta del eje (o vacía)]. */
function columnas(array $per): array
{
    $col = [];
    if ($per['unidad'] === 'hora') {
        $det = detalle_del_dia($per['a']);
        for ($h = 0; $h < 24; $h++) {
            $col[] = ["$h a " . ($h + 1) . ' h', $det[sprintf('hora.%02d', $h)] ?? 0, $h % 3 ? '' : "$h h"];
        }
    } elseif ($per['unidad'] === 'dia') {
        $largo = dias_entre($per['a'], $per['cierre']);
        for ($d = $per['a']; $d <= $per['cierre']; $d = $d->modify('+1 day')) {
            $j = (int) $d->format('j');
            $nombre = nombre_dia($d);
            $col[] = $largo <= 7
                ? [mayuscula($nombre) . " $j", visitas_del_dia($d), mb_substr($nombre, 0, 3) . " $j"]
                : ["Día $j", visitas_del_dia($d), $largo <= 14 || $j === 1 || $j % 5 === 0 ? (string) $j : ''];
        }
    } else {
        for ($d = $per['a']; $d <= $per['b']; $d = $d->modify('first day of next month')) {
            $n = 0;
            $fin = min($per['b'], $d->modify('last day of this month'));
            for ($x = $d; $x <= $fin; $x = $x->modify('+1 day')) {
                $n += visitas_del_dia($x);
            }
            $col[] = [mayuscula(nombre_mes($d)) . ' ' . $d->format('Y'), $n, mb_substr(nombre_mes($d), 0, 3)];
        }
        if (count($col) > 14) {  // períodos largos: una etiqueta cada tantos meses
            $cada = (int) ceil(count($col) / 12);
            foreach ($col as $i => &$c) {
                $c[2] = $i % $cada ? '' : $c[2];
            }
            unset($c);
        }
    }
    return $col;
}

/** Comparación con el tramo anterior: ['+17 %', '313 del 1 al 29 de noviembre'], o null si no se medía desde entonces. */
function comparar(array $per, int $visitas, ?DateTimeImmutable $primero): ?array
{
    if ($primero === null || $per['pa'] < $primero) {
        return null;
    }
    $antes = 0;
    if ($per['p'] === 'hoy' && $per['n'] === 0) {
        // El día en curso se compara a la misma hora: las horas completas de hoy contra las mismas de ayer
        $ayer = detalle_del_dia($per['pa']);
        $hoy = detalle_del_dia($per['a']);
        $visitas = 0;
        for ($h = 0; $h < (int) date('G'); $h++) {
            $antes += $ayer[sprintf('hora.%02d', $h)] ?? 0;
            $visitas += $hoy[sprintf('hora.%02d', $h)] ?? 0;
        }
    } else {
        for ($d = $per['pa']; $d <= $per['pb']; $d = $d->modify('+1 day')) {
            $antes += visitas_del_dia($d);
        }
    }
    if ($antes === 0) {
        return null;
    }
    $dif = (int) round(($visitas - $antes) / $antes * 100);
    return [($dif > 0 ? '+' : ($dif < 0 ? '−' : '')) . abs($dif) . ' %', numero($antes) . ' ' . $per['antes']];
}

/** Tramos de duración. Cada visita suma una vez al pasar cada marca: el tramo es la resta entre marcas. */
function tramos(array $t): array
{
    $pasaron = [$t['conDetalle'] ?? $t['visitas'] ?? 0, $t['dur.10'] ?? 0, $t['dur.30'] ?? 0, $t['dur.60'] ?? 0, $t['dur.180'] ?? 0, 0];
    $filas = [];
    foreach (['Menos de 10 s', '10 a 30 s', '30 a 60 s', '1 a 3 min', 'Más de 3 min'] as $i => $nombre) {
        $filas[$nombre] = max(0, $pasaron[$i] - $pasaron[$i + 1]);
    }
    return $filas;
}

/** Datos con nombre, en el orden del CSV: [grupo, dato, valor, unidad]. */
function filas_csv(array $t): array
{
    $filas = [['Visitas', 'Visitas al sitio', $t['visitas'] ?? 0, 'visitas'], ['Visitas', 'Con WhatsApp o formulario', $t['contacto'] ?? 0, 'visitas']];
    foreach (BOTONES as $k => $nombre) $filas[] = ['Botones', $nombre, $t["boton.$k"] ?? 0, 'veces'];
    foreach (tramos($t) as $nombre => $n) $filas[] = ['Cuánto se quedan', $nombre, $n, 'visitas'];
    foreach (DISPOSITIVOS as $k => $nombre) $filas[] = ['Dispositivo', $nombre, $t["disp.$k"] ?? 0, 'visitas'];
    foreach (ORIGENES as $k => $nombre) $filas[] = ['Origen', $nombre, $t["origen.$k"] ?? 0, 'visitas'];
    foreach (SECCIONES as $k => $nombre) $filas[] = ['Tiempo por sección', $nombre, $t["seg.$k"] ?? 0, 'segundos'];
    foreach (SECCIONES as $k => $nombre) $filas[] = ['Clics por sección', $nombre, $t["clic.$k"] ?? 0, 'clics'];
    return $filas;
}

/** Descarga: 'resumen' (un dato por fila) o 'diario' (un día por fila). Punto y coma y BOM: así lo abre bien Excel en español. */
function descargar(string $tipo, array $per): never
{
    $tabla = [];
    if ($tipo === 'resumen') {
        $tabla[] = ['Desde', 'Hasta', 'Grupo', 'Dato', 'Valor', 'Unidad'];
        $t = juntar($per['a'], $per['b']);
        foreach (filas_csv($t) as $i => $fila) {
            if ($i && sin_detalle($t)) {
                $fila[2] = '';
            }
            $tabla[] = [$per['a']->format('Y-m-d'), $per['b']->format('Y-m-d'), ...$fila];
        }
    } else {
        $tabla[] = ['Fecha', ...array_map(fn ($f) => $f[0] === 'Visitas' ? $f[1] : "$f[0]: $f[1] ($f[3])", filas_csv([]))];
        for ($d = $per['a']; $d <= $per['b']; $d = $d->modify('+1 day')) {
            $det = detalle_del_dia($d);
            $visitas = visitas_del_dia($d);
            // Sin detalle guardado, las celdas van vacías: un 0 diría que no pasó nada
            $valores = $det || !$visitas ? array_column(filas_csv($det), 2) : array_fill(0, count($tabla[0]) - 1, '');
            $valores[0] = $visitas;
            $tabla[] = [$d->format('Y-m-d'), ...$valores];
        }
    }
    header('Content-Type: text/csv; charset=utf-8');
    header("Content-Disposition: attachment; filename=\"cgc-$tipo" . $per['a']->format('_Y-m-d') . $per['b']->format('_Y-m-d') . '.csv"');
    echo "\xEF\xBB\xBF";
    $salida = fopen('php://output', 'w');
    foreach ($tabla as $fila) {
        fputcsv($salida, $fila, ';', '"', '', "\r\n");
    }
    exit;
}

// ===== Piezas del edificio =====

/** Barras horizontales. $calidas: nombres que van en luz cálida (los que muestran interés en contratar). */
function barras(array $filas, array $ayudas, array $unidad, array $calidas = []): void
{
    $max = max(1, ...array_values($filas));
    $total = max(1, array_sum($filas));
    foreach ($filas as $nombre => $n) {
        $detalle = ($n === null ? 'Sin datos. ' : numero($n) . ' ' . $unidad[$n === 1 ? 0 : 1] . ', el ' . round($n / $total * 100) . ' % del total. ') . $ayudas[$nombre];
        printf(
            '<div class="barra%s" tabindex="0"><span>%s</span><svg aria-hidden="true"><rect width="%.1F%%" height="12"/></svg><b>%s</b>%s</div>',
            in_array($nombre, $calidas, true) ? ' barra--calida' : '', e($nombre), $n / $max * 100, numero($n), ayuda($detalle)
        );
    }
}

/** Gráfico de visitas. Se ve el dato del pico; al apuntar otra columna, el de ella. */
function grafico(array $col): void
{
    $max = max(1, ...array_column($col, 1));
    $pico = array_search($max, array_reverse(array_column($col, 1), true), true);
    $paso = 100 / count($col);
    $ancho = $paso * min(.76, .48 + count($col) / 100);
    $lista = implode(', ', array_map(fn ($c) => "$c[0]: $c[1]", $col));
    echo '<svg class="grafico" role="img" aria-label="' . e($lista) . '">';
    foreach ($col as $i => [$nombre, $n]) {
        $x = $i * $paso;
        $alto = $n / $max * 87;
        [$tx, $ancla] = $x < 8 ? [$x, 'start'] : ($x > 86 ? [$x + $ancho, 'end'] : [$x + $ancho / 2, 'middle']);
        printf('<g%s><rect class="zona" x="%.3F%%" width="%.3F%%" height="100%%"/><rect x="%.3F%%" y="%.2F%%" width="%.3F%%" height="%.2F%%"/><text x="%.3F%%" y="%.2F%%" dy="-5" text-anchor="%s">%s: %s</text></g>',
            $i === $pico ? ' class="pico"' : '', $x, $paso, $x, 100 - $alto, $ancho, $alto, $tx, 100 - $alto, $ancla, e($nombre), numero($n) . ($n === 1 ? ' visita' : ' visitas'));
    }
    echo '</svg><svg class="eje" aria-hidden="true">';
    foreach ($col as $i => $c) {
        if ($c[2] !== '') {
            printf('<text x="%.3F%%" y="17" text-anchor="middle">%s</text>', $i * $paso + $ancho / 2, e($c[2]));
        }
    }
    echo '</svg>';
}

const NIVELES = ['Sin actividad', 'Muy baja', 'Baja', 'Media baja', 'Media', 'Media alta', 'Alta', 'Muy alta'];

/** Nivel de calor: de 1 (verde) a 7 (rojo) según el máximo de su columna en el período; 0 = sin actividad. */
function nivel(int $n, int $max): int
{
    return $n > 0 ? min(7, 1 + intdiv($n * 7, $max)) : 0;
}

function celda(?int $n, int $max, int $total, string $texto, string $que): string
{
    $nivel = nivel((int) $n, $max);
    $detalle = $n === null ? 'Sin datos de este período.' : ($n ? 'Actividad ' . mb_strtolower(NIVELES[$nivel]) . ': ' . round($n / $total * 100) . " % $que." : 'Sin actividad en este período.');
    return "<td tabindex=\"0\"><b class=\"calor-$nivel\">" . e($texto) . '</b>' . ayuda($detalle) . '</td>';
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

function duracion(?int $seg): string
{
    return $seg === null ? '–' : ($seg < 60 ? "$seg s" : number_format((int) round($seg / 60), 0, ',', '.') . ' min');
}

/** Cimiento de punta a punta, con sus bases. */
function cimiento(): void
{
    echo '<div class="losa" aria-hidden="true"></div><div class="bases" aria-hidden="true">'
        . str_repeat('<svg viewBox="0 0 48 26"><path d="M16 -2H32V13H47V25H1V13H16z"/></svg>', 6) . '</div>';
}

const LAMPARA = '<svg class="lampara" viewBox="0 0 60 60" aria-hidden="true"><defs><radialGradient id="halo"><stop offset="0" stop-color="#FFF6DC"/><stop offset=".4" stop-color="#FFDFA0" stop-opacity=".6"/><stop offset="1" stop-color="#FFB765" stop-opacity="0"/></radialGradient></defs><ellipse cx="30" cy="44" rx="58" ry="46" fill="url(#halo)"/><path fill="#0B2E3A" d="M29 0h2v26h-2zM14 42a16 16 0 0132 0z"/><path fill="#FFF3D2" d="M17 41.500h26v2.500H17z"/></svg>';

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
  <div class="entrada">
    <div class="casilla" aria-hidden="true"></div>
    <div class="techo" aria-hidden="true"></div>
    <div class="cuerpo">
      <form class="lit ingreso" method="post" action="panel.php">
        <img src="assets/marca/logo-cgc-construcciones.svg" width="158" height="72" alt="CGC Construcciones">
        <?php if ($error) echo '<p class="ingreso__error" role="alert">' . e($error) . '</p>'; ?>
        <label for="usuario">Usuario</label>
        <input id="usuario" name="usuario" autocomplete="username" autocapitalize="none" required>
        <label for="clave">Contraseña</label>
        <input id="clave" name="clave" type="password" autocomplete="current-password" required>
        <button type="submit">Ingresar</button>
      </form>
    </div>
    <?php cimiento(); ?>
  </div>
    <?php
    pie();
}

// ===== Datos del período =====
$t = $per = $primero = $col = $comparacion = null;
try {
    $primero = primer_dia();
    $per = periodo($_GET, $primero);
    if (in_array($_GET['csv'] ?? null, ['resumen', 'diario'], true)) {
        ob_start();  // si un archivo está dañado, todavía se puede mostrar el aviso
        descargar($_GET['csv'], $per);
    }
    $t = juntar($per['a'], $per['b']);
    $col = columnas($per);
    $comparacion = comparar($per, $t['visitas'], $primero);
} catch (Throwable $ex) {
    if (ob_get_level()) {
        ob_end_clean();
    }
    header_remove('Content-Disposition');
    header('Content-Type: text/html; charset=utf-8');
    error_log('Panel CGC: ' . $ex->getMessage());
    $t = null;
}

/** Dirección del panel con el período actual y los cambios pedidos. */
$ir = function (array $cambios = []) use ($per): string {
    $q = ['p' => $per['p'] ?? 'mes'];
    if (($per['p'] ?? '') === 'rango') {
        $q += ['desde' => $per['a']->format('Y-m-d'), 'hasta' => $per['b']->format('Y-m-d')];
    } elseif ($per['n'] ?? 0) {
        $q['n'] = $per['n'];
    }
    return e('panel.php?' . http_build_query(array_merge($q, $cambios)));
};

cabeza('Visitas');
?>
  <header class="barra-sitio">
    <div class="ancho">
      <img src="assets/marca/logo-cgc-construcciones.svg" width="158" height="72" alt="CGC Construcciones">
      <nav aria-label="Período">
<?php foreach (PERIODOS as $k => $nombre) {
    printf('<a href="panel.php?p=%s"%s>%s</a>', $k, $k === ($per['p'] ?? 'mes') ? ' aria-current="page"' : '', $nombre);
} ?>
      </nav>
      <form method="post" action="panel.php"><button name="salir" value="1">Salir</button></form>
    </div>
  </header>
<?php
if ($t === null) {
    echo '<p class="ancho aviso">No pudimos leer los datos. Probá de nuevo.</p>';
    pie();
}
$sinDetalle = sin_detalle($t);
$v = fn (string $k): ?int => $sinDetalle ? null : (int) ($t[$k] ?? 0);
$grupo = function (array $nombres, string $prefijo) use ($v): array {
    $filas = [];
    foreach ($nombres as $k => $nombre) {
        $filas[$nombre] = $v("$prefijo.$k");
    }
    return $filas;
};
$flecha = fn (string $d): string => '<svg viewBox="0 0 12 18" aria-hidden="true"><path d="' . $d . '"/></svg>';
$atras = $flecha('M10 2L3 9l7 7');
$adelante = $flecha('M2 2l7 7-7 7');
?>
  <div class="ancho controles">
<?php if ($per['p'] === 'rango') { ?>
    <form class="fechas" method="get" action="panel.php">
      <input type="hidden" name="p" value="rango">
      <label>Desde <input type="date" name="desde" required max="<?= date('Y-m-d') ?>" value="<?= $per['a']->format('Y-m-d') ?>"></label>
      <label>Hasta <input type="date" name="hasta" required max="<?= date('Y-m-d') ?>" value="<?= $per['b']->format('Y-m-d') ?>"></label>
      <button>Ver</button>
    </form>
<?php } else { ?>
    <div class="flechas">
      <?= $primero && $per['a'] > $primero ? '<a href="' . $ir(['n' => $per['n'] + 1]) . "\" aria-label=\"Período anterior\">$atras</a>" : "<span>$atras</span>" ?>
      <?= $per['n'] ? '<a href="' . $ir(['n' => $per['n'] - 1]) . "\" aria-label=\"Período siguiente\">$adelante</a>" : "<span>$adelante</span>" ?>
    </div>
<?php } ?>
    <h1><?= e(titulo($per['a'], $per['b'])) ?></h1>
    <p class="sello">Datos al <?= date('d/m/Y, H:i:s') ?></p>
    <a class="actualizar" href="<?= $ir() ?>"><svg viewBox="0 0 18 18" aria-hidden="true"><path d="M15.500 9a6.500 6.500 0 11-2-4.700M15.500 1.800v3.700h-3.700"/></svg>Actualizar</a>
  </div>
<?php
if (!$t['visitas']) {
    echo '<p class="ancho aviso">Todavía no hay visitas en este período.</p>';
    pie();
}
$visitas = $t['visitas'];
$contactos = $v('contacto');
$unidad = ['hora' => 'hora', 'dia' => 'día', 'mes' => 'mes'][$per['unidad']];
if ($t['conDetalle'] < $visitas) {
    echo '<p class="ancho nota-detalle">De ' . numero($visitas - $t['conDetalle']) . ' visitas de este período solo sabemos la cantidad: son anteriores a que se guardara el detalle de cada día.</p>';
} elseif ($per['unidad'] === 'hora' && ($sinHora = $visitas - array_sum(array_column($col, 1))) > 0) {
    echo '<p class="ancho nota-detalle">' . ($sinHora === 1 ? 'De 1 visita no sabemos la hora: es anterior' : 'De ' . numero($sinHora) . ' visitas no sabemos la hora: son anteriores') . ' a que se guardara.</p>';
}
?>
  <svg class="defs" width="0" height="0" aria-hidden="true"><defs><linearGradient id="columna" x2="0" y2="1"><stop offset="0" stop-color="#6CC1EA"/><stop offset="1" stop-color="#2787BD"/></linearGradient></defs></svg>
  <div class="ancho obra-panel">
    <div class="casilla" aria-hidden="true"></div>
    <div class="techo" aria-hidden="true"></div>
    <div class="cuerpo">
      <section class="lit visitas">
        <?= LAMPARA ?>
        <div>
          <h2>Visitas al sitio</h2>
          <p class="visitas__numero"><?= numero($visitas) ?></p>
          <?php if ($comparacion) echo '<p class="visitas__antes"><b>' . e($comparacion[0]) . '</b> · ' . e($comparacion[1]) . '</p>'; ?>
          <p class="visitas__contactos"><b><?= numero($contactos) ?></b><span><?= $contactos === 1 ? 'visita tocó WhatsApp<br>o envió el formulario' : 'visitas tocaron WhatsApp<br>o enviaron el formulario' ?></span></p>
        </div>
        <div class="visitas__grafico">
          <h2>Visitas por <?= $unidad ?></h2>
          <?php $per['unidad'] === 'hora' && !array_sum(array_column($col, 1)) ? print '<p class="sin-datos">Sin datos por hora</p>' : grafico($col); ?>
        </div>
      </section>

      <div class="ala">
        <section class="pen botones">
          <h2>Qué botones tocan</h2>
<?php
$botones = $grupo(BOTONES, 'boton');
arsort($botones);
barras($botones, [
    'WhatsApp' => 'Abrieron el chat. No sabemos si llegaron a escribir.',
    'Formulario enviado' => 'Consultas que se enviaron bien.',
    'Correo' => 'Tocaron la dirección de correo.',
    'Cómo llegar' => 'Abrieron el mapa para ir a la oficina.',
    'Dirección' => 'Tocaron la dirección, que también abre el mapa.',
    'Fichas de obra' => 'Obras que se abrieron para ver el detalle.',
], ['vez', 'veces'], ['WhatsApp', 'Formulario enviado']);
?>
        </section>
        <section class="pen quedan">
          <h2>Cuánto se quedan</h2>
          <div class="quedan__columnas">
<?php
$tramos = $sinDetalle ? array_fill_keys(array_keys(tramos($t)), null) : tramos($t);
$ayudas = ['Miraron la portada y se fueron.', 'Dieron un vistazo rápido.', 'Recorrieron parte del sitio.', 'Leyeron con atención.', 'Recorrieron el sitio a fondo.'];
$enDos = ['Menos<br>de 10 s', '10 a<br>30 s', '30 a<br>60 s', '1 a<br>3 min', 'Más de<br>3 min'];
$maxTramo = max(1, ...array_values($tramos));
foreach (array_values($tramos) as $i => $n) {
    $alto = max(2, (int) round($n / $maxTramo * 78));
    printf('<div tabindex="0"><b>%s</b><span>%s</span><svg height="%d" aria-hidden="true"><rect width="100%%" height="100%%" fill="url(#columna)"/></svg>%s</div>',
        numero($n), $enDos[$i], $alto, ayuda(($n === null ? 'Sin datos. ' : round($n / max(1, array_sum($tramos)) * 100) . ' % de las visitas. ') . $ayudas[$i]));
}
?>
          </div>
        </section>
        <section class="pen dispositivos">
          <h2>Desde qué dispositivo</h2>
          <div class="dispositivos__lista">
<?php
$disp = $grupo(DISPOSITIVOS, 'disp');
$dibujos = [
    'Teléfono' => '<svg viewBox="0 0 44 76" aria-hidden="true"><path fill="#07212B" d="M6 0h32a6 6 0 016 6v64a6 6 0 01-6 6H6a6 6 0 01-6-6V6a6 6 0 016-6z"/><path fill="#5DB9E8" d="M4 8h36v56H4z"/><path fill="#D8EEF9" d="M4 8h36v12H4z"/><path fill="#0B4560" d="M9 40l8-9 6 6 6-9 7 12v8H9z"/><path fill="#FFC46E" d="M9 53h26v6H9z"/><path fill="#5F8391" d="M17 69h10v2H17z"/></svg>',
    'Computadora' => '<svg viewBox="0 0 100 82" aria-hidden="true"><path fill="#07212B" d="M0 0h100v66H0zM42 66h16v12H42zM28 78h44v4H28z"/><path fill="#5DB9E8" d="M4 4h92v58H4z"/><path fill="#D8EEF9" d="M4 4h92v11H4z"/><path fill="#0B4560" d="M11 48l13-16 9 9 11-17 13 20v9H11z"/><path fill="#FFC46E" d="M64 25h25v7H64z"/><path fill="#2C86B8" d="M64 37h25v4H64zM64 45h18v4H64z"/></svg>',
    'Tablet' => '<svg viewBox="0 0 58 76" aria-hidden="true"><path fill="#07212B" d="M5 0h48a5 5 0 015 5v66a5 5 0 01-5 5H5a5 5 0 01-5-5V5a5 5 0 015-5z"/><path fill="#5DB9E8" d="M5 7h48v60H5z"/><path fill="#D8EEF9" d="M5 7h48v10H5z"/><path fill="#0B4560" d="M10 44l10-12 8 8 8-12 12 15v8H10z"/><path fill="#FFC46E" d="M10 56h22v6H10z"/><path fill="#5F8391" d="M25 70h8v2h-8z"/></svg>',
];
$que = ['Teléfono' => 'Entraron desde un celular.', 'Computadora' => 'Entraron desde una computadora de escritorio o portátil.', 'Tablet' => 'Entraron desde una tablet o un iPad.'];
foreach ($disp as $nombre => $n) {
    printf('<div tabindex="0"><b>%s</b><span>%s</span><i>%s</i>%s%s</div>', numero($n), e($nombre), $n === null ? 'Sin datos' : round($n / max(1, array_sum($disp)) * 100) . ' %', $dibujos[$nombre], ayuda($que[$nombre]));
}
?>
          </div>
        </section>
        <section class="pen origenes">
          <h2>De dónde llegan</h2>
          <svg viewBox="0 0 80 132" aria-hidden="true"><path fill="#FFB765" opacity=".22" d="M6 132L-14 143H98L74 132z"/><path fill="#17303A" d="M0 0h80v132H0z"/><path fill="#FFE3AE" d="M6 6h68v126H6z"/><path fill="#F6C078" d="M6 104h68v28H6z"/><path fill="#0B4560" d="M6 6l26 10v108L6 132z"/><path fill="#12607F" d="M11 18l16 5v36l-16 2zM11 72l16-2v38l-16 6z"/><path fill="#FFD79A" d="M26 66h3v11h-3z"/></svg>
<?php
barras($grupo(ORIGENES, 'origen'), [
    'Directo' => 'Escribieron la dirección o abrieron un enlace que no informa de dónde viene.',
    'Buscador' => 'Llegaron desde Google, Bing u otro buscador.',
    'Redes' => 'Llegaron desde Instagram, Facebook, LinkedIn u otra red.',
    'Otro' => 'Llegaron desde un enlace en otro sitio.',
], ['visita', 'visitas']);
$icono = '<svg viewBox="0 0 18 18" aria-hidden="true"><path d="M9 2v9M5 7.500L9 11.500 13 7.500M2.500 15.500h13"/></svg>';
?>
        </section>
        <section class="pen descargas">
          <h2>Descargar datos (.csv)</h2>
          <p>Con el período elegido:</p>
          <a href="<?= $ir(['csv' => 'resumen']) ?>" download>Resumen del período<?= $icono ?></a>
          <a href="<?= $ir(['csv' => 'diario']) ?>" download>Día por día<?= $icono ?></a>
        </section>
      </div>

      <svg class="escalera" viewBox="0 0 196 674" aria-hidden="true">
<defs><radialGradient id="puerta"><stop offset="0" stop-color="#FFB56B" stop-opacity=".5"/><stop offset="1" stop-color="#FF9A4A" stop-opacity="0"/></radialGradient><linearGradient id="tramo" x2="0" y2="1"><stop offset="0" stop-color="#5796B2"/><stop offset="1" stop-color="#2F6F8C"/></linearGradient></defs>
<ellipse cx="162" cy="44" rx="96" ry="104" fill="url(#puerta)"/><ellipse cx="0" cy="626" rx="92" ry="72" fill="url(#puerta)"/><path fill="#FFD79A" d="M0 588h5v86H0z"/><ellipse cx="0" cy="414" rx="92" ry="72" fill="url(#puerta)"/><path fill="#FFD79A" d="M0 376h5v86H0z"/><ellipse cx="0" cy="188" rx="92" ry="72" fill="url(#puerta)"/><path fill="#FFD79A" d="M0 150h5v86H0z"/>
<path fill="#1F556C" d="M158 568V554.8H143V541.5H128V528.2H113V515H98V501.8H83V488.5H68V475.2H53V462H38H0V472H32.3L141 568zM158 349V334.9H143V320.8H128V306.6H113V292.5H98V278.4H83V264.2H68V250.1H53V236H38H0V246H32.7L142.1 349zM158 113V97.6H143V82.2H128V66.9H113V51.5H98V36.1H83V20.8H68V5.4H53V-10H38H0V0H33.1L143.4 113z"/><path fill="none" stroke="#5B8FA6" stroke-width="1.600" d="M158 554.8h-15M143 541.5h-15M128 528.2h-15M113 515h-15M98 501.8h-15M83 488.5h-15M68 475.2h-15M53 462h-15M158 334.9h-15M143 320.8h-15M128 306.6h-15M113 292.5h-15M98 278.4h-15M83 264.2h-15M68 250.1h-15M53 236h-15M158 97.6h-15M143 82.2h-15M128 66.9h-15M113 51.5h-15M98 36.1h-15M83 20.8h-15M68 5.4h-15M53 -10h-15"/>
<path fill="none" stroke="#3E7B95" stroke-width="1.400" d="M135.5 541.5v-30M105.5 515v-30M75.5 488.5v-30M45.5 462v-30M135.5 320.8v-30M105.5 292.5v-30M75.5 264.2v-30M45.5 236v-30M135.5 82.2v-30M105.5 51.5v-30M75.5 20.8v-30M45.5 -10v-30"/><path fill="none" stroke="#5794AF" stroke-width="2.600" stroke-linecap="round" stroke-linejoin="round" d="M158 538L38 425.4M158 319L38 198.9M158 83L38 -47.7"/>
<path fill="url(#tramo)" d="M38 674V660.8H53V647.5H68V634.2H83V621H98V607.8H113V594.5H128V581.2H143V568H158H196V577H164.8L55 674zM38 462V447.9H53V433.8H68V419.6H83V405.5H98V391.4H113V377.2H128V363.1H143V349H158H196V358H164.4L53.9 462zM38 236V220.6H53V205.2H68V189.9H83V174.5H98V159.1H113V143.8H128V128.4H143V113H158H196V122H163.9L52.6 236z"/><path fill="none" stroke="#FFDDA8" stroke-width="2" d="M38 660.8h15M53 647.5h15M68 634.2h15M83 621h15M98 607.8h15M113 594.5h15M128 581.2h15M143 568h15M158 568H196M38 447.9h15M53 433.8h15M68 419.6h15M83 405.5h15M98 391.4h15M113 377.2h15M128 363.1h15M143 349h15M158 349H196M38 220.6h15M53 205.2h15M68 189.9h15M83 174.5h15M98 159.1h15M113 143.8h15M128 128.4h15M143 113h15M158 113H196"/>
<path fill="none" stroke="#7DB9D3" stroke-width="1.400" d="M45.5 660.8v-30M75.5 634.2v-30M105.5 607.8v-30M135.5 581.2v-30M184 568v-30M45.5 447.9v-30M75.5 419.6v-30M105.5 391.4v-30M135.5 363.1v-30M184 349v-30M45.5 220.6v-30M75.5 189.9v-30M105.5 159.1v-30M135.5 128.4v-30M184 113v-30"/><path fill="none" stroke="#C9A47C" stroke-width="3.400" stroke-linecap="round" stroke-linejoin="round" d="M38 637.4L158 538H190M38 424.9L158 319H190M38 198.3L158 83H190"/>
<path fill="#C9A47C" d="M161 0h2v24h-2z"/><path fill="#FFD79A" d="M148 38a14 14 0 0128 0z"/><path fill="#FFF6DC" d="M150 37h24v2.500h-24z"/>
</svg>

      <section class="ala calor">
        <div class="pen">
          <h2>Mapa de calor: qué partes miran más</h2>
          <p>Las secciones, en el orden del sitio. <?= $sinDetalle ? 'Sin datos de este período.' : 'El rojo marca el máximo del período, en ' . numero($t['conDetalle']) . ' visitas.' ?></p>
        </div>
        <table>
          <thead><tr><th scope="col">Sección</th><th scope="col">Tiempo</th><th scope="col">Clics</th></tr></thead>
          <tbody>
<?php
$segundos = $grupo(SECCIONES, 'seg');
$clics = $grupo(SECCIONES, 'clic');
$maxSeg = (int) max($segundos);
$maxClic = (int) max($clics);
foreach (SECCIONES as $nombre) {
    echo '<tr><th scope="row">' . e($nombre) . '</th>'
        . celda($segundos[$nombre], $maxSeg, max(1, array_sum($segundos)), duracion($segundos[$nombre]), 'de todo el tiempo en el sitio')
        . celda($clics[$nombre], $maxClic, max(1, array_sum($clics)), numero($clics[$nombre]), 'de todos los clics en secciones') . "</tr>\n";
}
?>
          </tbody>
        </table>
      </section>
    </div>
    <?php cimiento(); ?>
  </div>

  <div class="subsuelo">
    <div class="ancho">
      <h2>Cómo se compone la escala</h2>
      <p>Tomamos la sección con más actividad y dividimos ese valor en siete partes iguales. Tiempo y clics tienen cada uno su máximo.</p>
      <table class="escala" role="table">
        <thead role="rowgroup"><tr role="row"><th role="columnheader" scope="col">Actividad</th><th role="columnheader" scope="col">Tiempo</th><th role="columnheader" scope="col">Clics</th></tr></thead>
        <tbody role="rowgroup">
<?php
for ($n = 7; $n >= 0; $n--) {
    printf('<tr role="row"><th role="rowheader" scope="row"><i class="calor-%d"></i>%s</th><td role="cell">%s</td><td role="cell">%s</td></tr>', $n, NIVELES[$n],
        $n ? e(rango($n, $maxSeg, 'duracion')) : '0', $n ? e(rango($n, $maxClic, 'numero')) : '0');
}
?>
        </tbody>
      </table>
      <div class="notas">
        <p><b>Visitas al sitio</b>Una visita se cuenta cuando alguien se queda 3 segundos o toca algo. Si entra dos veces, suma dos.</p>
        <p><b>Visitas por <?= $unidad ?></b>Cada columna es <?= $unidad === 'hora' ? 'una hora' : "un $unidad" ?>: cuanto más alta, más visitas. Un pico suele coincidir con una publicación o una recomendación.</p>
        <p><b>Datos al momento</b>El sitio envía lo que va sumando cada 30 segundos de uso y al salir. Actualizar trae todo lo que llegó hasta ese segundo.</p>
        <p><b>Qué botones tocan</b>Cuenta todas las veces: una misma visita puede sumar varias. WhatsApp y Formulario enviado son los que muestran interés en contratar.</p>
        <p><b>Cuánto se quedan</b>Cada visita está en un solo tramo. El tiempo se frena si cambian de pestaña o pasan un minuto sin hacer nada.</p>
        <p><b>Desde qué dispositivo</b>Indica en qué pantalla conviene revisar primero cada cambio del sitio.</p>
        <p><b>De dónde llegan</b>Muchos enlaces abiertos desde WhatsApp o Instagram no avisan su origen y aparecen como Directo.</p>
        <p><b>Mapa de calor</b>Tiempo: lo que sumaron todas las visitas con esa sección en pantalla. Las secciones largas acumulan más. Clics: toques en cualquier parte de la sección, no solo en botones.</p>
        <p><b>Colores</b>Los valores se recalculan solos con cada visita. Rojo no es malo: es lo que más se mira. El color compara secciones entre sí; para comparar un mes con otro, mirá los números.<?= $visitas < 30 ? ' Con pocas visitas, los colores pueden cambiar mucho.' : '' ?></p>
      </div>
      <p class="final">Contamos visitas, no personas. Los números son orientativos: algunas visitas no llegan a registrarse. Apuntá o tocá cualquier dato para ver qué significa.</p>
    </div>
  </div>
<?php
pie();
