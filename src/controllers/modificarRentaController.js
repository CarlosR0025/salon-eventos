const conexion = require('../Database/DB.js');
const { promisify } = require('util');
const query = promisify(conexion.query).bind(conexion);
const getConnection = promisify(conexion.getConnection).bind(conexion);
const { tieneAcceso, aFecha, fechaValida, inflablesLibres } = require('./rentasInflableController').helpers;
const { sesionDelCajero } = require('./pedidosController').helpers;

const redondear = n => Math.round(n * 100) / 100;
const money = n => '$' + Number(n).toFixed(2);
const texto = v => String(v || '').trim();

// Sesión de caja abierta de un cajero de inflables
async function sesionInflables(req) {
    if (req.user.role !== 'cajero') return null;
    const s = await sesionDelCajero(req.user.id);
    return s && s.caja === 'Inflables' ? s : null;
}

// Lee la renta con lo necesario. Si bloquear = true se bloquea la fila (usar dentro de una transacción).
async function leerRenta(q, id, bloquear) {
    if (bloquear) await q('SELECT id FROM rentas_inflable WHERE id = ? FOR UPDATE', [id]);
    const filas = await q(
        `SELECT ri.id, DATE_FORMAT(ri.fecha_renta, '%Y-%m-%d') AS fecha, ri.inflable_id, ri.monto,
                ri.estado_reserva_id, e.nombre AS estado,
                i.nombre AS inflable, i.estado_id AS inflable_estado, c.nombre AS cliente
         FROM rentas_inflable ri
         JOIN inflables i ON i.id = ri.inflable_id
         JOIN clientes c ON c.id = ri.cliente_id
         JOIN estados_reserva e ON e.id = ri.estado_reserva_id
         WHERE ri.id = ?`,
        [id]
    );
    return filas[0] || null;
}

function motivoNoModificable(renta) {
    if (renta.estado_reserva_id !== 1) {
        return 'Esta renta está "' + renta.estado + '": ya no se puede modificar';
    }
    if (renta.fecha < aFecha(new Date())) return 'La fecha de la renta ya pasó: ya no se puede modificar';
    return null;
}

// Lo pagado por método (ventas menos devoluciones), del pago más reciente al más antiguo
async function pagadoPorMetodo(q, id) {
    return q(
        `SELECT mp.id AS metodo_id, mp.nombre AS metodo,
                COALESCE(SUM(CASE WHEN tm.nombre = 'Venta' THEN mc.monto
                                  WHEN tm.nombre = 'Devolución' THEN -mc.monto END), 0) AS neto,
                MAX(CASE WHEN tm.nombre = 'Venta' THEN mc.id END) AS ultimo
         FROM movimientos_caja mc
         JOIN tipos_movimiento tm ON tm.id = mc.tipo_movimiento_id
         JOIN metodos_pago mp ON mp.id = mc.metodo_pago_id
         WHERE mc.renta_inflable_id = ? AND tm.nombre IN ('Venta', 'Devolución')
         GROUP BY mp.id, mp.nombre
         HAVING neto > 0
         ORDER BY ultimo DESC`,
        [id]
    );
}

// Reparte un reembolso entre los métodos con que se pagó
function repartir(metodos, reembolso) {
    let faltante = reembolso;
    const partes = [];
    for (const m of metodos) {
        if (faltante <= 0) break;
        const monto = redondear(Math.min(faltante, Number(m.neto)));
        if (monto > 0) partes.push({ metodo_id: m.metodo_id, metodo: m.metodo, monto });
        faltante = redondear(faltante - monto);
    }
    return partes;
}

exports.pagina = async (req, res) => {
    try {
        if (!(await tieneAcceso(req, res))) return;
        const id = Number(req.params.id);
        if (!Number.isInteger(id)) return res.status(404).send('Renta no encontrada');

        const renta = await leerRenta(query, id, false);
        if (!renta) return res.status(404).send('Renta no encontrada');

        const metodos = await pagadoPorMetodo(query, id);
        const pagado = redondear(metodos.reduce((s, m) => s + Number(m.neto), 0));

        res.render('renta_modificar', {
            user: req.user,
            renta, pagado,
            motivo: motivoNoModificable(renta),
            hoy: aFecha(new Date()),
            mensaje: req.query.msg || null,
            error: req.query.error || null
        });
    } catch (error) {
        console.log(error);
        res.status(500).send('Error en el servidor');
    }
};

// cambia el inflable y/o la fecha de la renta
exports.modificar = async (req, res) => {
    let cn = null;
    let q = null;
    const id = Number(req.params.id);
    const volver = msg => res.redirect('/rentas-inflables/' + id + '/modificar?error=' + encodeURIComponent(msg));

    try {
        if (!(await tieneAcceso(req, res))) return;
        if (!Number.isInteger(id)) return res.status(404).send('Renta no encontrada');

        const fecha = texto(req.body.fecha_renta);
        const inflableId = Number(req.body.inflable_id);
        if (!fechaValida(fecha)) return volver('La fecha no es válida');
        if (fecha < aFecha(new Date())) return volver('La fecha nueva no puede ser anterior a hoy');
        if (!Number.isInteger(inflableId)) return volver('Elige un inflable de la lista');

        const sesion = await sesionInflables(req);
        const tipo = await query("SELECT id FROM tipos_movimiento WHERE nombre = 'Devolución'");

        cn = await getConnection();
        q = promisify(cn.query).bind(cn);
        await q('START TRANSACTION');

        // Primero el bloqueo del inflable nuevo, luego el de la renta: así, si otra persona toma el mismo
        // inflable a la vez, la segunda espera y ya ve que no está libre.
        await q('SELECT id FROM inflables WHERE id = ? FOR UPDATE', [inflableId]);
        const renta = await leerRenta(q, id, true);
        if (!renta) { await q('ROLLBACK'); return res.status(404).send('Renta no encontrada'); }

        const motivo = motivoNoModificable(renta);
        if (motivo) { await q('ROLLBACK'); return volver(motivo); }

        if (inflableId === renta.inflable_id && fecha === renta.fecha) {
            await q('ROLLBACK');
            return volver('No cambiaste nada: elige otra fecha u otro inflable');
        }

                const libres = await inflablesLibres(q, fecha, id);
        const elegido = libres.find(i => i.id === inflableId);
        if (!elegido) {
            await q('ROLLBACK');
            return volver('Ese inflable ya no está disponible para el ' + fecha.split('-').reverse().join('/'));
        }

        const nuevoMonto = Number(elegido.precio_dia);
        const metodos = await pagadoPorMetodo(q, id);
        const pagado = redondear(metodos.reduce((s, m) => s + Number(m.neto), 0));

        // Si ya pagó más de lo que cuesta lo nuevo, se devuelve la diferencia (sale de la caja)
        const reembolso = Math.max(0, redondear(pagado - nuevoMonto));
        const partes = repartir(metodos, reembolso);
        if (reembolso > 0) {
            if (!sesion) {
                await q('ROLLBACK');
                return volver('Hay ' + money(reembolso) + ' de diferencia que devolver: lo registra el cajero de Inflables con su caja abierta');
            }
            if (tipo.length === 0) {
                await q('ROLLBACK');
                return volver('Falta el tipo de movimiento "Devolución" en la base de datos');
            }
        }

        await q('UPDATE rentas_inflable SET inflable_id = ?, fecha_renta = ?, monto = ? WHERE id = ?',
            [inflableId, fecha, nuevoMonto, id]);

        for (const p of partes) {
            await q(
                `INSERT INTO movimientos_caja
                   (sesion_caja_id, tipo_movimiento_id, metodo_pago_id, monto, descripcion, renta_inflable_id)
                 VALUES (?, ?, ?, ?, ?, ?)`,
                [sesion.id, tipo[0].id, p.metodo_id, p.monto, 'Diferencia por cambio de inflable · renta #' + id, id]
            );
        }
        await q('COMMIT');

        let aviso = 'Renta actualizada: ' + elegido.nombre + ' el ' + fecha.split('-').reverse().join('/');
        if (reembolso > 0) aviso += '. Se devolvieron ' + money(reembolso) + ' de diferencia';
        else if (nuevoMonto > pagado) aviso += '. Saldo por pagar: ' + money(nuevoMonto - pagado);
        res.redirect('/rentas-inflables/' + id + '/pagos?msg=' + encodeURIComponent(aviso));
    } catch (error) {
        if (q) { try { await q('ROLLBACK'); } catch (e) { /* nada */ } }
        console.log(error);
        if (!res.headersSent) res.status(500).send('Error en el servidor');
    } finally {
        if (cn) cn.release();
    }
};

exports.helpers = { leerRenta, pagadoPorMetodo, repartir, sesionInflables };