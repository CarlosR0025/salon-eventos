const conexion = require('../Database/DB.js');
const { promisify } = require('util');
const query = promisify(conexion.query).bind(conexion);
const getConnection = promisify(conexion.getConnection).bind(conexion);
const { tieneAcceso, aFecha } = require('./rentasInflableController').helpers;
const { leerRenta, pagadoPorMetodo, repartir, sesionInflables } = require('./modificarRentaController').helpers;

const redondear = n => Math.round(n * 100) / 100;
const texto = v => String(v || '').trim();

async function planCancelacion(q, id, bloquear) {
    const renta = await leerRenta(q, id, bloquear);
    if (!renta) return null;

    let motivo = null;
    if (renta.estado_reserva_id !== 1) {
        motivo = 'Solo se pueden cancelar rentas en estado "Reservada" (esta está "' + renta.estado + '")';
    } else if (renta.fecha < aFecha(new Date())) {
        motivo = 'La fecha de la renta ya pasó: no se puede cancelar';
    }

    const inflableBaja = renta.inflable_estado === 3;
    const metodos = await pagadoPorMetodo(q, id);
    const pagado = redondear(metodos.reduce((s, m) => s + Number(m.neto), 0));
    const reembolso = inflableBaja ? pagado : 0;
    const reembolsos = repartir(metodos, reembolso);

    // Garantía pendiente: se devuelve por el método con que se recibió (no hubo daños, el evento no ocurrió)
    let garantia = null;
    const g = await q(
        `SELECT g.id, g.monto, g.estado_garantia_id
         FROM rentas_inflable ri JOIN garantias g ON g.id = ri.garantia_id
         WHERE ri.id = ?`,
        [id]
    );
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
            garantia = { id: g[0].id, monto: Number(g[0].monto), metodo_id: orig[0].metodo_id, metodo: orig[0].metodo };
        }
    }

    const totalDevolver = redondear(reembolso + (garantia ? garantia.monto : 0));
    return {
        renta, puede: motivo === null, motivo,
        inflableBaja, pagado, reembolso, reembolsos,
        retenido: redondear(pagado - reembolso),
        garantia, totalDevolver, mueveDinero: totalDevolver > 0
    };
}

exports.pagina = async (req, res) => {
    try {
        if (!(await tieneAcceso(req, res))) return;
        const id = Number(req.params.id);
        if (!Number.isInteger(id)) return res.status(404).send('Renta no encontrada');

        const plan = await planCancelacion(query, id, false);
        if (!plan) return res.status(404).send('Renta no encontrada');

        const sesion = await sesionInflables(req);
        res.render('renta_cancelar', {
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

exports.ejecutar = async (req, res) => {
    let cn = null;
    let q = null;
    const id = Number(req.params.id);
    const volver = msg => res.redirect('/rentas-inflables/' + id + '/cancelar?error=' + encodeURIComponent(msg));

    try {
        if (!(await tieneAcceso(req, res))) return;
        if (!Number.isInteger(id)) return res.status(404).send('Renta no encontrada');

        if (req.body.confirmar !== '1') return volver('Marca la casilla para confirmar la cancelación');
        const motivo = texto(req.body.motivo);
        if (motivo.length > 150) return volver('El motivo es muy largo (máximo 150 caracteres)');

        // Revisión previa para saber si hace falta caja
        const previo = await planCancelacion(query, id, false);
        if (!previo) return res.status(404).send('Renta no encontrada');
        if (!previo.puede) return volver(previo.motivo);

        let sesion = null;
        let tipoDev = null;
        let tipoGar = null;
        if (previo.mueveDinero) {
            sesion = await sesionInflables(req);
            if (!sesion) {
                return volver('Hay dinero que devolver: lo registra el cajero de Inflables con su caja abierta');
            }
            const t = await query(
                "SELECT id, nombre FROM tipos_movimiento WHERE nombre IN ('Devolución', 'Devolución de garantía')"
            );
            const dev = t.find(x => x.nombre === 'Devolución');
            const gar = t.find(x => x.nombre === 'Devolución de garantía');
            if (previo.reembolsos.length > 0 && !dev) return volver('Falta el tipo de movimiento "Devolución" en la base de datos');
            if (previo.garantia && !gar) return volver('Falta el tipo de movimiento "Devolución de garantía" en la base de datos');
            tipoDev = dev ? dev.id : null;
            tipoGar = gar ? gar.id : null;
        }

        cn = await getConnection();
        q = promisify(cn.query).bind(cn);
        await q('START TRANSACTION');

        // Se vuelve a calcular con la renta bloqueada: nadie puede pagar o cambiar nada a la vez
        const plan = await planCancelacion(q, id, true);
        if (!plan || !plan.puede) {
            await q('ROLLBACK');
            return volver(plan ? plan.motivo : 'Renta no encontrada');
        }
        // Si los montos cambiaron desde que se abrió la pantalla, se pide revisar de nuevo
        if (redondear(Number(req.body.total_devolver)) !== plan.totalDevolver) {
            await q('ROLLBACK');
            return volver('Los montos cambiaron mientras tenías la pantalla abierta. Revísalos y confirma de nuevo');
        }

        const nota = motivo ? ': ' + motivo : '';
        const movimiento = (tipo, metodo, monto, desc, garantiaId) => q(
            `INSERT INTO movimientos_caja
               (sesion_caja_id, tipo_movimiento_id, metodo_pago_id, monto, descripcion, renta_inflable_id, garantia_id)
             VALUES (?, ?, ?, ?, ?, ?, ?)`,
            [sesion.id, tipo, metodo, monto, (desc + nota).slice(0, 255), id, garantiaId]
        );

        //Reembolso de lo pagado, por el mismo método
        for (const r of plan.reembolsos) {
            await movimiento(tipoDev, r.metodo_id, r.monto, 'Reembolso por cancelación de la renta de inflable #' + id, null);
        }
        //Garantía pendiente: se devuelve por el mismo método
        if (plan.garantia) {
            await movimiento(tipoGar, plan.garantia.metodo_id, plan.garantia.monto,
                'Devolución de la garantía por cancelación de la renta de inflable #' + id, plan.garantia.id);
            await q(
                'UPDATE garantias SET estado_garantia_id = 2, observaciones = ?, resuelta_en = NOW() WHERE id = ?',
                [('Renta cancelada' + nota).slice(0, 255), plan.garantia.id]
            );
        }
        // La renta queda cancelada
        const r = await q('UPDATE rentas_inflable SET estado_reserva_id = 4 WHERE id = ? AND estado_reserva_id = 1', [id]);
        if (r.affectedRows === 0) {
            await q('ROLLBACK');
            return volver('No se pudo cancelar la renta');
        }
        await q('COMMIT');

        let aviso = 'Renta #' + id + ' cancelada';
        if (plan.reembolso > 0) aviso += '. Se reembolsaron $' + plan.reembolso.toFixed(2);
        else if (plan.pagado > 0) aviso += '. Sin reembolso: el dinero pagado ($' + plan.pagado.toFixed(2) + ') se queda en el salón';
        if (plan.garantia) aviso += ' y se devolvió la garantía de $' + plan.garantia.monto.toFixed(2);
        res.redirect('/rentas-inflables?msg=' + encodeURIComponent(aviso));
    } catch (error) {
        if (q) { try { await q('ROLLBACK'); } catch (e) { /* nada */ } }
        console.log(error);
        if (!res.headersSent) res.status(500).send('Error en el servidor');
    } finally {
        if (cn) cn.release();
    }
};