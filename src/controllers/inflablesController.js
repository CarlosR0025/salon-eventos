const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const multer = require('multer');
const conexion = require('../Database/DB.js');
const { promisify } = require('util');
const query = promisify(conexion.query).bind(conexion);
const getConnection = promisify(conexion.getConnection).bind(conexion);
const { darDeBaja } = require('../utils/cambioPorBaja');

const MAX_IMAGENES = 5;             // imágenes por inflable
const MAX_MB = 3;                   // peso máximo de cada imagen
const URL_BASE = '/uploads/inflables/';
const CARPETA = path.join(__dirname, '..', 'public', 'uploads', 'inflables');
fs.mkdirSync(CARPETA, { recursive: true });

const texto = v => String(v || '').trim();
const EXTENSIONES = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp' };

// ---- Subida de imágenes (multer) ----
const upload = multer({
    storage: multer.diskStorage({
        destination: (req, file, cb) => cb(null, CARPETA),
        // Nombre aleatorio: así no se repiten ni se usan nombres del usuario
        filename: (req, file, cb) => cb(null, crypto.randomBytes(12).toString('hex') + EXTENSIONES[file.mimetype])
    }),
    limits: { fileSize: MAX_MB * 1024 * 1024, files: MAX_IMAGENES },
    fileFilter: (req, file, cb) => EXTENSIONES[file.mimetype] ? cb(null, true) : cb(new Error('FORMATO'))
});

// Middleware: recibe hasta MAX_IMAGENES imágenes del campo "imagenes". Si algo falla, vuelve con un mensaje.
exports.subir = (req, res, next) => {
    upload.array('imagenes', MAX_IMAGENES)(req, res, err => {
        if (!err) return next();
        let msg = 'No se pudieron subir las imágenes';
        if (err.code === 'LIMIT_FILE_SIZE') msg = 'Cada imagen debe pesar máximo ' + MAX_MB + ' MB';
        else if (err.code === 'LIMIT_FILE_COUNT' || err.code === 'LIMIT_UNEXPECTED_FILE') msg = 'Máximo ' + MAX_IMAGENES + ' imágenes por inflable';
        else if (err.message === 'FORMATO') msg = 'Solo se aceptan imágenes JPG, PNG o WEBP';
        else console.log(err);
        const destino = req.params.id ? '/inflables/' + req.params.id : '/inflables';
        res.redirect(destino + '?error=' + encodeURIComponent(msg));
    });
};

// Borra del disco los archivos que se acaban de subir (cuando algo salió mal)
function descartar(archivos) {
    (archivos || []).forEach(a => { try { fs.unlinkSync(a.path); } catch (e) { /* nada */ } });
}

// Valida nombre, descripción, medidas y precio.
function leerCampos(b) {
    const nombre = texto(b.nombre);
    const descripcion = texto(b.descripcion);
    if (!nombre) return { error: 'Escribe el nombre del inflable' };
    if (nombre.length > 80) return { error: 'El nombre es muy largo (máximo 80 caracteres)' };
    if (descripcion.length > 255) return { error: 'La descripción es muy larga (máximo 255 caracteres)' };

    const medidas = {};
    for (const [campo, etiqueta] of [['largo_m', 'largo'], ['ancho_m', 'ancho'], ['alto_m', 'alto']]) {
        const t = texto(b[campo]);
        if (t === '') { medidas[campo] = null; continue; }
        const n = Number(t);
        if (!(n > 0) || n > 999.99) return { error: 'El ' + etiqueta + ' debe ser un número mayor a 0 (en metros)' };
        medidas[campo] = Math.round(n * 100) / 100;
    }

    const precio = Number(b.precio_dia);
    if (!(precio > 0) || precio > 100000) return { error: 'El precio por día debe ser mayor a 0' };

    return { datos: { nombre, descripcion: descripcion || null, ...medidas, precio_dia: Math.round(precio * 100) / 100 } };
}

//catálogo y formulario para crear
exports.listar = async (req, res) => {
    try {
        const inflables = await query(
            `SELECT i.id, i.nombre, i.largo_m, i.ancho_m, i.alto_m, i.precio_dia, i.estado_id, e.nombre AS estado,
                    (SELECT url FROM inflable_imagenes WHERE inflable_id = i.id ORDER BY orden, id LIMIT 1) AS foto,
                    (SELECT COUNT(*) FROM inflable_imagenes WHERE inflable_id = i.id) AS num_fotos
             FROM inflables i
             JOIN estados_recurso e ON e.id = i.estado_id
             ORDER BY (i.estado_id = 3), i.nombre`
        );
        res.render('inflables', {
            user: req.user, inflables, max: MAX_IMAGENES, maxMb: MAX_MB,
            mensaje: req.query.msg || null, error: req.query.error || null
        });
    } catch (error) {
        console.log(error);
        res.status(500).send('Error en el servidor');
    }
};

//crea un inflable (con sus imágenes)
exports.crear = async (req, res) => {
    const archivos = req.files || [];
    try {
        const r = leerCampos(req.body);
        if (r.error) {
            descartar(archivos);
            return res.redirect('/inflables?error=' + encodeURIComponent(r.error));
        }
        const d = r.datos;

        // estado_id queda en 1 (Disponible) por defecto
        const nuevo = await query(
            'INSERT INTO inflables (nombre, descripcion, largo_m, ancho_m, alto_m, precio_dia) VALUES (?, ?, ?, ?, ?, ?)',
            [d.nombre, d.descripcion, d.largo_m, d.ancho_m, d.alto_m, d.precio_dia]
        );
        for (let i = 0; i < archivos.length; i++) {
            await query(
                'INSERT INTO inflable_imagenes (inflable_id, url, orden) VALUES (?, ?, ?)',
                [nuevo.insertId, URL_BASE + archivos[i].filename, i + 1]
            );
        }
        res.redirect('/inflables?msg=' + encodeURIComponent('Inflable creado: ' + d.nombre));
    } catch (error) {
        descartar(archivos);
        if (error.code === 'ER_DUP_ENTRY') {
            return res.redirect('/inflables?error=' + encodeURIComponent('Ya existe un inflable con ese nombre'));
        }
        console.log(error);
        if (!res.headersSent) res.status(500).send('Error en el servidor');
    }
};

//pantalla para editar un inflable y sus imágenes
exports.editar = async (req, res) => {
    try {
        const id = Number(req.params.id);
        if (!Number.isInteger(id)) return res.status(404).send('Inflable no encontrado');

        const filas = await query(
            `SELECT i.id, i.nombre, i.descripcion, i.largo_m, i.ancho_m, i.alto_m, i.precio_dia, i.estado_id, e.nombre AS estado
             FROM inflables i JOIN estados_recurso e ON e.id = i.estado_id WHERE i.id = ?`,
            [id]
        );
        if (filas.length === 0) return res.status(404).send('Inflable no encontrado');
        const imagenes = await query('SELECT id, url FROM inflable_imagenes WHERE inflable_id = ? ORDER BY orden, id', [id]);

        res.render('inflable_editar', {
            user: req.user, inflable: filas[0], imagenes, max: MAX_IMAGENES, maxMb: MAX_MB,
            mensaje: req.query.msg || null, error: req.query.error || null
        });
    } catch (error) {
        console.log(error);
        res.status(500).send('Error en el servidor');
    }
};

//guarda los datos del inflable
exports.actualizar = async (req, res) => {
    const id = Number(req.params.id);
    const volver = (tipo, msg) => res.redirect('/inflables/' + id + '?' + tipo + '=' + encodeURIComponent(msg));
    try {
        if (!Number.isInteger(id)) return res.status(404).send('Inflable no encontrado');
        const r = leerCampos(req.body);
        if (r.error) return volver('error', r.error);
        const d = r.datos;

        const u = await query(
            'UPDATE inflables SET nombre = ?, descripcion = ?, largo_m = ?, ancho_m = ?, alto_m = ?, precio_dia = ? WHERE id = ?',
            [d.nombre, d.descripcion, d.largo_m, d.ancho_m, d.alto_m, d.precio_dia, id]
        );
        if (u.affectedRows === 0) return res.status(404).send('Inflable no encontrado');
        volver('msg', 'Cambios guardados');
    } catch (error) {
        if (error.code === 'ER_DUP_ENTRY') return volver('error', 'Ya existe un inflable con ese nombre');
        console.log(error);
        if (!res.headersSent) res.status(500).send('Error en el servidor');
    }
};

// Al dar de baja, quien lo tenía reservado pasa a otro inflable libre SIN COSTO (ver utils/cambioPorBaja.js)
exports.cambiarEstado = async (req, res) => {
    const id = Number(req.params.id);
    const volver = (tipo, msg) => res.redirect('/inflables?' + tipo + '=' + encodeURIComponent(msg));
    let cn = null;
    let q = null;
    try {
        if (!Number.isInteger(id)) return res.status(404).send('Inflable no encontrado');
        const filas = await query('SELECT id, nombre, estado_id FROM inflables WHERE id = ?', [id]);
        if (filas.length === 0) return res.status(404).send('Inflable no encontrado');
        const inflable = filas[0];

        if (req.body.accion === 'reactivar') {
            if (inflable.estado_id !== 3) return volver('error', 'Ese inflable no está dado de baja');
            await query('UPDATE inflables SET estado_id = 1 WHERE id = ?', [id]);
            return volver('msg', inflable.nombre + ' vuelve a estar disponible');
        }

        if (req.body.accion !== 'baja') return volver('error', 'Acción no válida');
        if (inflable.estado_id === 3) return volver('error', 'Ese inflable ya está dado de baja');

        // Todo en una transacción: o se da de baja y se cambia a todos, o no pasa nada
        cn = await getConnection();
        q = promisify(cn.query).bind(cn);
        await q('START TRANSACTION');
        const r = await darDeBaja(q, id, req.user.id);
        if (r.error) {
            await q('ROLLBACK');
            return volver('error', r.error);
        }
        await q('COMMIT');

               let aviso = r.nombre + ' se dio de baja';
        if (r.pendientes === 0) return volver('msg', aviso);

        aviso += '. ' + r.pendientes + ' reserva(s) o renta(s) necesitan otro inflable: elígelo aquí abajo (sin costo para el cliente)';
        res.redirect('/cambios-inflable?msg=' + encodeURIComponent(aviso));
    } catch (error) {
        if (q) { try { await q('ROLLBACK'); } catch (e) { /* nada */ } }
        console.log(error);
        if (!res.headersSent) res.status(500).send('Error en el servidor');
    } finally {
        if (cn) cn.release();
    }
};

//agrega imágenes a un inflable
exports.agregarImagenes = async (req, res) => {
    const archivos = req.files || [];
    const id = Number(req.params.id);
    const volver = (tipo, msg) => res.redirect('/inflables/' + id + '?' + tipo + '=' + encodeURIComponent(msg));
    try {
        if (!Number.isInteger(id)) { descartar(archivos); return res.status(404).send('Inflable no encontrado'); }
        if (archivos.length === 0) return volver('error', 'Elige al menos una imagen');

        const existe = await query('SELECT id FROM inflables WHERE id = ?', [id]);
        if (existe.length === 0) { descartar(archivos); return res.status(404).send('Inflable no encontrado'); }

        const datos = await query(
            'SELECT COUNT(*) AS n, COALESCE(MAX(orden), 0) AS ultimo FROM inflable_imagenes WHERE inflable_id = ?', [id]
        );
        if (Number(datos[0].n) + archivos.length > MAX_IMAGENES) {
            descartar(archivos);
            return volver('error', 'Cada inflable puede tener máximo ' + MAX_IMAGENES + ' imágenes (ya tiene ' + datos[0].n + ')');
        }

        let orden = Number(datos[0].ultimo);
        for (const a of archivos) {
            orden += 1;
            await query('INSERT INTO inflable_imagenes (inflable_id, url, orden) VALUES (?, ?, ?)',
                [id, URL_BASE + a.filename, orden]);
        }
        volver('msg', archivos.length === 1 ? 'Imagen agregada' : archivos.length + ' imágenes agregadas');
    } catch (error) {
        descartar(archivos);
        console.log(error);
        if (!res.headersSent) res.status(500).send('Error en el servidor');
    }
};

//quita una imagen
exports.borrarImagen = async (req, res) => {
    const id = Number(req.params.id);
    const volver = (tipo, msg) => res.redirect('/inflables/' + id + '?' + tipo + '=' + encodeURIComponent(msg));
    try {
        if (!Number.isInteger(id)) return res.status(404).send('Inflable no encontrado');
        const filas = await query(
            'SELECT id, url FROM inflable_imagenes WHERE id = ? AND inflable_id = ?',
            [Number(req.params.imagenId), id]
        );
        if (filas.length === 0) return volver('error', 'No se encontró esa imagen');

        await query('DELETE FROM inflable_imagenes WHERE id = ?', [filas[0].id]);
        // Se borra también el archivo (solo el nombre, para no salirse de la carpeta)
        try { fs.unlinkSync(path.join(CARPETA, path.basename(filas[0].url))); } catch (e) { /* ya no estaba */ }
        volver('msg', 'Imagen eliminada');
    } catch (error) {
        console.log(error);
        res.status(500).send('Error en el servidor');
    }
};