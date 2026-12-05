const conexion = require('../Database/DB.js');
const { promisify } = require('util');
const query = promisify(conexion.query).bind(conexion);

// Carga el catálogo y dibuja la página. "extra" manda mensajes de éxito o error a la vista.
async function mostrar(req, res, extra = {}) {
    const tamanos = await query('SELECT id, nombre FROM tamanos_salon ORDER BY id');

    // Los salones dados de baja (estado 3) salen al final
    const salones = await query(
        `SELECT s.id, s.nombre, s.capacidad_maxima, s.precio_base,
                s.estado_id, t.nombre AS tamano, e.nombre AS estado
         FROM salones s
         JOIN tamanos_salon t ON t.id = s.tamano_id
         JOIN estados_recurso e ON e.id = s.estado_id
         ORDER BY (s.estado_id = 3), t.id, s.nombre`
    );

    res.render('salones', {
        user: req.user,
        tamanos,
        salones,
        mensaje: null,
        error: null,
        ...extra
    });
}

// Revisa capacidad y precio. Devuelve un texto de error, o null si todo está bien.
function validarNumeros(capacidad, base) {
    if (!Number.isInteger(capacidad) || capacidad < 1 || capacidad > 10000) {
        return 'La capacidad debe ser un número entero mayor a 0';
    }
    if (!Number.isFinite(base) || base < 0) return 'El precio de renta no es válido';
    return null;
}

exports.listar = async (req, res) => {
    try {
        await mostrar(req, res);
    } catch (error) {
        console.log(error);
        res.status(500).send('Error en el servidor');
    }
};
//crea un salón
exports.crear = async (req, res) => {
    try {
        const nombre = String(req.body.nombre || '').trim();
        const tamanoId = Number(req.body.tamano_id);
        const capacidad = Number(req.body.capacidad_maxima);
        const base = Number(req.body.precio_base);

        if (!nombre) return mostrar(req, res, { error: 'Escribe el nombre del salón' });

        const tamano = await query('SELECT id FROM tamanos_salon WHERE id = ?', [tamanoId]);
        if (tamano.length === 0) return mostrar(req, res, { error: 'Elige un tamaño' });

        const errorNumeros = validarNumeros(capacidad, base);
        if (errorNumeros) return mostrar(req, res, { error: errorNumeros });

        // estado_id queda en 1 (Disponible) por defecto
        await query(
            'INSERT INTO salones (nombre, tamano_id, capacidad_maxima, precio_base) VALUES (?, ?, ?, ?)',
            [nombre, tamano[0].id, capacidad, base]
        );
        await mostrar(req, res, { mensaje: 'Salón creado: ' + nombre });
    } catch (error) {
        // nombre repetido (columna UNIQUE)
        if (error.code === 'ER_DUP_ENTRY') {
            return mostrar(req, res, { error: 'Ya existe un salón con ese nombre' });
        }
        console.log(error);
        res.status(500).send('Error en el servidor');
    }
};

// cambia capacidad y precio de un salón
exports.actualizar = async (req, res) => {
    try {
        const capacidad = Number(req.body.capacidad_maxima);
        const base = Number(req.body.precio_base);

        const errorNumeros = validarNumeros(capacidad, base);
        if (errorNumeros) return mostrar(req, res, { error: errorNumeros });

        await query(
            'UPDATE salones SET capacidad_maxima = ?, precio_base = ? WHERE id = ?',
            [capacidad, base, Number(req.params.id)]
        );
        await mostrar(req, res, { mensaje: 'Salón actualizado' });
    } catch (error) {
        console.log(error);
        res.status(500).send('Error en el servidor');
    }
};

//  da de baja (estado 3) o reactiva (estado 1) un salón.
// Se da de baja en lugar de borrar para conservar el historial de reservas.
exports.cambiarEstado = async (req, res) => {
    try {
        await query(
            'UPDATE salones SET estado_id = CASE WHEN estado_id = 3 THEN 1 ELSE 3 END WHERE id = ?',
            [Number(req.params.id)]
        );
        res.redirect('/salones');
    } catch (error) {
        console.log(error);
        res.status(500).send('Error en el servidor');
    }
};