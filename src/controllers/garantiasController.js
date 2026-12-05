const conexion = require('../Database/DB.js');
const { promisify } = require('util');
const query = promisify(conexion.query).bind(conexion);
const getConnection = promisify(conexion.getConnection).bind(conexion);
const { sesionDelCajero } = require('./pedidosController').helpers;
const { enviarVencidos } = require('../utils/limpieza');
const { pendientes, puedeResolver } = require('../utils/garantias');

const aFecha = d => d.toLocaleDateString('en-CA');
const texto = v => String(v || '').trim();

// Cada garantía sale de la caja de su evento: Salón de fiestas (reservas, con o sin brincolín) o Inflables (rentas).
// El admin ve las dos.
async function acceso(req, res) {
    if (req.user.role === 'admin') return { reserva: true, renta: true };
    if (req.user.role === 'cajero') {
        const filas = await query(
            `SELECT c.nombre FROM asignaciones a
             JOIN cajas c ON c.id = a.caja_id
             WHERE a.user_id = ? AND a.fecha = ?`,
            [req.user.id, aFecha(new Date())]
        );
        if (filas.length > 0 && filas[0].nombre === 'Salón de fiestas') return { reserva: true, renta: false };
        if (filas.length > 0 && filas[0].nombre === 'Inflables') return { reserva: false, renta: true };
    }
    res.status(403).send('Las garantías las ven el administrador y las cajas de Salón de fiestas e Inflables');
    return null;
}
//Garantias
exports.pagina = async (req, res) => {
    try {
        const a = await acceso(req, res);
        if (!a) return;

        // Primero se manda a limpieza lo que ya terminó, para que las garantías estén al día
        try { await enviarVencidos(); } catch (e) { console.log('Limpieza automática:', e.message); }

        const lista = await pendientes(query, { reservas: a.reserva, rentas: a.renta });

        // Últimas garantías ya resueltas
        const resueltas = [];
        if (a.reserva) {
            resueltas.push(...await query(
                `SELECT 'reserva' AS tipo, r.id, cl.nombre AS cliente, g.monto, g.estado_garantia_id AS estado,
                        g.observaciones, g.resuelta_en
                 FROM reservas_salon r JOIN clientes cl ON cl.id = r.cliente_id JOIN garantias g ON g.id = r.garantia_id
                 WHERE g.estado_garantia_id IN (2, 3) ORDER BY g.resuelta_en DESC LIMIT 15`));
        }
        if (a.renta) {
            resueltas.push(...await query(
                `SELECT 'renta' AS tipo, rn.id, cl.nombre AS cliente, g.monto, g.estado_garantia_id AS estado,
                        g.observaciones, g.resuelta_en
                 FROM rentas_inflable rn JOIN clientes cl ON cl.id = rn.cliente_id JOIN garantias g ON g.id = rn.garantia_id
                 WHERE g.estado_garantia_id IN (2, 3) ORDER BY g.resuelta_en DESC LIMIT 15`));
        }
        resueltas.sort((x, y) => new Date(y.resuelta_en) - new Date(x.resuelta_en));

        res.render('garantias', {
            user: req.user,
            habilitadas: lista.filter(x => x.habilitada),
            espera: lista.filter(x => !x.habilitada),
            resueltas: resueltas.slice(0, 15),
            ok: req.query.ok || null,
            error: req.query.error || null
        });
    } catch (error) {
        console.log(error);
        res.status(500).send('Error en el servidor');
    }
};


// Devolver = sale dinero de la caja del evento. Retener = solo se registra la decisión y su motivo.
function resolver(tipo) {
    const esReserva = tipo === 'reserva';
    const cajaNombre = esReserva ? 'Salón de fiestas' : 'Inflables';
    const tabla = esReserva ? 'reservas_salon' : 'rentas_inflable';
    const columnaMov = esReserva ? 'reserva_salon_id' : 'renta_inflable_id';
    const etiqueta = esReserva ? 'reserva de salón' : 'renta de inflable';

    return async (req, res) => {
        let cn = null;
        let q = null;
        const id = Number(req.params.id);
        const volver = msg => res.redirect('/garantias?error=' + encodeURIComponent(msg));
        try {
            const a = await acceso(req, res);
            if (!a) return;
            if (!a[tipo]) return volver('Esa garantía sale de la caja de ' + cajaNombre);
            if (!Number.isInteger(id) || id <= 0) return volver('Garantía no válida');

            const decision = req.body.decision;
            const observaciones = texto(req.body.observaciones);
            if (!['devolver', 'retener'].includes(decision)) return volver('Elige si la garantía se devuelve o se retiene');
            if (observaciones.length < 5 || observaciones.length > 255) {
                return volver('Escribe el estado en que se entregó (entre 5 y 255 letras)');
            }

            let sesion = null;
            let tipoMov = null;
            if (decision === 'devolver') {
                if (req.user.role === 'cajero') {
                    const s = await sesionDelCajero(req.user.id);
                    if (s && s.caja === cajaNombre) sesion = s;
                }
                if (!sesion) return volver('La devolución sale de la caja: la registra el cajero de ' + cajaNombre + ' con su caja abierta');
                const t = await query("SELECT id FROM tipos_movimiento WHERE nombre = 'Devolución de garantía'");
                if (t.length === 0) return volver('Falta el tipo de movimiento "Devolución de garantía" en la base de datos');
                tipoMov = t[0].id;
            }

            // Se manda a limpieza lo que ya terminó ANTES de abrir la transacción
            try { await enviarVencidos(); } catch (e) { console.log('Limpieza automática:', e.message); }

            cn = await getConnection();
            q = promisify(cn.query).bind(cn);
            await q('START TRANSACTION');

            // Primero los bloqueos (la reserva o renta y su garantía) y después las lecturas
            const filas = await q('SELECT id, garantia_id FROM ' + tabla + ' WHERE id = ? FOR UPDATE', [id]);
            if (filas.length === 0) { await q('ROLLBACK'); return volver('No se encontró la ' + etiqueta); }
            if (!filas[0].garantia_id) { await q('ROLLBACK'); return volver('Esa ' + etiqueta + ' no tiene garantía'); }
            const g = await q('SELECT id, monto, estado_garantia_id FROM garantias WHERE id = ? FOR UPDATE', [filas[0].garantia_id]);
            if (g.length === 0 || g[0].estado_garantia_id !== 1) {
                await q('ROLLBACK');
                return volver('Esta garantía ya fue resuelta');
            }

            // Solo se puede resolver cuando el evento terminó y limpieza ya hizo su revisión
            const puede = await puedeResolver(q, tipo, id);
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
                       (sesion_caja_id, tipo_movimiento_id, metodo_pago_id, monto, descripcion, ${columnaMov}, garantia_id)
                     VALUES (?, ?, ?, ?, ?, ?, ?)`,
                    [sesion.id, tipoMov, original[0].metodo_pago_id, Number(g[0].monto),
                     'Devolución de la garantía de la ' + etiqueta + ' #' + id, id, g[0].id]
                );
                await q('UPDATE garantias SET estado_garantia_id = 2, observaciones = ?, resuelta_en = NOW() WHERE id = ?',
                    [observaciones, g[0].id]);
            } else {
                await q('UPDATE garantias SET estado_garantia_id = 3, observaciones = ?, resuelta_en = NOW() WHERE id = ?',
                    [observaciones, g[0].id]);
            }
            await q('COMMIT');

            res.redirect('/garantias?ok=' + encodeURIComponent(
                (decision === 'devolver' ? 'Garantía devuelta' : 'Garantía retenida') + ' · ' + etiqueta + ' #' + id));
        } catch (error) {
            if (q) { try { await q('ROLLBACK'); } catch (e) { /* nada */ } }
            console.log(error);
            if (!res.headersSent) res.status(500).send('Error en el servidor');
        } finally {
            if (cn) cn.release();
        }
    };
}

exports.resolverReserva = resolver('reserva');
exports.resolverRenta = resolver('renta');