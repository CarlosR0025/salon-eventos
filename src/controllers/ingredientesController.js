const conexion = require('../Database/DB.js');
const { promisify } = require('util');
const query = promisify(conexion.query).bind(conexion);

//CATÁLOGO DE INGREDIENTES

// Carga todos los ingredientes y dibuja la página
async function mostrarIngredientes(req, res, extra = {}) {
    const ingredientes = await query(
        'SELECT id, nombre, precio_extra, activo FROM ingredientes ORDER BY activo DESC, nombre'
    );
    res.render('ingredientes', { user: req.user, ingredientes, mensaje: null, error: null, ...extra });
}

exports.listar = async (req, res) => {
    try {
        await mostrarIngredientes(req, res);
    } catch (error) {
        console.log(error);
        res.status(500).send('Error en el servidor');
    }
};

// crea un ingrediente
exports.crear = async (req, res) => {
    try {
        const nombre = (req.body.nombre || '').trim();
        // Si no escriben precio extra, se toma como 0
        const precio_extra = req.body.precio_extra === '' ? 0 : Number(req.body.precio_extra);

        if (!nombre) {
            return mostrarIngredientes(req, res, { error: 'Escribe el nombre del ingrediente' });
        }
        if (isNaN(precio_extra) || precio_extra < 0) {
            return mostrarIngredientes(req, res, { error: 'El precio extra no es válido' });
        }

        await query('INSERT INTO ingredientes (nombre, precio_extra) VALUES (?, ?)', [nombre, precio_extra]);
        await mostrarIngredientes(req, res, { mensaje: 'Ingrediente creado: ' + nombre });
    } catch (error) {
        if (error.code === 'ER_DUP_ENTRY') {
            return mostrarIngredientes(req, res, { error: 'Ese ingrediente ya existe' });
        }
        console.log(error);
        res.status(500).send('Error en el servidor');
    }
};

// activa o desactiva un ingrediente
exports.cambiarEstado = async (req, res) => {
    try {
        await query('UPDATE ingredientes SET activo = 1 - activo WHERE id = ?', [Number(req.params.id)]);
        res.redirect('/ingredientes');
    } catch (error) {
        console.log(error);
        res.status(500).send('Error en el servidor');
    }
};

// INGREDIENTES

// Carga el producto, sus ingredientes asignados y los que aún se le pueden agregar
async function mostrarReceta(req, res, extra = {}) {
    const id = Number(req.params.id);

    const productos = await query('SELECT id, nombre FROM productos WHERE id = ?', [id]);
    if (productos.length === 0) {
        return res.status(404).send('Producto no encontrado');
    }

    // Ingredientes que ya tiene el producto
    const asignados = await query(
        `SELECT i.id, i.nombre, i.precio_extra, pi.es_fijo, pi.incluido_por_defecto
         FROM producto_ingredientes pi
         JOIN ingredientes i ON i.id = pi.ingrediente_id
         WHERE pi.producto_id = ?
         ORDER BY pi.es_fijo DESC, pi.incluido_por_defecto DESC, i.nombre`,
        [id]
    );

    // Ingredientes activos que todavía NO tiene este producto
    const disponibles = await query(
        `SELECT id, nombre FROM ingredientes
         WHERE activo = 1
           AND id NOT IN (SELECT ingrediente_id FROM producto_ingredientes WHERE producto_id = ?)
         ORDER BY nombre`,
        [id]
    );

    res.render('receta', {
        user: req.user,
        producto: productos[0],
        asignados,
        disponibles,
        mensaje: null,
        error: null,
        ...extra
    });
}


exports.receta = async (req, res) => {
    try {
        await mostrarReceta(req, res);
    } catch (error) {
        console.log(error);
        res.status(500).send('Error en el servidor');
    }
};

//agrega un ingrediente al producto
exports.agregarAProducto = async (req, res) => {
    try {
        const productoId = Number(req.params.id);
        const { ingrediente_id, tipo } = req.body;

        //  el tipo elegido a las dos columnas de la tabla
        const tipos = {
            fijo:     { es_fijo: 1, incluido: 1 },
            quitable: { es_fijo: 0, incluido: 1 },
            extra:    { es_fijo: 0, incluido: 0 }
        };
        if (!ingrediente_id || !tipos[tipo]) {
            return mostrarReceta(req, res, { error: 'Elige un ingrediente y un tipo' });
        }

        await query(
            'INSERT INTO producto_ingredientes (producto_id, ingrediente_id, es_fijo, incluido_por_defecto) VALUES (?, ?, ?, ?)',
            [productoId, ingrediente_id, tipos[tipo].es_fijo, tipos[tipo].incluido]
        );
        res.redirect('/productos/' + productoId + '/ingredientes');
    } catch (error) {
       
        if (error.code === 'ER_DUP_ENTRY') {
            return mostrarReceta(req, res, { error: 'Ese ingrediente ya está en el producto' });
        }
        console.log(error);
        res.status(500).send('Error en el servidor');
    }
};

//quita un ingrediente del producto
exports.quitarDeProducto = async (req, res) => {
    try {
        const productoId = Number(req.params.id);
        await query(
            'DELETE FROM producto_ingredientes WHERE producto_id = ? AND ingrediente_id = ?',
            [productoId, Number(req.params.ingId)]
        );
        res.redirect('/productos/' + productoId + '/ingredientes');
    } catch (error) {
        console.log(error);
        res.status(500).send('Error en el servidor');
    }
};