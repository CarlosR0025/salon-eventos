const conexion = require('../Database/DB.js');
const { promisify } = require('util');
const query = promisify(conexion.query).bind(conexion);
const getConnection = promisify(conexion.getConnection).bind(conexion);
const { tieneAcceso, aFecha } = require('./rentasInflableController').helpers;
const { sesionDelCajero, dibujarTicket } = require('./pedidosController').helpers;
const { CUOTA_GARANTIA_INFLABLE } = require('../utils/contratoInflable');

const redondear = n => Math.round(n * 100) / 100;
const money = n => '$' + Number(n).toFixed(2);
const texto = v => String(v || '').trim();

const { puedeResolver } = require('../utils/garantias');
const { enviarVencidos } = require('../utils/limpieza');

// Sesión de caja abierta de un cajero de "Inflables" (null si no es el caso)
async function sesionInflables(req) {
    if (req.user.role !== 'cajero') return null;
    const s = await sesionDelCajero(req.user.id);
    return s && s.caja === 'Inflables' ? s : null;
}

// Total de la renta, lo pagado (ventas menos devoluciones) y el saldo.

async function calcularTotales(q, id) {
    const filas = await q('SELECT id, monto, estado_reserva_id FROM rentas_inflable WHERE id = ?', [id]);
    if (filas.length === 0) return null;

    const mov = await q(
        `SELECT tm.nombre AS tipo, COALESCE(SUM(mc.monto), 0) AS t
         FROM movimientos_caja mc
         JOIN tipos_movimiento tm ON tm.id = mc.tipo_movimiento_id
         WHERE mc.renta_inflable_id = ? AND tm.nombre IN ('Venta', 'Devolución')
         GROUP BY tm.nombre`,
        [id]
    );
    const suma = nombre => { const f = mov.find(m => m.tipo === nombre); return f ? Number(f.t) : 0; };

    const total = Number(filas[0].monto);
    const pagado = redondear(suma('Venta') - suma('Devolución'));
    return { renta: filas[0], total, pagado, saldo: redondear(total - pagado) };
}

// pagos y garantía de una renta
exports.pagina = async (req, res) => {
    try {
        if (!(await tieneAcceso(req, res))) return;
        const id = Number(req.params.id);
        if (!Number.isInteger(id)) return res.status(404).send('Renta no encontrada');

        const totales = await calcularTotales(query, id);
        if (!totales) return res.status(404).send('Renta no encontrada');

        const datos = await query(
            `SELECT ri.id, DATE_FORMAT(ri.fecha_renta, '%Y-%m-%d') AS fecha, ri.direccion_entrega, ri.monto,
                    ri.garantia_id, ri.estado_reserva_id, e.nombre AS estado,
                                        i.nombre AS inflable, i.estado_id AS inflable_estado, c.nombre AS cliente, c.telefono
             FROM rentas_inflable ri
             JOIN inflables i ON i.id = ri.inflable_id
             JOIN clientes c ON c.id = ri.cliente_id
             JOIN estados_reserva e ON e.id = ri.estado_reserva_id
             WHERE ri.id = ?`,
            [id]
        );
        const renta = datos[0];

        const pagos = await query(
            `SELECT mc.id, mc.monto, mc.creado_en, tm.nombre AS tipo, mp.nombre AS metodo, u.name AS cajero
             FROM movimientos_caja mc
             JOIN tipos_movimiento tm ON tm.id = mc.tipo_movimiento_id
             JOIN metodos_pago mp ON mp.id = mc.metodo_pago_id
             JOIN sesiones_caja s ON s.id = mc.sesion_caja_id
             JOIN users u ON u.id = s.user_id
             WHERE mc.renta_inflable_id = ? AND tm.nombre IN ('Venta', 'Devolución')
             ORDER BY mc.id`,
            [id]
        );

        let garantia = null;
        let movsGarantia = [];
        if (renta.garantia_id) {
            const g = await query(
                `SELECT g.id, g.monto, g.estado_garantia_id, eg.nombre AS estado,
                        g.observaciones, g.creada_en, g.resuelta_en
                 FROM garantias g JOIN estados_garantia eg ON eg.id = g.estado_garantia_id
                 WHERE g.id = ?`,
                [renta.garantia_id]
            );
            garantia = g[0] || null;
            movsGarantia = await query(
                `SELECT mc.id, mc.monto, mc.creado_en, tm.nombre AS tipo, mp.nombre AS metodo
                 FROM movimientos_caja mc
                 JOIN tipos_movimiento tm ON tm.id = mc.tipo_movimiento_id
                 JOIN metodos_pago mp ON mp.id = mc.metodo_pago_id
                 WHERE mc.garantia_id = ?
                 ORDER BY mc.id`,
                [renta.garantia_id]
            );
        }

        const metodos = await query('SELECT id, nombre FROM metodos_pago ORDER BY id');
        const sesion = await sesionInflables(req);

        res.render('renta_pagos', {
            user: req.user,
            renta, totales, pagos, garantia, movsGarantia, metodos,
            cuota: CUOTA_GARANTIA_INFLABLE,
            puedeCobrar: !!sesion,
            esDespues: renta.fecha <= aFecha(new Date()),  
            ok: Number(req.query.pagado) || null,
            mensaje: req.query.msg || null,
            cambio: req.query.cambio !== undefined ? Number(req.query.cambio) || 0 : null,
            error: req.query.error || null
        });
    } catch (error) {
        console.log(error);
        res.status(500).send('Error en el servidor');
    }
};

//registra un pago (total o parcial)

exports.pagar = async (req, res) => {
    let cn = null;
    let q = null;
    const id = Number(req.params.id);
    const volver = msg => res.redirect('/rentas-inflables/' + id + '/pagos?error=' + encodeURIComponent(msg));

    try {
        if (!(await tieneAcceso(req, res))) return;
        if (!Number.isInteger(id)) return res.status(404).send('Renta no encontrada');

        const sesion = await sesionInflables(req);
        if (!sesion) return volver('Los pagos los registra el cajero de Inflables con su caja abierta');

        const metodo = await query('SELECT id, nombre FROM metodos_pago WHERE id = ?', [Number(req.body.metodo_pago_id)]);
        if (metodo.length === 0) return volver('Elige un método de pago');

        const monto = redondear(Number(req.body.monto));
        if (!(monto > 0)) return volver('Escribe un monto mayor a 0');

        const tipo = await query("SELECT id FROM tipos_movimiento WHERE nombre = 'Venta'");
        if (tipo.length === 0) return volver('Falta el tipo de movimiento "Venta" en la base de datos');

        try { await enviarVencidos(); } catch (e) { console.log('Limpieza automática:', e.message); }
                try { await enviarVencidos(); } catch (e) { console.log('Limpieza automática:', e.message); }
                
        // Transacción: se bloquea la renta para que dos pagos a la vez no la sobrepasen
        cn = await getConnection();
        q = promisify(cn.query).bind(cn);
        await q('START TRANSACTION');
        await q('SELECT id FROM rentas_inflable WHERE id = ? FOR UPDATE', [id]);

        const t = await calcularTotales(q, id);
        if (!t) { await q('ROLLBACK'); return res.status(404).send('Renta no encontrada'); }
        if (![1, 2].includes(t.renta.estado_reserva_id)) {
            await q('ROLLBACK');
            return volver('Esta renta no está activa: no se pueden registrar pagos');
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
               (sesion_caja_id, tipo_movimiento_id, metodo_pago_id, monto, descripcion, renta_inflable_id)
             VALUES (?, ?, ?, ?, ?, ?)`,
            [sesion.id, tipo[0].id, metodo[0].id, monto, 'Pago de renta de inflable · renta #' + id, id]
        );
        await q('COMMIT');

        res.redirect('/rentas-inflables/' + id + '/pagos?pagado=' + mov.insertId
            + (cambio !== null ? '&cambio=' + cambio.toFixed(2) : ''));
    } catch (error) {
        if (q) { try { await q('ROLLBACK'); } catch (e) { /* nada */ } }
        console.log(error);
        if (!res.headersSent) res.status(500).send('Error en el servidor');
    } finally {
        if (cn) cn.release();
    }
};

// recibo en PDF de un pago
exports.recibo = async (req, res) => {
    try {
        if (!(await tieneAcceso(req, res))) return;
        const id = Number(req.params.id);
        const movId = Number(req.params.movId);
        if (!Number.isInteger(id) || !Number.isInteger(movId)) return res.status(404).send('Recibo no encontrado');

        const filas = await query(
            `SELECT mc.id, mc.monto, mc.creado_en, mp.nombre AS metodo, u.name AS cajero, caj.nombre AS caja,
                    DATE_FORMAT(ri.fecha_renta, '%d/%m/%Y') AS fecha_renta, ri.direccion_entrega,
                    i.nombre AS inflable, c.nombre AS cliente
             FROM movimientos_caja mc
             JOIN tipos_movimiento tm ON tm.id = mc.tipo_movimiento_id AND tm.nombre = 'Venta'
             JOIN metodos_pago mp ON mp.id = mc.metodo_pago_id
             JOIN sesiones_caja ses ON ses.id = mc.sesion_caja_id
             JOIN users u ON u.id = ses.user_id
             JOIN cajas caj ON caj.id = ses.caja_id
             JOIN rentas_inflable ri ON ri.id = mc.renta_inflable_id
             JOIN inflables i ON i.id = ri.inflable_id
             JOIN clientes c ON c.id = ri.cliente_id
             WHERE mc.id = ? AND mc.renta_inflable_id = ?`,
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
             WHERE mc.renta_inflable_id = ? AND tm.nombre IN ('Venta', 'Devolución') AND mc.id <= ?`,
            [id, movId]
        );
        const saldo = redondear(totales.total - Number(hasta[0].t));

        const fecha = new Date(f.creado_en).toLocaleString('es-MX', {
            day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit'
        });

        dibujarTicket(res, {
            archivo: 'recibo-renta-' + id + '-' + movId,
            caja: f.caja,
            datos: [
                ['Recibo de pago · Renta #' + id, 11, true],
                ['Fecha: ' + fecha, 8.5, false],
                ['Cliente: ' + f.cliente, 8.5, false],
                ['Inflable: ' + f.inflable, 8.5, false],
                ['Fecha de la renta: ' + f.fecha_renta, 8.5, false],
                ['Domicilio: ' + f.direccion_entrega, 8.5, false],
                ['Método de pago: ' + f.metodo, 8.5, false],
                ['Saldo pendiente: ' + money(saldo), 8.5, false],
                ['Atendió: ' + f.cajero, 8.5, false]
            ],
            grupos: [{
                titulo: null,
                detalles: [{ cantidad: 1, producto: 'Pago de renta de inflable', precio_unitario: monto, subtotal: monto, cambios: [] }]
            }],
            total: monto
        });
    } catch (error) {
        console.log(error);
        if (!res.headersSent) res.status(500).send('Error al generar el recibo');
    }
};

//el cajero recibe la cuota de garantía
exports.recibirGarantia = async (req, res) => {
    let cn = null;
    let q = null;
    const id = Number(req.params.id);
    const volver = msg => res.redirect('/rentas-inflables/' + id + '/pagos?error=' + encodeURIComponent(msg));

    try {
        if (!(await tieneAcceso(req, res))) return;
        if (!Number.isInteger(id)) return res.status(404).send('Renta no encontrada');

        const sesion = await sesionInflables(req);
        if (!sesion) return volver('La garantía la recibe el cajero de Inflables con su caja abierta');

        const metodo = await query('SELECT id, nombre FROM metodos_pago WHERE id = ?', [Number(req.body.metodo_pago_id)]);
        if (metodo.length === 0) return volver('Elige un método de pago');

        const tipo = await query("SELECT id FROM tipos_movimiento WHERE nombre = 'Garantía recibida'");
        if (tipo.length === 0) return volver('Falta el tipo de movimiento "Garantía recibida" en la base de datos');

        let cambio = null;
        if (metodo[0].nombre === 'Efectivo') {
            const recibido = Number(req.body.recibido);
            if (isNaN(recibido) || redondear(recibido) < CUOTA_GARANTIA_INFLABLE) {
                return volver('El efectivo recibido no alcanza para la garantía de ' + money(CUOTA_GARANTIA_INFLABLE));
            }
            cambio = redondear(recibido - CUOTA_GARANTIA_INFLABLE);
        }

        cn = await getConnection();
        q = promisify(cn.query).bind(cn);
        await q('START TRANSACTION');

        // Bloqueamos la renta para que no se registren dos garantías a la vez
        const filas = await q('SELECT id, estado_reserva_id, garantia_id FROM rentas_inflable WHERE id = ? FOR UPDATE', [id]);
        if (filas.length === 0) { await q('ROLLBACK'); return res.status(404).send('Renta no encontrada'); }
        if (![1, 2].includes(filas[0].estado_reserva_id)) {
            await q('ROLLBACK');
            return volver('Esta renta no está activa: no se puede recibir garantía');
        }
        if (filas[0].garantia_id) {
            await q('ROLLBACK');
            return volver('Esta renta ya tiene una garantía registrada');
        }

        // estado_garantia_id queda en 1 (Pendiente) por defecto
        const garantia = await q('INSERT INTO garantias (monto) VALUES (?)', [CUOTA_GARANTIA_INFLABLE]);
        await q('UPDATE rentas_inflable SET garantia_id = ? WHERE id = ?', [garantia.insertId, id]);
        await q(
            `INSERT INTO movimientos_caja
               (sesion_caja_id, tipo_movimiento_id, metodo_pago_id, monto, descripcion, renta_inflable_id, garantia_id)
             VALUES (?, ?, ?, ?, ?, ?, ?)`,
            [sesion.id, tipo[0].id, metodo[0].id, CUOTA_GARANTIA_INFLABLE, 'Garantía de la renta de inflable #' + id, id, garantia.insertId]
        );
        await q('COMMIT');

        res.redirect('/rentas-inflables/' + id + '/pagos?msg=' + encodeURIComponent('Garantía recibida')
            + (cambio !== null ? '&cambio=' + cambio.toFixed(2) : ''));
    } catch (error) {
        if (q) { try { await q('ROLLBACK'); } catch (e) { /* nada */ } }
        console.log(error);
        if (!res.headersSent) res.status(500).send('Error en el servidor');
    } finally {
        if (cn) cn.release();
    }
};

//se devuelve o se retiene la garantía, con observaciones
exports.resolverGarantia = async (req, res) => {
    let cn = null;
    let q = null;
    const id = Number(req.params.id);
    const volver = msg => res.redirect('/rentas-inflables/' + id + '/pagos?error=' + encodeURIComponent(msg));

    try {
        if (!(await tieneAcceso(req, res))) return;
        if (!Number.isInteger(id)) return res.status(404).send('Renta no encontrada');

        const decision = req.body.decision;
        const observaciones = texto(req.body.observaciones);
        if (!['devolver', 'retener'].includes(decision)) return volver('Elige si la garantía se devuelve o se retiene');
        if (observaciones.length < 5 || observaciones.length > 255) {
            return volver('Describe en qué estado se entregó el inflable (mínimo 5 caracteres)');
        }

        // Devolver = sale dinero de una caja: solo el cajero de Inflables con su caja abierta
        let sesion = null;
        let tipo = null;
        if (decision === 'devolver') {
            sesion = await sesionInflables(req);
            if (!sesion) {
                return volver('La devolución sale de la caja: la registra el cajero de Inflables con su caja abierta');
            }
            const t = await query("SELECT id FROM tipos_movimiento WHERE nombre = 'Devolución de garantía'");
            if (t.length === 0) return volver('Falta el tipo de movimiento "Devolución de garantía" en la base de datos');
            tipo = t[0].id;
        }

        cn = await getConnection();
        q = promisify(cn.query).bind(cn);
        await q('START TRANSACTION');

        const filas = await q(
            `SELECT id, DATE_FORMAT(fecha_renta, '%Y-%m-%d') AS fecha, garantia_id
             FROM rentas_inflable WHERE id = ? FOR UPDATE`,
            [id]
        );
        if (filas.length === 0) { await q('ROLLBACK'); return res.status(404).send('Renta no encontrada'); }
        if (!filas[0].garantia_id) { await q('ROLLBACK'); return volver('Esta renta no tiene garantía registrada'); }
        if (filas[0].fecha > aFecha(new Date())) {
            await q('ROLLBACK');
            return volver('La garantía se resuelve cuando ya llegó la fecha de la renta (' + filas[0].fecha.split('-').reverse().join('/') + ')');
        }

        const g = await q('SELECT id, monto, estado_garantia_id FROM garantias WHERE id = ? FOR UPDATE', [filas[0].garantia_id]);
        if (g[0].estado_garantia_id !== 1) { await q('ROLLBACK'); return volver('Esta garantía ya fue resuelta'); }
        const puede = await puedeResolver(q, 'renta', id);
        if (!puede.ok) { await q('ROLLBACK'); return volver(puede.motivo); }
        
        if (decision === 'devolver') {
            // Se devuelve por el MISMO método con el que se recibió
            const original = await q(
                `SELECT mc.metodo_pago_id
                 FROM movimientos_caja mc
                 JOIN tipos_movimiento tm ON tm.id = mc.tipo_movimiento_id
                 WHERE mc.garantia_id = ? AND tm.nombre = 'Garantía recibida'
                 LIMIT 1`,
                [g[0].id]
            );
            if (original.length === 0) { await q('ROLLBACK'); return volver('No se encontró el método con el que se recibió la garantía'); }

            await q(
                `INSERT INTO movimientos_caja
                   (sesion_caja_id, tipo_movimiento_id, metodo_pago_id, monto, descripcion, renta_inflable_id, garantia_id)
                 VALUES (?, ?, ?, ?, ?, ?, ?)`,
                [sesion.id, tipo, original[0].metodo_pago_id, Number(g[0].monto),
                 'Devolución de la garantía de la renta de inflable #' + id, id, g[0].id]
            );
            await q('UPDATE garantias SET estado_garantia_id = 2, observaciones = ?, resuelta_en = NOW() WHERE id = ?',
                [observaciones, g[0].id]);
        } else {
            // Retenida: el dinero ya está en la caja, solo se registra la decisión y su motivo
            await q('UPDATE garantias SET estado_garantia_id = 3, observaciones = ?, resuelta_en = NOW() WHERE id = ?',
                [observaciones, g[0].id]);
        }
        await q('COMMIT');

        res.redirect('/rentas-inflables/' + id + '/pagos?msg=' + encodeURIComponent(
            decision === 'devolver' ? 'Garantía devuelta' : 'Garantía retenida'));
    } catch (error) {
        if (q) { try { await q('ROLLBACK'); } catch (e) { /* nada */ } }
        console.log(error);
        if (!res.headersSent) res.status(500).send('Error en el servidor');
    } finally {
        if (cn) cn.release();
    }
};