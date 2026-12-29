<?php
/** Recibe de assets/js/medicion.js los contadores de una visita y los suma a los totales. */
declare(strict_types=1);

require __DIR__ . '/medicion.php';

function terminar(int $codigo): never
{
    http_response_code($codigo);
    exit;
}

header('Cache-Control: no-store');

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    terminar(405);
}
// Solo desde el sitio real. Frena lo casual: Origin se puede falsificar, por eso además hay lista blanca y topes.
$origen = (string) parse_url($_SERVER['HTTP_ORIGIN'] ?? '', PHP_URL_HOST);
if (!preg_match('/^(www\.)?cgcconstrucciones\.com\.ar$/', $origen)) {
    terminar(403);
}
$cuerpo = (string) file_get_contents('php://input', false, null, 0, 2049);
$datos = strlen($cuerpo) <= 2048 ? json_decode($cuerpo, true) : null;
if (!is_array($datos)) {
    terminar(400);
}

$cuenta = [];
foreach (claves_permitidas() as $k => $max) {
    $n = $datos[$k] ?? 0;
    if (is_int($n) && $n > 0) {
        $cuenta[$k] = min($n, $max);
    }
}
if (!$cuenta) {
    terminar(400);
}
if (isset($cuenta['visitas'])) {
    $cuenta['dia.' . date('d')] = 1;
}

try {
    sumar($cuenta);
} catch (Throwable $e) {
    error_log('Medición CGC: ' . $e->getMessage());
    terminar(500);
}
terminar(204);
