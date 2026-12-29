<?php
/**
 * Formulario de consulta · CGC Construcciones
 *
 * Solo para hosting con PHP (requiere PHP 8.1+ y mbstring).
 * En local no se usa: assets/js/main.js pone FORM_ENDPOINT = null (modo demo)
 * en localhost y 127.0.0.1; en cualquier otro dominio envía a contacto.php.
 *
 * Envía por SMTP con PHPMailer. Los archivos y la configuración viven en la
 * carpeta private/, al lado de public_html y fuera del repositorio
 * (ver docs/HOSTING.md).
 */
declare(strict_types=1);

const DESTINO = 'info@cgcconstrucciones.com.ar';
const REMITENTE = 'info@cgcconstrucciones.com.ar';  // misma casilla que autentica en SMTP
const INTERVALO_MIN_SEG = 60;                       // límite simple: una consulta por IP cada 60 s

const TIPOS_OBRA = [
    'Viviendas',
    'Obras llave en mano',
    'Proyecto y dirección de obra',
    'Locales comerciales y galerías',
    'Edificios y desarrollos inmobiliarios',
    'Obra pública y licitaciones',
    'Saneamiento e hidráulica',
    'Obra industrial',
    'Ampliaciones y remodelaciones',
    'Otra',
];

header('Content-Type: application/json; charset=utf-8');
header('X-Content-Type-Options: nosniff');
header('Cache-Control: no-store');

function responder(int $codigo, array $cuerpo): never
{
    http_response_code($codigo);
    echo json_encode($cuerpo, JSON_UNESCAPED_UNICODE);
    exit;
}

/** Saneo: quita etiquetas y caracteres de control. Colapsa espacios salvo que sea multilínea. */
function texto(mixed $valor, int $max, bool $multilinea = false): string
{
    $s = is_string($valor) ? $valor : '';
    $s = trim(strip_tags($s));
    $s = preg_replace('/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/', '', $s) ?? '';
    if (!$multilinea) {
        $s = preg_replace('/\s+/u', ' ', $s) ?? '';
    }
    return mb_substr($s, 0, $max);
}

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    responder(405, ['ok' => false, 'error' => 'Método no permitido.']);
}

// Honeypot: los bots suelen completar todos los campos. Se finge éxito y no se envía nada.
if (trim((string) ($_POST['website'] ?? '')) !== '') {
    responder(200, ['ok' => true]);
}

// Límite simple por IP. Se guardan 4 caracteres del hash: los comparten miles de direcciones y no permiten
// recuperar la IP (el hash entero sí, probando todas).
$ip = $_SERVER['REMOTE_ADDR'] ?? 'desconocida';
$carpeta = sys_get_temp_dir() . '/cgc-consultas';
if (!is_dir($carpeta)) {
    @mkdir($carpeta, 0700, true);
}
foreach (glob($carpeta . '/*.lock') ?: [] as $vieja) {
    if (time() - (int) @filemtime($vieja) >= INTERVALO_MIN_SEG) {
        @unlink($vieja);
    }
}
$marca = $carpeta . '/' . substr(hash('sha256', $ip), 0, 4) . '.lock';
if (is_file($marca) && (time() - (int) filemtime($marca)) < INTERVALO_MIN_SEG) {
    responder(429, [
        'ok' => false,
        'error' => 'Recibimos una consulta hace muy poco. Esperá un minuto y probá de nuevo.',
    ]);
}

// Validación en servidor
$nombre    = texto($_POST['nombre'] ?? '', 100);
$telefono  = texto($_POST['telefono'] ?? '', 30);
$correo    = texto($_POST['correo'] ?? '', 120);
$tipo      = texto($_POST['tipo'] ?? '', 80);
$ubicacion = texto($_POST['ubicacion'] ?? '', 150);
$mensaje   = texto($_POST['mensaje'] ?? '', 2000, true);

$errores = [];
if (mb_strlen($nombre) < 3) {
    $errores[] = 'Ingresá tu nombre y apellido.';
}
if (!preg_match('/^[0-9+()\- ]{6,30}$/', $telefono)) {
    $errores[] = 'Revisá el teléfono.';
}
if ($correo !== '' && !filter_var($correo, FILTER_VALIDATE_EMAIL)) {
    $errores[] = 'El correo no es válido.';
}
if (!in_array($tipo, TIPOS_OBRA, true)) {
    $errores[] = 'Elegí un tipo de obra válido.';
}
if ($errores) {
    responder(422, ['ok' => false, 'error' => implode(' ', $errores)]);
}

@touch($marca);  // en IIS compartido la carpeta temporal puede no ser escribible: un warning rompería el JSON

// Envío
$asunto = 'Nueva consulta web · ' . $tipo;
$lineas = [
    "Nombre: $nombre",
    "Teléfono o WhatsApp: $telefono",
    'Correo: ' . ($correo !== '' ? $correo : '(no informado)'),
    "Tipo de obra: $tipo",
    'Ubicación: ' . ($ubicacion !== '' ? $ubicacion : '(no informada)'),
    '',
    'Proyecto:',
    $mensaje !== '' ? $mensaje : '(sin detalle)',
];
$priv = dirname(__DIR__) . '/private';
try {
    // require de un archivo inexistente es un error fatal que catch no atrapa: se verifica antes
    foreach (['PHPMailer/Exception.php', 'PHPMailer/PHPMailer.php', 'PHPMailer/SMTP.php', 'smtp.php'] as $archivo) {
        if (!is_file($priv . '/' . $archivo)) {
            throw new RuntimeException('Falta private/' . $archivo);
        }
    }
    require_once $priv . '/PHPMailer/Exception.php';
    require_once $priv . '/PHPMailer/PHPMailer.php';
    require_once $priv . '/PHPMailer/SMTP.php';
    $cfg = require $priv . '/smtp.php';
    if (!is_array($cfg)) {
        throw new RuntimeException('private/smtp.php no devuelve un array');
    }

    $mail = new PHPMailer\PHPMailer\PHPMailer(true);
    $mail->isSMTP();
    $mail->Host       = $cfg['host'];
    $mail->Port       = $cfg['puerto'];
    $mail->SMTPAuth   = true;
    $mail->SMTPSecure = 'ssl';
    $mail->Username   = $cfg['usuario'];
    $mail->Password   = $cfg['clave'];
    $mail->Timeout    = 15;
    $mail->CharSet    = 'UTF-8';
    $mail->setFrom(REMITENTE, 'CGC Web');
    $mail->addAddress(DESTINO);
    if ($correo !== '') {
        $mail->addReplyTo($correo, $nombre);
    }
    $mail->Subject = $asunto;
    $mail->Body    = implode("\r\n", $lineas);
    $mail->send();
} catch (Throwable $e) {
    error_log('Formulario CGC: ' . $e->getMessage());
    responder(500, [
        'ok' => false,
        'error' => 'No pudimos enviar tu consulta. Probá de nuevo o escribinos por WhatsApp.',
    ]);
}

responder(200, ['ok' => true]);
