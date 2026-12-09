const conexion = require('../Database/DB.js');
const { promisify } = require('util');
const query = promisify(conexion.query).bind(conexion);
const getConnection = promisify(conexion.getConnection).bind(conexion);
const { tieneAcceso, aFecha } = require('./reservasController').helpers;
const { sesionDelCajero } = require('./pedidosController').helpers;
const { puedeResolver } = require('../utils/garantias');
const { enviarVencidos } = require('../utils/limpieza');

// Cuota de garantía de todas las reservas de salón. Para cambiarla, cambia este número.
const CUOTA_GARANTIA = 500;

const redondear = n => Math.round(n * 100) / 100;
const money = n => '$' + Number(n).toFixed(2);
const texto = v => String(v || '').trim();

// Sesión de caja abierta de un cajero de "Salón de fiestas"
async function sesionSalon(req) {
    if (req.user.role !== 'cajero') return null;
    const s = await sesionDelCajero(req.user.id);
    return s && s.caja === 'Salón de fiestas' ? s : null;
}

// pantalla de la garantía de una reserva
exports.pagina = async (req, res) => {
    try {
        if (!(await tieneAcceso(req, res))) return;
        const id = Number(req.params.id);
        if (!Number.isInteger(id)) return res.status(404).send('Reserva no encontrada');

        const filas = await query(
            `SELECT r.id, DATE_FORMAT(r.fecha_evento, '%Y-%m-%d') AS fecha,
                    TIME_FORMAT(r.hora_inicio, '%H:%i') AS inicio, TIME_FORMAT(r.hora_fin, '%H:%i') AS fin,
                    r.estado_reserva_id, r.garantia_id, e.nombre AS estado,
                    s.nombre AS salon, c.nombre AS cliente, c.telefono
             FROM reservas_salon r
             JOIN salones s ON s.id = r.salon_id
             JOIN clientes c ON c.id = r.cliente_id
             JOIN estados_reserva e ON e.id = r.estado_reserva_id
             WHERE r.id = ?`,
            [id]
        );
        if (filas.length === 0) return res.status(404).send('Reserva no encontrada');
        const reserva = filas[0];

        let garantia = null;
        let movimientos = [];
        if (reserva.garantia_id) {
            const g = await query(
                `SELECT g.id, g.monto, g.estado_garantia_id, eg.nombre AS estado,
                        g.observaciones, g.creada_en, g.resuelta_en
                 FROM garantias g
                 JOIN estados_garantia eg ON eg.id = g.estado_garantia_id
                 WHERE g.id = ?`,
                [reserva.garantia_id]
            );
            garantia = g[0] || null;
            movimientos = await query(
                `SELECT mc.id, mc.monto, mc.creado_en, tm.nombre AS tipo, mp.nombre AS metodo
                 FROM movimientos_caja mc
                 JOIN tipos_movimiento tm ON tm.id = mc.tipo_movimiento_id
                 JOIN metodos_pago mp ON mp.id = mc.metodo_pago_id
                 WHERE mc.garantia_id = ?
                 ORDER BY mc.id`,
                [reserva.garantia_id]
            );
        }

        const metodos = await query('SELECT id, nombre FROM metodos_pago ORDER BY id');
        const sesion = await sesionSalon(req);

        res.render('reserva_garantia', {
            user: req.user,
            reserva, garantia, movimientos, metodos,
            cuota: CUOTA_GARANTIA,
            puedeCobrar: !!sesion,                          
            esDespues: reserva.fecha <= aFecha(new Date()), 
            mensaje: req.query.msg || null,
            cambio: req.query.cambio !== undefined ? Number(req.query.cambio) || 0 : null,
            error: req.query.error || null
        });
    } catch (error) {
        console.log(error);
        res.status(500).send('Error en el servidor');
    }
};

//el cajero recibe la cuota de garantía
exports.recibir = async (req, res) => {
    let cn = null;
    let q = null;
    const id = Number(req.params.id);
    const volver = msg => res.redirect('/reservas/' + id + '/garantia?error=' + encodeURIComponent(msg));

    try {
        if (!(await tieneAcceso(req, res))) return;
        if (!Number.isInteger(id)) return res.status(404).send('Reserva no encontrada');

        const sesion = await sesionSalon(req);
        if (!sesion) return volver('La garantía la recibe el cajero de Salón de fiestas con su caja abierta');

        const metodo = await query('SELECT id, nombre FROM metodos_pago WHERE id = ?', [Number(req.body.metodo_pago_id)]);
        if (metodo.length === 0) return volver('Elige un método de pago');

        const tipo = await query("SELECT id FROM tipos_movimiento WHERE nombre = 'Garantía recibida'");
        if (tipo.length === 0) return volver('Falta el tipo de movimiento "Garantía recibida" en la base de datos');

        // En efectivo: lo recibido debe alcanzar y se calcula el cambio
        let cambio = null;
        if (metodo[0].nombre === 'Efectivo') {
            const recibido = Number(req.body.recibido);
            if (isNaN(recibido) || redondear(recibido) < CUOTA_GARANTIA) {
                return volver('El efectivo recibido no alcanza para la garantía de ' + money(CUOTA_GARANTIA));
            }
            cambio = redondear(recibido - CUOTA_GARANTIA);
        }

        cn = await getConnection();
        q = promisify(cn.query).bind(cn);
        await q('START TRANSACTION');

        // Bloqueamos la reserva para que no se registren dos garantías a la vez
        const filas = await q('SELECT id, estado_reserva_id, garantia_id FROM reservas_salon WHERE id = ? FOR UPDATE', [id]);
        if (filas.length === 0) { await q('ROLLBACK'); return res.status(404).send('Reserva no encontrada'); }
        if (![1, 2].includes(filas[0].estado_reserva_id)) {
            await q('ROLLBACK');
            return volver('Esta reserva no está activa: no se puede recibir garantía');
        }
        if (filas[0].garantia_id) {
            await q('ROLLBACK');
            return volver('Esta reserva ya tiene una garantía registrada');
        }

        // estado_garantia_id queda en 1 por defecto
        const garantia = await q('INSERT INTO garantias (monto) VALUES (?)', [CUOTA_GARANTIA]);
        await q('UPDATE reservas_salon SET garantia_id = ? WHERE id = ?', [garantia.insertId, id]);
        await q(
            `INSERT INTO movimientos_caja
               (sesion_caja_id, tipo_movimiento_id, metodo_pago_id, monto, descripcion, reserva_salon_id, garantia_id)
             VALUES (?, ?, ?, ?, ?, ?, ?)`,
            [sesion.id, tipo[0].id, metodo[0].id, CUOTA_GARANTIA, 'Garantía de la reserva #' + id, id, garantia.insertId]
        );
        await q('COMMIT');

        res.redirect('/reservas/' + id + '/garantia?msg=' + encodeURIComponent('Garantía recibida')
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
exports.resolver = async (req, res) => {
    let cn = null;
    let q = null;
    const id = Number(req.params.id);
    const volver = msg => res.redirect('/reservas/' + id + '/garantia?error=' + encodeURIComponent(msg));

    try {
        if (!(await tieneAcceso(req, res))) return;
        if (!Number.isInteger(id)) return res.status(404).send('Reserva no encontrada');

        const decision = req.body.decision;
        const observaciones = texto(req.body.observaciones);
        if (!['devolver', 'retener'].includes(decision)) {
            return volver('Elige si la garantía se devuelve o se retiene');
        }
        if (observaciones.length < 5 || observaciones.length > 255) {
            return volver('Describe en qué estado se entregó el salón (mínimo 5 caracteres)');
        }

        // Devolver = sale dinero de una caja: solo el cajero de Salón con su caja abierta
        let sesion = null;
        let tipo = null;
        if (decision === 'devolver') {
            sesion = await sesionSalon(req);
            if (!sesion) {
                return volver('La devolución sale de la caja: la registra el cajero de Salón de fiestas con su caja abierta');
            }
            const t = await query("SELECT id FROM tipos_movimiento WHERE nombre = 'Devolución de garantía'");
            if (t.length === 0) return volver('Falta el tipo de movimiento "Devolución de garantía" en la base de datos');
                    try { await enviarVencidos(); } catch (e) { console.log('Limpieza automática:', e.message); }
            tipo = t[0].id;
        }

        cn = await getConnection();
        q = promisify(cn.query).bind(cn);
        await q('START TRANSACTION');

        const filas = await q(
            `SELECT id, DATE_FORMAT(fecha_evento, '%Y-%m-%d') AS fecha, garantia_id
             FROM reservas_salon WHERE id = ? FOR UPDATE`,
            [id]
        );
        if (filas.length === 0) { await q('ROLLBACK'); return res.status(404).send('Reserva no encontrada'); }
        if (!filas[0].garantia_id) { await q('ROLLBACK'); return volver('Esta reserva no tiene garantía registrada'); }
        if (filas[0].fecha > aFecha(new Date())) {
            await q('ROLLBACK');
            return volver('La garantía se resuelve cuando el evento ya ocurrió (fecha del evento: ' + filas[0].fecha.split('-').reverse().join('/') + ')');
        }

        const g = await q('SELECT id, monto, estado_garantia_id FROM garantias WHERE id = ? FOR UPDATE', [filas[0].garantia_id]);
        if (g[0].estado_garantia_id !== 1) { await q('ROLLBACK'); return volver('Esta garantía ya fue resuelta'); }
 const puede = await puedeResolver(q, 'reserva', id);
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
                   (sesion_caja_id, tipo_movimiento_id, metodo_pago_id, monto, descripcion, reserva_salon_id, garantia_id)
                 VALUES (?, ?, ?, ?, ?, ?, ?)`,
                [sesion.id, tipo, original[0].metodo_pago_id, Number(g[0].monto),
                 'Devolución de la garantía de la reserva #' + id, id, g[0].id]
            );
            await q('UPDATE garantias SET estado_garantia_id = 2, observaciones = ?, resuelta_en = NOW() WHERE id = ?',
                [observaciones, g[0].id]);
        } else {
            // Retenida: el dinero ya está en la caja, solo se registra la decisión y su motivo
            await q('UPDATE garantias SET estado_garantia_id = 3, observaciones = ?, resuelta_en = NOW() WHERE id = ?',
                [observaciones, g[0].id]);
        }
        await q('COMMIT');

        res.redirect('/reservas/' + id + '/garantia?msg=' + encodeURIComponent(
            decision === 'devolver' ? 'Garantía devuelta' : 'Garantía retenida'));
    } catch (error) {
        if (q) { try { await q('ROLLBACK'); } catch (e) { /* nada */ } }
        console.log(error);
        if (!res.headersSent) res.status(500).send('Error en el servidor');
    } finally {
        if (cn) cn.release();
    }
};