const conexion = require('../Database/DB.js');
const { promisify } = require('util');
const query = promisify(conexion.query).bind(conexion);
const getConnection = promisify(conexion.getConnection).bind(conexion);
const { sesionDelCajero, detallesDe, pedidosDeMesa, dibujarTicket, SIN_PAGAR } = require('./pedidosController').helpers;
const redondear = n => Math.round(n * 100) / 100;

//lista las cuentas abiertas de MI caja
exports.pantalla = async (req, res) => {
    try {
        const sesion = await sesionDelCajero(req.user.id);
        if (!sesion) {
            return res.redirect('/panel?error=' + encodeURIComponent('Abre tu caja antes de cobrar'));
        }

        // Pedidos de esta sesión que no están cancelados ni pagados
        const pedidos = await query(
            `SELECT p.id, p.nombre_cliente, p.mesa_id, m.numero AS mesa, e.nombre AS estado
             FROM pedidos p
             LEFT JOIN mesas m ON m.id = p.mesa_id
             JOIN estados_pedido e ON e.id = p.estado_id
             WHERE p.sesion_caja_id = ? AND p.estado_id <> 4 AND ${SIN_PAGAR}
             ORDER BY p.id`,
            [sesion.id]
        );

        // Total de cada pedido
        const detalles = pedidos.length > 0 ? await detallesDe(pedidos.map(p => p.id)) : [];
        pedidos.forEach(p => {
            p.total = redondear(detalles.filter(d => d.pedido_id === p.id).reduce((s, d) => s + d.subtotal, 0));
        });

        // Armamos las cuentas: todos los pedidos de una mesa van juntos;
        // cada pedido "para llevar" (sin mesa) es su propia cuenta
        const cuentas = [];
        pedidos.forEach(p => {
            let cuenta = p.mesa_id ? cuentas.find(c => c.mesaId === p.mesa_id) : null;
            if (!cuenta) {
                cuenta = p.mesa_id
                    ? { mesaId: p.mesa_id, pedidoId: null, titulo: 'Mesa ' + p.mesa, pedidos: [], total: 0 }
                    : { mesaId: null, pedidoId: p.id, titulo: 'Para llevar · ' + p.nombre_cliente, pedidos: [], total: 0 };
                cuentas.push(cuenta);
            }
            cuenta.pedidos.push(p);
            cuenta.total = redondear(cuenta.total + p.total);
        });

        const metodos = await query('SELECT id, nombre FROM metodos_pago ORDER BY id');

        // Datos del último cobro (vienen en la URL después de cobrar)
        let ok = null;
        const idsPagados = String(req.query.pagados || '').split(',').map(Number).filter(n => Number.isInteger(n) && n > 0);
        if (idsPagados.length > 0) {
            ok = {
                ids: idsPagados.join(','),
                total: Number(req.query.total) || 0,
                cambio: req.query.cambio !== undefined ? Number(req.query.cambio) || 0 : null
            };
        }

               res.render('cobrar', { user: req.user, cuentas, metodos, ok, error: req.query.error || null, mensaje: req.query.msg || null });
    } catch (error) {
        console.log(error);
        res.status(500).send('Error en el servidor');
    }
};

//cobra una cuenta completa (una mesa o un pedido para llevar)
// el total se calcula aquí con los datos de la base, no se confía en lo que manda el navegador.
exports.cobrar = async (req, res) => {
    let cn = null;
    let q = null;
    const volver = msg => res.redirect('/cobrar?error=' + encodeURIComponent(msg));

    try {
        const sesion = await sesionDelCajero(req.user.id);
        if (!sesion) return volver('Abre tu caja antes de cobrar');

        const metodo = await query('SELECT id, nombre FROM metodos_pago WHERE id = ?', [Number(req.body.metodo_pago_id)]);
        if (metodo.length === 0) return volver('Elige un método de pago');

        // Qué pedidos se van a cobrar
        let pedidos;
        if (req.body.mesa_id) {
            pedidos = await pedidosDeMesa(Number(req.body.mesa_id), sesion.id);
        } else {
            pedidos = await query(
                `SELECT p.id, p.nombre_cliente
                 FROM pedidos p
                 WHERE p.id = ? AND p.mesa_id IS NULL AND p.sesion_caja_id = ?
                   AND p.estado_id <> 4 AND ${SIN_PAGAR}`,
                [Number(req.body.pedido_id), sesion.id]
            );
        }
        if (pedidos.length === 0) return volver('Esa cuenta ya no tiene pedidos por cobrar');

        // Total de cada pedido y total de la cuenta
        const ids = pedidos.map(p => p.id);
        const detalles = await detallesDe(ids);
        const totales = {};
        ids.forEach(id => {
            totales[id] = redondear(detalles.filter(d => d.pedido_id === id).reduce((s, d) => s + d.subtotal, 0));
        });
        const total = redondear(ids.reduce((s, id) => s + totales[id], 0));

        // En efectivo: lo recibido debe alcanzar y se calcula el cambio
        let cambio = null;
        if (metodo[0].nombre === 'Efectivo') {
            const recibido = Number(req.body.recibido);
            if (isNaN(recibido) || redondear(recibido) < total) {
                return volver('El efectivo recibido no alcanza para pagar $' + total.toFixed(2));
            }
            cambio = redondear(recibido - total);
        }

        const tipo = await query("SELECT id FROM tipos_movimiento WHERE nombre = 'Venta'");
        if (tipo.length === 0) return volver('Falta el tipo de movimiento "Venta" en la base de datos');

        // Guardamos en una transacción: se cobran todos los pedidos o ninguno
        cn = await getConnection();
        q = promisify(cn.query).bind(cn);
        await q('START TRANSACTION');

        // Bloqueamos los pedidos y revisamos que nadie los haya cobrado hace un instante (doble clic)
        await q('SELECT id FROM pedidos WHERE id IN (?) FOR UPDATE', [ids]);
        const yaCobrados = await q(
            'SELECT COUNT(*) AS n FROM movimientos_caja WHERE tipo_movimiento_id = ? AND pedido_id IN (?)',
            [tipo[0].id, ids]
        );
        if (yaCobrados[0].n > 0) {
            await q('ROLLBACK');
            return volver('Esa cuenta ya fue cobrada');
        }

        // Un movimiento de Venta por cada pedido, con el método de pago
        for (const id of ids) {
            await q(
                `INSERT INTO movimientos_caja
                   (sesion_caja_id, tipo_movimiento_id, metodo_pago_id, monto, descripcion, pedido_id)
                 VALUES (?, ?, ?, ?, ?, ?)`,
                [sesion.id, tipo[0].id, metodo[0].id, totales[id], 'Cobro del pedido #' + id, id]
            );
        }
        await q('COMMIT');

        res.redirect('/cobrar?pagados=' + ids.join(',') + '&total=' + total.toFixed(2)
            + (cambio !== null ? '&cambio=' + cambio.toFixed(2) : ''));
    } catch (error) {
        if (q) { try { await q('ROLLBACK'); } catch (e) { /* nada */ } }
        console.log(error);
        if (!res.headersSent) volver('Error en el servidor');
    } finally {
        if (cn) cn.release();
    }
};

//ticket PAGADO de una cuenta ya cobrada
exports.ticket = async (req, res) => {
    try {
        const ids = [...new Set(String(req.query.pedidos || '').split(',').map(Number).filter(n => Number.isInteger(n) && n > 0))];
        if (ids.length === 0 || ids.length > 50) return res.status(400).send('Faltan pedidos');

        // Solo pedidos de MIS cajas y que ya tengan su cobro
        const pedidos = await query(
            `SELECT p.id, p.nombre_cliente, m.numero AS mesa, c.nombre AS caja, u.name AS cajero,
                    mc.creado_en AS pagado_en, mp.nombre AS metodo
             FROM pedidos p
             JOIN sesiones_caja s ON s.id = p.sesion_caja_id
             JOIN cajas c ON c.id = s.caja_id
             JOIN users u ON u.id = s.user_id
             LEFT JOIN mesas m ON m.id = p.mesa_id
             JOIN movimientos_caja mc ON mc.pedido_id = p.id
             JOIN tipos_movimiento tm ON tm.id = mc.tipo_movimiento_id AND tm.nombre = 'Venta'
             JOIN metodos_pago mp ON mp.id = mc.metodo_pago_id
             WHERE p.id IN (?) AND s.user_id = ?
             ORDER BY p.id`,
            [ids, req.user.id]
        );
        if (pedidos.length !== ids.length) return res.status(404).send('No se encontró el cobro');

        const detalles = await detallesDe(ids);
        const grupos = pedidos.map(p => ({
            titulo: 'Pedido #' + p.id + ' · ' + p.nombre_cliente,
            detalles: detalles.filter(d => d.pedido_id === p.id)
        }));
        const total = detalles.reduce((s, d) => s + d.subtotal, 0);

        const primero = pedidos[0];
        const fecha = new Date(primero.pagado_en).toLocaleString('es-MX', {
            day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit'
        });

        dibujarTicket(res, {
            archivo: 'cobro-' + ids.join('-'),
            caja: primero.caja,
            datos: [
                [primero.mesa ? 'Cuenta · Mesa ' + primero.mesa : 'Pedido #' + primero.id, 11, true],
                ['Pagado: ' + fecha, 8.5, false],
                ['Método de pago: ' + primero.metodo, 8.5, false],
                ['Atendió: ' + primero.cajero, 8.5, false],
                ['*** PAGADO ***', 10, true]
            ],
            grupos,
            total
        });
    } catch (error) {
        console.log(error);
        if (!res.headersSent) res.status(500).send('Error al generar el ticket');
    }
};

// cancela un pedido que todavía no se paga
exports.cancelar = async (req, res) => {
    try {
        const sesion = await sesionDelCajero(req.user.id);
        if (!sesion) return res.redirect('/cobrar?error=' + encodeURIComponent('Abre tu caja primero'));

        // Solo pedidos de MI sesión, sin pagar y no cancelados (estado 4 = Cancelado)
        const r = await query(
            `UPDATE pedidos p SET p.estado_id = 4
             WHERE p.id = ? AND p.sesion_caja_id = ? AND p.estado_id <> 4 AND ${SIN_PAGAR}`,
            [Number(req.params.id), sesion.id]
        );
        if (r.affectedRows === 0) {
            return res.redirect('/cobrar?error=' + encodeURIComponent('No se pudo cancelar ese pedido'));
        }
        res.redirect('/cobrar?msg=' + encodeURIComponent('Pedido #' + Number(req.params.id) + ' cancelado'));
    } catch (error) {
        console.log(error);
        res.status(500).send('Error en el servidor');
    }
};