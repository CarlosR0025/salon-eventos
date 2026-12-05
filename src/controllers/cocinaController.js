const conexion = require('../Database/DB.js');
const { promisify } = require('util');
const query = promisify(conexion.query).bind(conexion);

// Ids de estados_pedido, tal como los sembró schema.sql
const PENDIENTE = 1;
const EN_PREPARACION = 2;
const ENTREGADO = 3;

// pedidos pendientes y en preparación, del más viejo al más nuevo
exports.cola = async (req, res) => {
    try {
        const pedidos = await query(
            `SELECT p.id, p.nombre_cliente, p.estado_id, e.nombre AS estado, p.creado_en,
                    t.nombre AS tipo, m.numero AS mesa
             FROM pedidos p
             JOIN estados_pedido e ON e.id = p.estado_id
             JOIN tipos_pedido t ON t.id = p.tipo_pedido_id
             LEFT JOIN mesas m ON m.id = p.mesa_id
             WHERE p.estado_id IN (?, ?)
             ORDER BY p.creado_en ASC`,
            [PENDIENTE, EN_PREPARACION]
        );

        if (pedidos.length > 0) {
            // Productos de todos esos pedidos, en una sola consulta
            const detalles = await query(
                `SELECT d.id, d.pedido_id, d.cantidad, pr.nombre AS producto
                 FROM pedido_detalles d
                 JOIN productos pr ON pr.id = d.producto_id
                 WHERE d.pedido_id IN (?)
                 ORDER BY d.id`,
                [pedidos.map(p => p.id)]
            );

            // Cambios de ingredientes (quitar / agregar) de esos productos
            const cambios = detalles.length > 0 ? await query(
                `SELECT x.pedido_detalle_id, x.accion, i.nombre
                 FROM pedido_detalle_ingredientes x
                 JOIN ingredientes i ON i.id = x.ingrediente_id
                 WHERE x.pedido_detalle_id IN (?)`,
                [detalles.map(d => d.id)]
            ) : [];

            // Armamos cada producto con sus listas de "sin" y "con extra"
            detalles.forEach(d => {
                d.quitar = cambios.filter(c => c.pedido_detalle_id === d.id && c.accion === 'quitar').map(c => c.nombre);
                d.agregar = cambios.filter(c => c.pedido_detalle_id === d.id && c.accion === 'agregar').map(c => c.nombre);
            });

            // Y cada pedido con sus productos y los minutos que lleva esperando
            pedidos.forEach(p => {
                p.detalles = detalles.filter(d => d.pedido_id === p.id);
                p.minutos = Math.max(0, Math.floor((Date.now() - new Date(p.creado_en).getTime()) / 60000));
            });
        }

        res.render('cocina', { user: req.user, pedidos });
    } catch (error) {
        console.log(error);
        res.status(500).send('Error en el servidor');
    }
};

// pasa el pedido al siguiente estado
exports.avanzar = async (req, res) => {
    try {
        const id = Number(req.params.id);

        if (req.body.accion === 'preparar') {
            // Solo avanza si el pedido está Pendiente (evita saltarse pasos o repetir clics)
            await query(
                'UPDATE pedidos SET estado_id = ? WHERE id = ? AND estado_id = ?',
                [EN_PREPARACION, id, PENDIENTE]
            );
        } else if (req.body.accion === 'entregar') {
            // Solo si está En preparación; además guarda la hora de entrega
            await query(
                'UPDATE pedidos SET estado_id = ?, entregado_en = NOW() WHERE id = ? AND estado_id = ?',
                [ENTREGADO, id, EN_PREPARACION]
            );
        }

        res.redirect('/cocina');
    } catch (error) {
        console.log(error);
        res.status(500).send('Error en el servidor');
    }
};