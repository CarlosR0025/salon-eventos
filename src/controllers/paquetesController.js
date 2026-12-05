const conexion = require('../Database/DB.js');
const { promisify } = require('util');
const query = promisify(conexion.query).bind(conexion);
const { crearSubida, urlDe, borrarImagen } = require('../utils/subirImagen');

// Middleware que sube la foto del paquete (campo "imagen")
exports.subir = crearSubida('paquetes', 'imagen');
const redondear = n => Math.round(n * 100) / 100;
const MAX_PERSONAS_PAQUETE = 50;
const MAX_CANT_PRODUCTO = 20;

// Un producto se puede vender si está activo y vigente hoy (la misma regla de la comida del evento)
const DISPONIBLE = `p.activo = 1
    AND (p.vigente_desde IS NULL OR p.vigente_desde <= CURDATE())
    AND (p.vigente_hasta IS NULL OR p.vigente_hasta >= CURDATE())`;

const dinero = n => '$' + Number(n).toFixed(2);

// Valida nombre, descripción y personas. Devuelve { error } o { datos }
function leerCampos(b) {
    b = b || {};
    const nombre = String(b.nombre || '').trim();
    if (nombre.length < 3 || nombre.length > 100) return { error: 'El nombre debe tener entre 3 y 100 letras' };

    const descripcion = String(b.descripcion || '').trim();
    if (descripcion.length > 255) return { error: 'La descripción puede tener máximo 255 letras' };

    const personas = Number(b.personas_cubre);
    if (!Number.isInteger(personas) || personas < 1 || personas > MAX_PERSONAS_PAQUETE) {
        return { error: 'Las personas que cubre deben ser un número entre 1 y ' + MAX_PERSONAS_PAQUETE };
    }
    return { datos: { nombre, descripcion: descripcion === '' ? null : descripcion, personas } };
}

// GET /paquetes
exports.listar = async (req, res) => {
    try {
        const paquetes = await query(
                        `SELECT pq.id, pq.nombre, pq.descripcion, pq.personas_cubre, pq.activo, pq.imagen_url,
                    COALESCE(SUM(p.precio * pp.cantidad), 0) AS precio,
                    COUNT(pp.producto_id) AS productos,
                    COALESCE(SUM(CASE WHEN p.id IS NULL THEN 0 WHEN ${DISPONIBLE} THEN 0 ELSE 1 END), 0) AS no_disponibles,
                    GROUP_CONCAT(CONCAT(pp.cantidad, ' × ', p.nombre) ORDER BY p.nombre SEPARATOR ', ') AS contenido
             FROM paquetes pq
             LEFT JOIN paquete_productos pp ON pp.paquete_id = pq.id
             LEFT JOIN productos p ON p.id = pp.producto_id
             GROUP BY pq.id
             ORDER BY pq.activo DESC, pq.nombre`
        );
        paquetes.forEach(p => { p.precio = redondear(Number(p.precio)); });

        res.render('paquetes', {
            user: req.user, paquetes,
            mensaje: req.query.msg || null, error: req.query.error || null, form: {}
        });
    } catch (error) {
        console.log(error);
        res.status(500).send('Error en el servidor');
    }
};

//crea el paquete
exports.crear = async (req, res) => {
    try {
        if (req.errorSubida) return res.redirect('/paquetes?error=' + encodeURIComponent(req.errorSubida));

        const r = leerCampos(req.body);
        if (r.error) {
            borrarImagen(urlDe('paquetes', req.file));
            return res.redirect('/paquetes?error=' + encodeURIComponent(r.error));
        }

        const ins = await query(
            'INSERT INTO paquetes (nombre, descripcion, personas_cubre, imagen_url, activo) VALUES (?, ?, ?, ?, 0)',
            [r.datos.nombre, r.datos.descripcion, r.datos.personas, urlDe('paquetes', req.file)]
        );
        res.redirect('/paquetes/' + ins.insertId + '?msg=' + encodeURIComponent('Paquete creado. Ahora agrégale sus productos'));
    } catch (error) {
        borrarImagen(urlDe('paquetes', req.file));
        if (error.code === 'ER_DUP_ENTRY') {
            return res.redirect('/paquetes?error=' + encodeURIComponent('Ya existe un paquete con ese nombre'));
        }
        console.log(error);
        res.status(500).send('Error en el servidor');
    }
};

exports.editar = async (req, res) => {
    try {
        const id = Number(req.params.id);
        if (!Number.isInteger(id)) return res.status(404).send('Paquete no encontrado');

        const pq = await query(
                        'SELECT id, nombre, descripcion, personas_cubre, activo, imagen_url FROM paquetes WHERE id = ?', [id]
        );
        if (pq.length === 0) return res.status(404).send('Paquete no encontrado');

        const contenido = await query(
            `SELECT p.id, p.nombre, p.precio, pp.cantidad, (${DISPONIBLE}) AS disponible
             FROM paquete_productos pp
             JOIN productos p ON p.id = pp.producto_id
             WHERE pp.paquete_id = ?
             ORDER BY p.nombre`,
            [id]
        );
        contenido.forEach(c => { c.subtotal = redondear(Number(c.precio) * c.cantidad); });
        const precio = redondear(contenido.reduce((s, c) => s + c.subtotal, 0));

        // Productos que se pueden agregar (disponibles y que aún no están en el paquete), por categoría
        const libres = await query(
            `SELECT p.id, p.nombre, p.precio, c.nombre AS categoria
             FROM productos p
             JOIN categorias c ON c.id = p.categoria_id
             WHERE ${DISPONIBLE}
               AND p.id NOT IN (SELECT producto_id FROM paquete_productos WHERE paquete_id = ?)
             ORDER BY c.nombre, p.nombre`,
            [id]
        );
        const categorias = [];
        libres.forEach(p => {
            let cat = categorias.find(c => c.nombre === p.categoria);
            if (!cat) { cat = { nombre: p.categoria, productos: [] }; categorias.push(cat); }
            cat.productos.push(p);
        });

        res.render('paquete_editar', {
            user: req.user, paquete: pq[0], contenido, precio, categorias,
            mensaje: req.query.msg || null, error: req.query.error || null
        });
    } catch (error) {
        console.log(error);
        res.status(500).send('Error en el servidor');
    }
};

//guarda nombre, descripción, personas y foto
exports.actualizar = async (req, res) => {
    const id = Number(req.params.id);
    const volver = (tipo, msg) => res.redirect('/paquetes/' + id + '?' + tipo + '=' + encodeURIComponent(msg));
    try {
        if (!Number.isInteger(id)) {
            borrarImagen(urlDe('paquetes', req.file));
            return res.status(404).send('Paquete no encontrado');
        }
        if (req.errorSubida) return volver('error', req.errorSubida);

        const r = leerCampos(req.body);
        if (r.error) {
            borrarImagen(urlDe('paquetes', req.file));
            return volver('error', r.error);
        }

        const actual = await query('SELECT imagen_url FROM paquetes WHERE id = ?', [id]);
        if (actual.length === 0) {
            borrarImagen(urlDe('paquetes', req.file));
            return res.status(404).send('Paquete no encontrado');
        }

        // Foto: la nueva reemplaza a la anterior; "quitar" la deja sin foto
        let imagen = actual[0].imagen_url;
        if (req.file) imagen = urlDe('paquetes', req.file);
        else if (req.body.quitar_imagen === '1') imagen = null;

        await query(
            'UPDATE paquetes SET nombre = ?, descripcion = ?, personas_cubre = ?, imagen_url = ? WHERE id = ?',
            [r.datos.nombre, r.datos.descripcion, r.datos.personas, imagen, id]
        );

        if (imagen !== actual[0].imagen_url) borrarImagen(actual[0].imagen_url);
        volver('msg', 'Datos guardados');
    } catch (error) {
        borrarImagen(urlDe('paquetes', req.file));
        if (error.code === 'ER_DUP_ENTRY') return volver('error', 'Ya existe otro paquete con ese nombre');
        console.log(error);
        res.status(500).send('Error en el servidor');
    }
};

//agrega un producto (o cambia su cantidad)
exports.agregarProducto = async (req, res) => {
    const id = Number(req.params.id);
    const volver = (tipo, msg) => res.redirect('/paquetes/' + id + '?' + tipo + '=' + encodeURIComponent(msg));
    try {
        if (!Number.isInteger(id)) return res.status(404).send('Paquete no encontrado');

        const productoId = Number(req.body.producto_id);
        const cantidad = Number(req.body.cantidad);
        if (!Number.isInteger(productoId) || productoId <= 0) return volver('error', 'Elige un producto');
        if (!Number.isInteger(cantidad) || cantidad < 1 || cantidad > MAX_CANT_PRODUCTO) {
            return volver('error', 'La cantidad debe ser un número entre 1 y ' + MAX_CANT_PRODUCTO);
        }

        const pq = await query('SELECT id FROM paquetes WHERE id = ?', [id]);
        if (pq.length === 0) return res.status(404).send('Paquete no encontrado');

        const prod = await query(`SELECT p.id FROM productos p WHERE p.id = ? AND ${DISPONIBLE}`, [productoId]);
        if (prod.length === 0) return volver('error', 'Ese producto no está disponible');

        await query(
            `INSERT INTO paquete_productos (paquete_id, producto_id, cantidad) VALUES (?, ?, ?)
             ON DUPLICATE KEY UPDATE cantidad = ?`,
            [id, productoId, cantidad, cantidad]
        );
        volver('msg', 'Producto agregado al paquete');
    } catch (error) {
        console.log(error);
        res.status(500).send('Error en el servidor');
    }
};


exports.quitarProducto = async (req, res) => {
    const id = Number(req.params.id);
    const volver = (tipo, msg) => res.redirect('/paquetes/' + id + '?' + tipo + '=' + encodeURIComponent(msg));
    try {
        const productoId = Number(req.params.productoId);
        if (!Number.isInteger(id) || !Number.isInteger(productoId)) return res.status(404).send('No encontrado');

        await query('DELETE FROM paquete_productos WHERE paquete_id = ? AND producto_id = ?', [id, productoId]);

        // Un paquete vacío no puede quedar activo
        await query(
            `UPDATE paquetes SET activo = 0
             WHERE id = ? AND NOT EXISTS (SELECT 1 FROM paquete_productos WHERE paquete_id = ?)`,
            [id, id]
        );
        volver('msg', 'Producto quitado del paquete');
    } catch (error) {
        console.log(error);
        res.status(500).send('Error en el servidor');
    }
};

//activa o desactiva el paquete
// Desactivarlo no afecta reservas que ya lo tienen: sus líneas ya quedaron guardadas.
exports.cambiarEstado = async (req, res) => {
    const id = Number(req.params.id);
    const volver = (tipo, msg) => res.redirect('/paquetes/' + id + '?' + tipo + '=' + encodeURIComponent(msg));
    try {
        if (!Number.isInteger(id)) return res.status(404).send('Paquete no encontrado');
        const activar = req.body.activo === '1';

        if (activar) {
            const c = await query(
                `SELECT COUNT(*) AS total,
                        COALESCE(SUM(CASE WHEN ${DISPONIBLE} THEN 0 ELSE 1 END), 0) AS no_disponibles
                 FROM paquete_productos pp
                 JOIN productos p ON p.id = pp.producto_id
                 WHERE pp.paquete_id = ?`,
                [id]
            );
            if (c[0].total === 0) return volver('error', 'Agrega al menos un producto antes de activar el paquete');
            if (Number(c[0].no_disponibles) > 0) {
                return volver('error', 'El paquete tiene un producto inactivo o fuera de vigencia. Quítalo o reactívalo en Productos');
            }
        }

        const u = await query('UPDATE paquetes SET activo = ? WHERE id = ?', [activar ? 1 : 0, id]);
        if (u.affectedRows === 0) return res.status(404).send('Paquete no encontrado');
        volver('msg', activar ? 'Paquete activado' : 'Paquete desactivado');
    } catch (error) {
        console.log(error);
        res.status(500).send('Error en el servidor');
    }
};