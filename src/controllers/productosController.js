const conexion = require('../Database/DB.js');
const { promisify } = require('util');
const query = promisify(conexion.query).bind(conexion);
const { crearSubida, urlDe, borrarImagen } = require('../utils/subirImagen');

exports.subir = crearSubida('productos', 'imagen');

function leerFecha(valor) {
    const texto = (valor || '').trim();
    if (texto === '') return null;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(texto)) return undefined;
    const f = new Date(texto + 'T00:00:00');
    if (isNaN(f.getTime())) return undefined;
    return texto;
}

// Revisa las dos fechas juntas. Devuelve un texto de error o null si todo está bien.
function validarVigencia(desde, hasta) {
    if (desde === undefined || hasta === undefined) return 'Las fechas no son válidas';
    if (desde && hasta && hasta < desde) return 'La fecha final no puede ser antes que la inicial';
    return null;
}

// Si el formulario falló después de subir la foto, se borra para no dejar basura
function descartarArchivo(req) {
    if (req.file) borrarImagen(urlDe('productos', req.file));
}

// Lee y valida los datos del formulario de producto (sirve para crear y para editar)
async function leerProducto(req) {
    if (req.errorSubida) return { error: req.errorSubida };
    const b = req.body || {};

    const nombre = String(b.nombre || '').trim();
    if (nombre.length < 2 || nombre.length > 100) return { error: 'El nombre debe tener entre 2 y 100 letras' };

    const categoriaId = Number(b.categoria_id);
    if (!Number.isInteger(categoriaId) || categoriaId <= 0) return { error: 'Elige una categoría' };
    const cat = await query('SELECT id FROM categorias WHERE id = ?', [categoriaId]);
    if (cat.length === 0) return { error: 'La categoría no existe' };

    const precio = Number(b.precio);
    if (String(b.precio || '').trim() === '' || isNaN(precio) || precio < 0 || precio > 99999.99) {
        return { error: 'El precio no es válido' };
    }

    const descripcion = String(b.descripcion || '').trim();
    if (descripcion.length > 255) return { error: 'La descripción puede tener máximo 255 letras' };

    // Solo los productos de temporada tienen fechas de vigencia
    const esTemporada = b.es_temporada === '1';
    let desde = null;
    let hasta = null;
    if (esTemporada) {
        desde = leerFecha(b.vigente_desde);
        hasta = leerFecha(b.vigente_hasta);
        const errorFechas = validarVigencia(desde, hasta);
        if (errorFechas) return { error: errorFechas };
        if (!hasta) return { error: 'Un producto de temporada necesita su fecha final ("vigente hasta")' };
    }

    return {
        datos: {
            nombre, categoriaId,
            precio: Math.round(precio * 100) / 100,
            descripcion: descripcion === '' ? null : descripcion,
            esTemporada, desde, hasta
        }
    };
}

// Carga categorías y productos de la base y dibuja la página.
// "extra" permite mandar un mensaje de éxito o de error a la vista.
async function mostrarProductos(req, res, extra = {}) {
    const categorias = await query('SELECT id, nombre FROM categorias ORDER BY nombre');

    const productos = await query(
        `SELECT p.id, p.nombre, p.precio, p.activo, p.descripcion, p.imagen_url, p.es_temporada,
                p.categoria_id, c.nombre AS categoria,
                DATE_FORMAT(p.vigente_desde, '%Y-%m-%d') AS desde,
                DATE_FORMAT(p.vigente_hasta, '%Y-%m-%d') AS hasta,
                CASE
                    WHEN p.vigente_desde IS NOT NULL AND p.vigente_desde > CURDATE() THEN 'Programado'
                    WHEN p.vigente_hasta IS NOT NULL AND p.vigente_hasta < CURDATE() THEN 'Vencido'
                    ELSE 'Vigente'
                END AS vigencia
         FROM productos p
         JOIN categorias c ON c.id = p.categoria_id
         ORDER BY p.activo DESC, p.nombre`
    );

    // Ingredientes de cada producto: fijos, quitables (vienen incluidos) y extras (se agregan con costo)
    const ings = await query(
        `SELECT pi.producto_id, i.nombre, i.precio_extra, pi.es_fijo, pi.incluido_por_defecto
         FROM producto_ingredientes pi
         JOIN ingredientes i ON i.id = pi.ingrediente_id
         WHERE i.activo = 1
         ORDER BY i.nombre`
    );
    const porId = {};
    productos.forEach(p => {
        p.fijos = []; p.quitables = []; p.extras = [];
        porId[p.id] = p;
    });
    ings.forEach(r => {
        const p = porId[r.producto_id];
        if (!p) return;
        if (r.es_fijo) p.fijos.push(r.nombre);
        else if (r.incluido_por_defecto) p.quitables.push(r.nombre);
        else p.extras.push({ nombre: r.nombre, precio: Number(r.precio_extra) });
    });

    // Secciones: una por categoría (sin los de temporada) y una aparte para los de temporada
    const secciones = [];
    categorias.forEach(c => {
        const lista = productos.filter(p => !p.es_temporada && p.categoria_id === c.id);
        if (lista.length > 0) secciones.push({ id: 'cat-' + c.id, nombre: c.nombre, productos: lista });
    });
    const temporada = productos.filter(p => p.es_temporada);
    if (temporada.length > 0) secciones.push({ id: 'temporada', nombre: 'De temporada', productos: temporada });

    res.render('productos', {
        user: req.user,
        categorias,
        secciones,
        total: productos.length,
        mensaje: null,
        error: null,
        ...extra
    });
}

// muestra la página
exports.listar = async (req, res) => {
    try {
        await mostrarProductos(req, res, { mensaje: req.query.msg || null });
    } catch (error) {
        console.log(error);
        res.status(500).send('Error en el servidor');
    }
};

// crea una categoría nueva
exports.crearCategoria = async (req, res) => {
    try {
        const nombre = (req.body.nombre || '').trim();
        if (!nombre) {
            return mostrarProductos(req, res, { error: 'Escribe el nombre de la categoría' });
        }
        await query('INSERT INTO categorias (nombre) VALUES (?)', [nombre]);
        await mostrarProductos(req, res, { mensaje: 'Categoría creada: ' + nombre });
    } catch (error) {
        if (error.code === 'ER_DUP_ENTRY') {
            return mostrarProductos(req, res, { error: 'Esa categoría ya existe' });
        }
        console.log(error);
        res.status(500).send('Error en el servidor');
    }
};

// crea un producto nuevo (con foto y descripción opcionales)
exports.crear = async (req, res) => {
    try {
        const r = await leerProducto(req);
        if (r.error) {
            descartarArchivo(req);
            return mostrarProductos(req, res, { error: r.error });
        }
        const d = r.datos;

        await query(
            `INSERT INTO productos
                (nombre, categoria_id, precio, descripcion, es_temporada, vigente_desde, vigente_hasta, imagen_url)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
            [d.nombre, d.categoriaId, d.precio, d.descripcion, d.esTemporada ? 1 : 0, d.desde, d.hasta, urlDe('productos', req.file)]
        );
        await mostrarProductos(req, res, { mensaje: 'Producto creado: ' + d.nombre });
    } catch (error) {
        descartarArchivo(req);
        console.log(error);
        res.status(500).send('Error en el servidor');
    }
};

// Pantalla para editar un producto que ya existe
async function mostrarEditar(req, res, id, extra = {}) {
    const filas = await query(
        `SELECT p.id, p.nombre, p.categoria_id, p.precio, p.descripcion, p.imagen_url, p.es_temporada,
                DATE_FORMAT(p.vigente_desde, '%Y-%m-%d') AS desde,
                DATE_FORMAT(p.vigente_hasta, '%Y-%m-%d') AS hasta
         FROM productos p WHERE p.id = ?`,
        [id]
    );
    if (filas.length === 0) return res.status(404).send('Producto no encontrado');
    const categorias = await query('SELECT id, nombre FROM categorias ORDER BY nombre');

    res.render('producto_editar', {
        user: req.user, producto: filas[0], categorias,
        mensaje: null, error: null,
        ...extra
    });
}

exports.editar = async (req, res) => {
    try {
        const id = Number(req.params.id);
        if (!Number.isInteger(id)) return res.status(404).send('Producto no encontrado');
        await mostrarEditar(req, res, id, { mensaje: req.query.msg || null });
    } catch (error) {
        console.log(error);
        res.status(500).send('Error en el servidor');
    }
};

exports.actualizar = async (req, res) => {
    try {
        const id = Number(req.params.id);
        if (!Number.isInteger(id)) { descartarArchivo(req); return res.status(404).send('Producto no encontrado'); }

        const r = await leerProducto(req);
        if (r.error) {
            descartarArchivo(req);
            return mostrarEditar(req, res, id, { error: r.error });
        }
        const d = r.datos;

        const actual = await query('SELECT imagen_url FROM productos WHERE id = ?', [id]);
        if (actual.length === 0) { descartarArchivo(req); return res.status(404).send('Producto no encontrado'); }

        // Foto: la nueva reemplaza a la anterior; "quitar" la deja sin foto
        let imagen = actual[0].imagen_url;
        if (req.file) imagen = urlDe('productos', req.file);
        else if (req.body.quitar_imagen === '1') imagen = null;

        await query(
            `UPDATE productos
             SET nombre = ?, categoria_id = ?, precio = ?, descripcion = ?, es_temporada = ?,
                 vigente_desde = ?, vigente_hasta = ?, imagen_url = ?
             WHERE id = ?`,
            [d.nombre, d.categoriaId, d.precio, d.descripcion, d.esTemporada ? 1 : 0, d.desde, d.hasta, imagen, id]
        );

        if (imagen !== actual[0].imagen_url) borrarImagen(actual[0].imagen_url);
        res.redirect('/productos/' + id + '/editar?msg=' + encodeURIComponent('Cambios guardados'));
    } catch (error) {
        descartarArchivo(req);
        console.log(error);
        res.status(500).send('Error en el servidor');
    }
};

// (Se conserva por compatibilidad) cambia las fechas de vigencia de un producto
exports.vigencia = async (req, res) => {
    try {
        const id = Number(req.params.id);
        const desde = leerFecha(req.body.vigente_desde);
        const hasta = leerFecha(req.body.vigente_hasta);

        const errorFechas = validarVigencia(desde, hasta);
        if (errorFechas) {
            return mostrarProductos(req, res, { error: errorFechas });
        }

        await query(
            'UPDATE productos SET vigente_desde = ?, vigente_hasta = ? WHERE id = ?',
            [desde, hasta, id]
        );
        await mostrarProductos(req, res, { mensaje: 'Vigencia actualizada' });
    } catch (error) {
        console.log(error);
        res.status(500).send('Error en el servidor');
    }
};

// activa o desactiva un producto; desactivar en lugar de borrar conserva el historial de pedidos que ya lo usaron.
exports.cambiarEstado = async (req, res) => {
    try {
        await query('UPDATE productos SET activo = 1 - activo WHERE id = ?', [Number(req.params.id)]);
        res.redirect('/productos');
    } catch (error) {
        console.log(error);
        res.status(500).send('Error en el servidor');
    }
};