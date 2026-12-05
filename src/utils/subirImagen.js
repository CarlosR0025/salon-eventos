const multer = require('multer');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');

const MAX_MB = 3;
const TIPOS = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp' };
const RAIZ_UPLOADS = path.join(__dirname, '..', 'public', 'uploads');

// Si algo sale mal no truena: deja el mensaje en req.errorSubida para que el controlador lo muestre
function crearSubida(subcarpeta, campo) {
    const carpeta = path.join(RAIZ_UPLOADS, subcarpeta);
    fs.mkdirSync(carpeta, { recursive: true });

    const upload = multer({
        storage: multer.diskStorage({
            destination: (req, file, cb) => cb(null, carpeta),
            // Nombre aleatorio: nunca se usa el nombre que manda el usuario
            filename: (req, file, cb) => cb(null, crypto.randomBytes(16).toString('hex') + TIPOS[file.mimetype])
        }),
        limits: { fileSize: MAX_MB * 1024 * 1024, files: 1 },
        fileFilter: (req, file, cb) => (TIPOS[file.mimetype] ? cb(null, true) : cb(new Error('FORMATO')))
    }).single(campo);

    return function (req, res, next) {
        upload(req, res, err => {
            if (err) {
                if (err.message === 'FORMATO') req.errorSubida = 'La imagen debe ser JPG, PNG o WEBP';
                else if (err.code === 'LIMIT_FILE_SIZE') req.errorSubida = 'La imagen pesa más de ' + MAX_MB + ' MB';
                else req.errorSubida = 'No se pudo subir la imagen';
            }
            next();
        });
    };
}

// URL pública del archivo recién subido (o null si no se subió nada)
function urlDe(subcarpeta, archivo) {
    return archivo ? '/uploads/' + subcarpeta + '/' + archivo.filename : null;
}

// Borra una imagen anterior, solo si está dentro de public/uploads
function borrarImagen(url) {
    if (!url || typeof url !== 'string' || !url.startsWith('/uploads/')) return;
    const ruta = path.join(__dirname, '..', 'public', url);
    if (!ruta.startsWith(RAIZ_UPLOADS + path.sep)) return;
    fs.unlink(ruta, () => { /* si no existe, no pasa nada */ });
}

module.exports = { crearSubida, urlDe, borrarImagen };