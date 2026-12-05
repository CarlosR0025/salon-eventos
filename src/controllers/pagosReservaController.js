const conexion = require('../Database/DB.js');
const { promisify } = require('util');
const query = promisify(conexion.query).bind(conexion);
const getConnection = promisify(conexion.getConnection).bind(conexion);
const { tieneAcceso } = require('./reservasController').helpers;
const { sesionDelCajero, dibujarTicket } = require('./pedidosController').helpers;

const redondear = n => Math.round(n * 100) / 100;
const money = n => '$' + Number(n).toFixed(2);

// Totales de una reserva: renta + comida (sin cancelar), lo pagado y el saldo.

async function calcularTotales(q, id) {
    const filas = await q('SELECT id, monto_renta, estado_reserva_id FROM reservas_salon WHERE id = ?', [id]);
    if (filas.length === 0) return null;

    const comida = await q(
        'SELECT COALESCE(SUM(cantidad * precio_unitario), 0) AS t FROM reserva_salon_detalles WHERE reserva_salon_id = ? AND estado_id <> 4',
        [id]
    );
    // Lo pagado = ventas de esta reserva menos las devoluciones
    const mov = await q(
        `SELECT tm.nombre AS tipo, COALESCE(SUM(mc.monto), 0) AS t
         FROM movimientos_caja mc
         JOIN tipos_movimiento tm ON tm.id = mc.tipo_movimiento_id
         WHERE mc.reserva_salon_id = ? AND tm.nombre IN ('Venta', 'Devolución')
         GROUP BY tm.nombre`,
        [id]
    );
    const suma = nombre => { const f = mov.find(m => m.tipo === nombre); return f ? Number(f.t) : 0; };

    const renta = Number(filas[0].monto_renta);
    const totalComida = redondear(Number(comida[0].t));
    const total = redondear(renta + totalComida);
    const pagado = redondear(suma('Venta') - suma('Devolución'));
    return { reserva: filas[0], renta, comida: totalComida, total, pagado, saldo: redondear(total - pagado) };
}

//pantalla de pagos de una reserva
exports.pagina = async (req, res) => {
    try {
        if (!(await tieneAcceso(req, res))) return;
        const id = Number(req.params.id);
        if (!Number.isInteger(id)) return res.status(404).send('Reserva no encontrada');

        const totales = await calcularTotales(query, id);
        if (!totales) return res.status(404).send('Reserva no encontrada');

        const datos = await query(
            `SELECT r.id, DATE_FORMAT(r.fecha_evento, '%Y-%m-%d') AS fecha,
                    TIME_FORMAT(r.hora_inicio, '%H:%i') AS inicio, TIME_FORMAT(r.hora_fin, '%H:%i') AS fin,
                    r.estado_reserva_id, e.nombre AS estado, s.nombre AS salon,
                    c.nombre AS cliente, c.telefono
             FROM reservas_salon r
             JOIN salones s ON s.id = r.salon_id
             JOIN clientes c ON c.id = r.cliente_id
             JOIN estados_reserva e ON e.id = r.estado_reserva_id
             WHERE r.id = ?`,
            [id]
        );

        const pagos = await query(
            `SELECT mc.id, mc.monto, mc.creado_en, tm.nombre AS tipo, mp.nombre AS metodo, u.name AS cajero
             FROM movimientos_caja mc
             JOIN tipos_movimiento tm ON tm.id = mc.tipo_movimiento_id
             JOIN metodos_pago mp ON mp.id = mc.metodo_pago_id
             JOIN sesiones_caja s ON s.id = mc.sesion_caja_id
             JOIN users u ON u.id = s.user_id
             WHERE mc.reserva_salon_id = ? AND tm.nombre IN ('Venta', 'Devolución')
             ORDER BY mc.id`,
            [id]
        );
        const metodos = await query('SELECT id, nombre FROM metodos_pago ORDER BY id');

        // Solo un cajero con la caja de Salón de fiestas abierta puede registrar pagos
        let puedeCobrar = false;
        if (req.user.role === 'cajero') {
            const sesion = await sesionDelCajero(req.user.id);
            puedeCobrar = !!sesion && sesion.caja === 'Salón de fiestas';
        }

        res.render('reserva_pagos', {
            user: req.user,
            reserva: datos[0],
            totales, pagos, metodos, puedeCobrar,
            ok: Number(req.query.pagado) || null,
            cambio: req.query.cambio !== undefined ? Number(req.query.cambio) || 0 : null,
            error: req.query.error || null
        });
    } catch (error) {
        console.log(error);
        res.status(500).send('Error en el servidor');
    }
};

//registra un pago (total o parcial) de la reserva
exports.pagar = async (req, res) => {
    let cn = null;
    let q = null;
    const id = Number(req.params.id);
    const volver = msg => res.redirect('/reservas/' + id + '/pagos?error=' + encodeURIComponent(msg));

    try {
        if (!(await tieneAcceso(req, res))) return;
        if (!Number.isInteger(id)) return res.status(404).send('Reserva no encontrada');

        if (req.user.role !== 'cajero') {
            return volver('Los pagos los registra el cajero de Salón de fiestas con su caja abierta');
        }
        const sesion = await sesionDelCajero(req.user.id);
        if (!sesion || sesion.caja !== 'Salón de fiestas') {
            return volver('Abre tu caja de Salón de fiestas para registrar pagos');
        }

        const metodo = await query('SELECT id, nombre FROM metodos_pago WHERE id = ?', [Number(req.body.metodo_pago_id)]);
        if (metodo.length === 0) return volver('Elige un método de pago');

        const monto = redondear(Number(req.body.monto));
        if (!(monto > 0)) return volver('Escribe un monto mayor a 0');

        const tipo = await query("SELECT id FROM tipos_movimiento WHERE nombre = 'Venta'");
        if (tipo.length === 0) return volver('Falta el tipo de movimiento "Venta" en la base de datos');

        // Todo dentro de una transacción; bloqueamos la reserva para que dos pagos a la vez no la sobrepasen
        cn = await getConnection();
        q = promisify(cn.query).bind(cn);
        await q('START TRANSACTION');
        await q('SELECT id FROM reservas_salon WHERE id = ? FOR UPDATE', [id]);

        const t = await calcularTotales(q, id);
        if (!t) { await q('ROLLBACK'); return res.status(404).send('Reserva no encontrada'); }
        if (![1, 2].includes(t.reserva.estado_reserva_id)) {
            await q('ROLLBACK');
            return volver('Esta reserva no está activa: no se pueden registrar pagos');
        }
        if (monto > t.saldo) {
            await q('ROLLBACK');
            return volver('El monto no puede ser mayor al saldo pendiente (' + money(t.saldo) + ')');
        }

        // En efectivo: lo recibido debe alcanzar y se calcula el cambio
        let cambio = null;
        if (metodo[0].nombre === 'Efectivo') {
            const recibido = Number(req.body.recibido);
            if (isNaN(recibido) || redondear(recibido) < monto) {
                await q('ROLLBACK');
                return volver('El efectivo recibido no alcanza para pagar ' + money(monto));
            }
            cambio = redondear(recibido - monto);
        }

        const mov = await q(
            `INSERT INTO movimientos_caja
               (sesion_caja_id, tipo_movimiento_id, metodo_pago_id, monto, descripcion, reserva_salon_id)
             VALUES (?, ?, ?, ?, ?, ?)`,
            [sesion.id, tipo[0].id, metodo[0].id, monto, 'Pago de renta de salón · reserva #' + id, id]
        );
        await q('COMMIT');

        res.redirect('/reservas/' + id + '/pagos?pagado=' + mov.insertId
            + (cambio !== null ? '&cambio=' + cambio.toFixed(2) : ''));
    } catch (error) {
        if (q) { try { await q('ROLLBACK'); } catch (e) { /* nada */ } }
        console.log(error);
        if (!res.headersSent) res.status(500).send('Error en el servidor');
    } finally {
        if (cn) cn.release();
    }
};

//recibo en PDF de un pago
exports.recibo = async (req, res) => {
    try {
        if (!(await tieneAcceso(req, res))) return;
        const id = Number(req.params.id);
        const movId = Number(req.params.movId);
        if (!Number.isInteger(id) || !Number.isInteger(movId)) return res.status(404).send('Recibo no encontrado');

        const filas = await query(
            `SELECT mc.id, mc.monto, mc.creado_en, mp.nombre AS metodo, u.name AS cajero, caj.nombre AS caja,
                    DATE_FORMAT(r.fecha_evento, '%d/%m/%Y') AS fecha_evento, s.nombre AS salon, c.nombre AS cliente
             FROM movimientos_caja mc
             JOIN tipos_movimiento tm ON tm.id = mc.tipo_movimiento_id AND tm.nombre = 'Venta'
             JOIN metodos_pago mp ON mp.id = mc.metodo_pago_id
             JOIN sesiones_caja ses ON ses.id = mc.sesion_caja_id
             JOIN users u ON u.id = ses.user_id
             JOIN cajas caj ON caj.id = ses.caja_id
             JOIN reservas_salon r ON r.id = mc.reserva_salon_id
             JOIN salones s ON s.id = r.salon_id
             JOIN clientes c ON c.id = r.cliente_id
             WHERE mc.id = ? AND mc.reserva_salon_id = ?`,
            [movId, id]
        );
        if (filas.length === 0) return res.status(404).send('Recibo no encontrado');
        const f = filas[0];
        const monto = Number(f.monto);

        // Saldo que quedaba después de este pago
        const totales = await calcularTotales(query, id);
        const hasta = await query(
            `SELECT COALESCE(SUM(CASE WHEN tm.nombre = 'Venta' THEN mc.monto ELSE -mc.monto END), 0) AS t
             FROM movimientos_caja mc
             JOIN tipos_movimiento tm ON tm.id = mc.tipo_movimiento_id
             WHERE mc.reserva_salon_id = ? AND tm.nombre IN ('Venta', 'Devolución') AND mc.id <= ?`,
            [id, movId]
        );
        const saldo = redondear(totales.total - Number(hasta[0].t));

        const fecha = new Date(f.creado_en).toLocaleString('es-MX', {
            day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit'
        });

        dibujarTicket(res, {
            archivo: 'recibo-reserva-' + id + '-' + movId,
            caja: f.caja,
            datos: [
                ['Recibo de pago · Reserva #' + id, 11, true],
                ['Fecha: ' + fecha, 8.5, false],
                ['Responsable de la renta: ' + f.cliente, 8.5, false],
                ['Salón: ' + f.salon, 8.5, false],
                ['Fecha del evento: ' + f.fecha_evento, 8.5, false],
                ['Método de pago: ' + f.metodo, 8.5, false],
                ['Saldo pendiente: ' + money(saldo), 8.5, false],
                ['Atendió: ' + f.cajero, 8.5, false]
            ],
            grupos: [{
                titulo: null,
                detalles: [{ cantidad: 1, producto: 'Pago de renta de salón', precio_unitario: monto, subtotal: monto, cambios: [] }]
            }],
            total: monto
        });
    } catch (error) {
        console.log(error);
        if (!res.headersSent) res.status(500).send('Error al generar el recibo');
    }
};