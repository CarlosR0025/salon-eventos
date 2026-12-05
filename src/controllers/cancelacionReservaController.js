const conexion = require('../Database/DB.js');
const { promisify } = require('util');
const query = promisify(conexion.query).bind(conexion);
const getConnection = promisify(conexion.getConnection).bind(conexion);
const { tieneAcceso, aFecha } = require('./reservasController').helpers;
const { sesionDelCajero } = require('./pedidosController').helpers;

// Si faltan MENOS de estos días para el evento, no hay reembolso.
const DIAS_MINIMOS_REEMBOLSO = 3;

const RETENER_GARANTIA_SI_NO_HAY_REEMBOLSO = false;

const redondear = n => Math.round(n * 100) / 100;
const texto = v => String(v || '').trim();

async function sesionSalon(req) {
    if (req.user.role !== 'cajero') return null;
    const s = await sesionDelCajero(req.user.id);
    return s && s.caja === 'Salón de fiestas' ? s : null;
}


async function planCancelacion(q, id, bloquear) {
    if (bloquear) await q('SELECT id FROM reservas_salon WHERE id = ? FOR UPDATE', [id]);

    const filas = await q(
        `SELECT r.id, DATE_FORMAT(r.fecha_evento, '%Y-%m-%d') AS fecha,
                TIME_FORMAT(r.hora_inicio, '%H:%i') AS inicio, TIME_FORMAT(r.hora_fin, '%H:%i') AS fin,
                r.estado_reserva_id, r.monto_renta, r.garantia_id,
                e.nombre AS estado, s.nombre AS salon, c.nombre AS cliente, c.telefono
         FROM reservas_salon r
         JOIN salones s ON s.id = r.salon_id
         JOIN clientes c ON c.id = r.cliente_id
         JOIN estados_reserva e ON e.id = r.estado_reserva_id
         WHERE r.id = ?`,
        [id]
    );
    if (filas.length === 0) return null;
    const reserva = filas[0];

    // Días que faltan para el evento
    const hoy = aFecha(new Date());
    const diasFaltan = Math.round(
        (new Date(reserva.fecha + 'T00:00:00') - new Date(hoy + 'T00:00:00')) / 86400000
    );

    let motivo = null;
    if (reserva.estado_reserva_id !== 1) {
        motivo = 'Solo se pueden cancelar reservas en estado "Reservada" (esta está "' + reserva.estado + '")';
    } else if (diasFaltan < 0) {
        motivo = 'El evento ya pasó: no se puede cancelar';
    }

    // Comida: las líneas pendientes se cancelan; si cocina ya empezó alguna, no hay reembolso
    const comida = await q(
        `SELECT
            COALESCE(SUM(CASE WHEN estado_id = 1 THEN cantidad * precio_unitario END), 0) AS pendiente,
            COALESCE(SUM(CASE WHEN estado_id = 1 THEN 1 END), 0) AS lineas,
            COALESCE(SUM(CASE WHEN estado_id IN (2, 3) THEN 1 END), 0) AS iniciadas
         FROM reserva_salon_detalles WHERE reserva_salon_id = ?`,
        [id]
    );
    const comidaPendiente = redondear(Number(comida[0].pendiente));
    const lineasPendientes = Number(comida[0].lineas);
    const comidaIniciada = Number(comida[0].iniciadas) > 0;

    // Razones por las que NO se reembolsa
    const razones = [];
    if (diasFaltan < DIAS_MINIMOS_REEMBOLSO) {
        razones.push(diasFaltan === 0
            ? 'El evento es hoy (se necesitan al menos ' + DIAS_MINIMOS_REEMBOLSO + ' días de anticipación)'
            : 'Faltan ' + diasFaltan + (diasFaltan === 1 ? ' día' : ' días') + ' para el evento (se necesitan al menos ' + DIAS_MINIMOS_REEMBOLSO + ')');
    }
    if (comidaIniciada) {
        razones.push('Hay alimentos que ya están en preparación o fueron entregados');
    }
    const sinReembolso = razones.length > 0;

    // Lo pagado por método, del pago más reciente al más antiguo
    const metodos = await q(
        `SELECT mp.id AS metodo_id, mp.nombre AS metodo,
                COALESCE(SUM(CASE WHEN tm.nombre = 'Venta' THEN mc.monto
                                  WHEN tm.nombre = 'Devolución' THEN -mc.monto END), 0) AS neto,
                MAX(CASE WHEN tm.nombre = 'Venta' THEN mc.id END) AS ultimo
         FROM movimientos_caja mc
         JOIN tipos_movimiento tm ON tm.id = mc.tipo_movimiento_id
         JOIN metodos_pago mp ON mp.id = mc.metodo_pago_id
         WHERE mc.reserva_salon_id = ? AND tm.nombre IN ('Venta', 'Devolución')
         GROUP BY mp.id, mp.nombre
         HAVING neto > 0
         ORDER BY ultimo DESC`,
        [id]
    );
    const pagado = redondear(metodos.reduce((s, m) => s + Number(m.neto), 0));

    // Con reembolso se devuelve todo lo pagado, cada parte por su método. Sin reembolso, nada.
    const reembolso = sinReembolso ? 0 : pagado;
    const retenido = redondear(pagado - reembolso);
    const reembolsos = [];
    if (!sinReembolso) {
        for (const m of metodos) {
            reembolsos.push({ metodo_id: m.metodo_id, metodo: m.metodo, monto: redondear(Number(m.neto)) });
        }
    }

    // Garantía pendiente: se devuelve (por el método con que se recibió) o se retiene
    let garantia = null;
    if (reserva.garantia_id) {
        const g = await q('SELECT id, monto, estado_garantia_id FROM garantias WHERE id = ?', [reserva.garantia_id]);
        if (g.length > 0 && g[0].estado_garantia_id === 1) {
            const orig = await q(
                `SELECT mc.metodo_pago_id AS metodo_id, mp.nombre AS metodo
                 FROM movimientos_caja mc
                 JOIN tipos_movimiento tm ON tm.id = mc.tipo_movimiento_id
                 JOIN metodos_pago mp ON mp.id = mc.metodo_pago_id
                 WHERE mc.garantia_id = ? AND tm.nombre = 'Garantía recibida'
                 LIMIT 1`,
                [g[0].id]
            );
            if (orig.length > 0) {
                garantia = {
                    id: g[0].id, monto: Number(g[0].monto),
                    metodo_id: orig[0].metodo_id, metodo: orig[0].metodo,
                    retener: sinReembolso && RETENER_GARANTIA_SI_NO_HAY_REEMBOLSO
                };
            }
        }
    }

    const garantiaDevuelta = garantia && !garantia.retener ? garantia.monto : 0;
    const totalDevolver = redondear(reembolso + garantiaDevuelta);

    return {
        reserva, puede: motivo === null, motivo,
        diasFaltan, diasMinimos: DIAS_MINIMOS_REEMBOLSO,
        sinReembolso, razones,
        comidaPendiente, lineasPendientes,
        pagado, retenido, reembolso, reembolsos, garantia,
        totalDevolver, mueveDinero: totalDevolver > 0
    };
}

//pantalla que explica qué pasará y pide confirmar
exports.pagina = async (req, res) => {
    try {
        if (!(await tieneAcceso(req, res))) return;
        const id = Number(req.params.id);
        if (!Number.isInteger(id)) return res.status(404).send('Reserva no encontrada');

        const plan = await planCancelacion(query, id, false);
        if (!plan) return res.status(404).send('Reserva no encontrada');

        const sesion = await sesionSalon(req);
        res.render('reserva_cancelar', {
            user: req.user,
            plan,
            puedeEjecutar: plan.puede && (!plan.mueveDinero || !!sesion),
            error: req.query.error || null
        });
    } catch (error) {
        console.log(error);
        res.status(500).send('Error en el servidor');
    }
};

//cancela la reserva y registra los reembolsos (si los hay)
exports.ejecutar = async (req, res) => {
    let cn = null;
    let q = null;
    const id = Number(req.params.id);
    const volver = msg => res.redirect('/reservas/' + id + '/cancelar?error=' + encodeURIComponent(msg));

    try {
        if (!(await tieneAcceso(req, res))) return;
        if (!Number.isInteger(id)) return res.status(404).send('Reserva no encontrada');

        if (req.body.confirmar !== '1') return volver('Marca la casilla para confirmar la cancelación');
        const motivo = texto(req.body.motivo);
        if (motivo.length > 150) return volver('El motivo es muy largo (máximo 150 caracteres)');

        // Revisión previa para saber si hace falta caja
        const previo = await planCancelacion(query, id, false);
        if (!previo) return res.status(404).send('Reserva no encontrada');
        if (!previo.puede) return volver(previo.motivo);

        let sesion = null;
        let tipoDev = null;
        let tipoGar = null;
        if (previo.mueveDinero) {
            sesion = await sesionSalon(req);
            if (!sesion) {
                return volver('Hay dinero que devolver: lo registra el cajero de Salón de fiestas con su caja abierta');
            }
            const t = await query(
                "SELECT id, nombre FROM tipos_movimiento WHERE nombre IN ('Devolución', 'Devolución de garantía')"
            );
            const dev = t.find(x => x.nombre === 'Devolución');
            const gar = t.find(x => x.nombre === 'Devolución de garantía');
            if (previo.reembolsos.length > 0 && !dev) return volver('Falta el tipo de movimiento "Devolución" en la base de datos');
            if (previo.garantia && !previo.garantia.retener && !gar) return volver('Falta el tipo de movimiento "Devolución de garantía" en la base de datos');
            tipoDev = dev ? dev.id : null;
            tipoGar = gar ? gar.id : null;
        }

        cn = await getConnection();
        q = promisify(cn.query).bind(cn);
        await q('START TRANSACTION');

        // Se vuelve a calcular con la reserva bloqueada: nadie puede pagar o cambiar nada a la vez
        const plan = await planCancelacion(q, id, true);
        if (!plan || !plan.puede) {
            await q('ROLLBACK');
            return volver(plan ? plan.motivo : 'Reserva no encontrada');
        }
        // Si los montos cambiaron desde que se abrió la pantalla, se pide revisar de nuevo
        if (redondear(Number(req.body.total_devolver)) !== plan.totalDevolver) {
            await q('ROLLBACK');
            return volver('Los montos cambiaron mientras tenías la pantalla abierta. Revísalos y confirma de nuevo');
        }

        const nota = motivo ? ': ' + motivo : '';
        const movimiento = (tipo, metodo, monto, desc, garantiaId) => q(
            `INSERT INTO movimientos_caja
               (sesion_caja_id, tipo_movimiento_id, metodo_pago_id, monto, descripcion, reserva_salon_id, garantia_id)
             VALUES (?, ?, ?, ?, ?, ?, ?)`,
            [sesion.id, tipo, metodo, monto, (desc + nota).slice(0, 255), id, garantiaId]
        );

        //Reembolsos de lo pagado, por el mismo método (solo si la cancelación los permite)
        for (const r of plan.reembolsos) {
            await movimiento(tipoDev, r.metodo_id, r.monto, 'Reembolso por cancelación de la reserva #' + id, null);
        }
        //Garantía pendiente: se devuelve por el mismo método o se retiene
        if (plan.garantia) {
            if (plan.garantia.retener) {
                await q(
                    'UPDATE garantias SET estado_garantia_id = 3, observaciones = ?, resuelta_en = NOW() WHERE id = ?',
                    [('Reserva cancelada sin reembolso' + nota).slice(0, 255), plan.garantia.id]
                );
            } else {
                await movimiento(tipoGar, plan.garantia.metodo_id, plan.garantia.monto,
                    'Devolución de la garantía por cancelación de la reserva #' + id, plan.garantia.id);
                await q(
                    'UPDATE garantias SET estado_garantia_id = 2, observaciones = ?, resuelta_en = NOW() WHERE id = ?',
                    [('Reserva cancelada' + nota).slice(0, 255), plan.garantia.id]
                );
            }
        }
        // La comida pendiente se cancela
        await q('UPDATE reserva_salon_detalles SET estado_id = 4 WHERE reserva_salon_id = ? AND estado_id = 1', [id]);
        // La reserva queda cancelada (libera la fecha y el horario)
        const r = await q('UPDATE reservas_salon SET estado_reserva_id = 4 WHERE id = ? AND estado_reserva_id = 1', [id]);
        if (r.affectedRows === 0) {
            await q('ROLLBACK');
            return volver('No se pudo cancelar la reserva');
        }
        await q('COMMIT');

        let aviso = 'Reserva #' + id + ' cancelada';
        if (plan.sinReembolso && plan.pagado > 0) {
            aviso += '. Sin reembolso: el dinero pagado ($' + plan.pagado.toFixed(2) + ') se queda en el salón';
        } else if (plan.reembolso > 0) {
            aviso += '. Se reembolsaron $' + plan.reembolso.toFixed(2);
        }
        if (plan.garantia && !plan.garantia.retener) aviso += ' y se devolvió la garantía de $' + plan.garantia.monto.toFixed(2);
        if (plan.garantia && plan.garantia.retener) aviso += ' y la garantía se retuvo';
        res.redirect('/reservas?msg=' + encodeURIComponent(aviso));
    } catch (error) {
        if (q) { try { await q('ROLLBACK'); } catch (e) { /* nada */ } }
        console.log(error);
        if (!res.headersSent) res.status(500).send('Error en el servidor');
    } finally {
        if (cn) cn.release();
    }
};