<?php
/**
 * Medición del sitio: lo que comparten medir.php (suma) y panel.php (muestra).
 * Solo totales: por mes, por día y las visitas de cada hora, en private/medicion/AAAA-MM.json.
 * Nunca se guarda IP, navegador, identificador ni el detalle de una visita (docs/DECISIONES.md).
 */
declare(strict_types=1);

date_default_timezone_set('America/Argentina/San_Juan');

const CARPETA_PRIVADA = __DIR__ . '/../private';
const CARPETA_MEDICION = CARPETA_PRIVADA . '/medicion';

// clave => nombre en el panel. Las claves son las que envía assets/js/medicion.js.
const SECCIONES = [
    'inicio' => 'Portada',
    'cifras' => 'En números',
    'obras' => 'Obras',
    'empresa' => 'La empresa',
    'por-que-elegirnos' => 'Por qué elegirnos',
    'servicios' => 'Servicios',
    'trabajamos-para' => 'Trabajamos para',
    'proceso' => 'Cómo trabajamos',
    'equipo' => 'Equipo',
    'flota' => 'Flota',
    'contacto' => 'Contacto',
];
const BOTONES = [
    'click_whatsapp' => 'WhatsApp',
    'envio_formulario' => 'Formulario enviado',
    'click_correo' => 'Correo',
    'click_como_llegar' => 'Cómo llegar',
    'click_direccion' => 'Dirección',
    'ver_ficha_obra' => 'Fichas de obra',
];
const DISPOSITIVOS = ['telefono' => 'Teléfono', 'computadora' => 'Computadora', 'tablet' => 'Tablet'];
const ORIGENES = ['directo' => 'Directo', 'buscador' => 'Buscador', 'redes' => 'Redes', 'otro' => 'Otro'];

/** Lista blanca: clave => máximo que puede sumar un solo envío. */
function claves_permitidas(): array
{
    $max = ['visitas' => 1, 'contacto' => 1, 'dur.10' => 1, 'dur.30' => 1, 'dur.60' => 1, 'dur.180' => 1];
    foreach (DISPOSITIVOS as $k => $_) $max["disp.$k"] = 1;
    foreach (ORIGENES as $k => $_) $max["origen.$k"] = 1;
    foreach (BOTONES as $k => $_) $max["boton.$k"] = 20;
    foreach (SECCIONES as $k => $_) {
        $max["seg.$k"] = 3600;
        $max["clic.$k"] = 200;
    }
    return $max;
}

/**
 * Suma los contadores a los totales del mes, a los del día y, si es una visita nueva, a su hora.
 * El archivo del mes queda así: {"visitas": 40, "seg.obras": 900, …, "dia.29": 12, "dias": {"29": {"visitas": 12, "hora.10": 3, …}}}
 */
function sumar(array $cuenta): void
{
    if (!is_dir(CARPETA_MEDICION) && !@mkdir(CARPETA_MEDICION, 0700, true) && !is_dir(CARPETA_MEDICION)) {
        throw new RuntimeException('no se pudo crear private/medicion');
    }
    [$mes, $dia, $hora] = explode(' ', date('Y-m d H'));  // un solo reloj para las tres sumas
    $f = fopen(CARPETA_MEDICION . "/$mes.json", 'c+');
    if (!$f || !flock($f, LOCK_EX)) {
        throw new RuntimeException('no se pudo abrir el archivo del mes');
    }
    $texto = stream_get_contents($f);
    $total = $texto === '' ? [] : json_decode((string) $texto, true);
    if (!is_array($total)) {
        throw new RuntimeException('archivo del mes dañado: no se sobrescribe');
    }
    $delDia = $total['dias'][$dia] ?? [];
    foreach ($cuenta as $k => $n) {
        $total[$k] = ($total[$k] ?? 0) + $n;
        $delDia[$k] = ($delDia[$k] ?? 0) + $n;
    }
    if (isset($cuenta['visitas'])) {
        $total["dia.$dia"] = ($total["dia.$dia"] ?? 0) + $cuenta['visitas'];
        $delDia["hora.$hora"] = ($delDia["hora.$hora"] ?? 0) + $cuenta['visitas'];
    }
    $total['dias'][$dia] = $delDia;
    $nuevo = json_encode($total);
    rewind($f);
    fwrite($f, $nuevo);
    ftruncate($f, strlen($nuevo));
    fclose($f);
}

/** Totales de un mes ('AAAA-MM'); vacío si no hubo visitas. */
function leer_mes(string $mes): array
{
    $ruta = CARPETA_MEDICION . "/$mes.json";
    if (!is_file($ruta)) {
        return [];
    }
    $f = fopen($ruta, 'r');
    if (!$f || !flock($f, LOCK_SH)) {
        throw new RuntimeException('no se pudo leer ' . $mes);
    }
    $total = json_decode((string) stream_get_contents($f), true);
    fclose($f);
    if (!is_array($total)) {
        throw new RuntimeException('archivo dañado: ' . $mes);
    }
    return $total;
}
