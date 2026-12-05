const conexion = require('../Database/DB.js');
const { promisify } = require('util');
const query = promisify(conexion.query).bind(conexion);
const { mandarALimpieza } = require('../utils/limpieza');

const dos = n => String(n).padStart(2, '0');

function hoyTexto() {
    const d = new Date();
    return d.getFullYear() + '-' + dos(d.getMonth() + 1) + '-' + dos(d.getDate());
}

function conectar() {
    return new Promise((ok, fallo) => {
        conexion.getConnection((err, con) => (err ? fallo(err) : ok(con)));
    });
}



//cierre-eventos
exports.pagina = async (req, res) => {
    try {
        const hoy = hoyTexto();

        const reservas = await query(
            `SELECT r.id, DATE_FORMAT(r.fecha_evento, '%Y-%m-%d') AS fecha,
                    TIME_FORMAT(r.hora_inicio, '%H:%i') AS inicio,
                    TIME_FORMAT(r.hora_fin, '%H:%i') AS fin,
                    sa.nombre AS salon, cl.nombre AS cliente,
                    g.estado_garantia_id AS garantia,
                    (SELECT GROUP_CONCAT(i.nombre ORDER BY i.nombre SEPARATOR ', ')
                     FROM reserva_salon_inflables rsi
                     JOIN inflables i ON i.id = rsi.inflable_id
                     WHERE rsi.reserva_salon_id = r.id) AS brincolines
             FROM reservas_salon r
             JOIN salones sa ON sa.id = r.salon_id
             JOIN clientes cl ON cl.id = r.cliente_id
             LEFT JOIN garantias g ON g.id = r.garantia_id
             WHERE r.estado_reserva_id IN (1, 2) AND r.fecha_evento <= ?
             ORDER BY r.fecha_evento, r.hora_inicio`,
            [hoy]
        );

        const rentas = await query(
            `SELECT rn.id, DATE_FORMAT(rn.fecha_renta, '%Y-%m-%d') AS fecha,
                    rn.direccion_entrega, i.nombre AS inflable, cl.nombre AS cliente,
                    g.estado_garantia_id AS garantia
             FROM rentas_inflable rn
             JOIN inflables i ON i.id = rn.inflable_id
             JOIN clientes cl ON cl.id = rn.cliente_id
             LEFT JOIN garantias g ON g.id = rn.garantia_id
             WHERE rn.estado_reserva_id IN (1, 2) AND rn.fecha_renta <= ?
             ORDER BY rn.fecha_renta, rn.id`,
            [hoy]
        );

        res.render('cierre_eventos', {
            user: req.user,
            reservas, rentas,
            error: req.query.error || null,
            ok: req.query.ok || null
        });
    } catch (error) {
        console.log(error);
        res.status(500).send('Error en el servidor');
    }
};


exports.finalizarReserva = async (req, res) => {
    const volver = msg => res.redirect('/cierre-eventos?error=' + encodeURIComponent(msg));
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) return volver('Reserva no válida');

    let con;
    try {
        // Lectura previa: sirve solo para saber qué recursos bloquear primero
        const previa = await query('SELECT salon_id FROM reservas_salon WHERE id = ?', [id]);
        if (previa.length === 0) return volver('Reserva no encontrada');
        const salonId = previa[0].salon_id;
        const infPrevios = (await query(
            'SELECT inflable_id FROM reserva_salon_inflables WHERE reserva_salon_id = ?', [id]
        )).map(f => f.inflable_id).sort((a, b) => a - b);

        con = await conectar();
        const q = promisify(con.query).bind(con);
        await q('START TRANSACTION');

        const fallo = async msg => { await q('ROLLBACK'); return volver(msg); };

        // Se bloquean los recursos (salón e inflables) y luego la reserva
        const salon = await q('SELECT id, estado_id FROM salones WHERE id = ? FOR UPDATE', [salonId]);
        const inflables = infPrevios.length > 0
            ? await q('SELECT id, estado_id FROM inflables WHERE id IN (?) ORDER BY id FOR UPDATE', [infPrevios])
            : [];

        const r = await q(
            `SELECT id, salon_id, estado_reserva_id, garantia_id,
                    DATE_FORMAT(fecha_evento, '%Y-%m-%d') AS fecha
             FROM reservas_salon WHERE id = ? FOR UPDATE`,
            [id]
        );
        if (r.length === 0 || r[0].salon_id !== salonId) return await fallo('La reserva cambió, intenta de nuevo');

        // Validaciones
        if (![1, 2].includes(r[0].estado_reserva_id)) {
            return await fallo('Esta reserva ya no está activa (ya se finalizó o se canceló)');
        }
        if (r[0].fecha > hoyTexto()) return await fallo('El evento todavía no llega');

        if (r[0].garantia_id) {
            const g = await q('SELECT estado_garantia_id FROM garantias WHERE id = ? FOR UPDATE', [r[0].garantia_id]);
            if (g.length > 0 && g[0].estado_garantia_id === 1) {
                return await fallo('Primero devuelve o retén la garantía de la reserva #' + id);
            }
        }

        const infActuales = (await q(
            'SELECT inflable_id FROM reserva_salon_inflables WHERE reserva_salon_id = ?', [id]
        )).map(f => f.inflable_id);
        if (infActuales.some(x => !infPrevios.includes(x))) {
            return await fallo('Cambiaron los brincolines de la reserva, intenta otra vez');
        }

        // Se manda a limpieza el salón y los brincolines incluidos
        await mandarALimpieza(q, 'salon', salonId, salon[0].estado_id, { reservaId: id });
        for (const inf of inflables) {
            await mandarALimpieza(q, 'inflable', inf.id, inf.estado_id, { reservaId: id });
        }

        await q('UPDATE reservas_salon SET estado_reserva_id = 3 WHERE id = ?', [id]);
        await q('COMMIT');
        res.redirect('/cierre-eventos?ok=' + encodeURIComponent('Reserva #' + id + ' finalizada. El salón y sus brincolines pasaron a limpieza'));
    } catch (error) {
        if (con) { try { await promisify(con.query).bind(con)('ROLLBACK'); } catch (e) { /* nada */ } }
        console.log(error);
        res.status(500).send('Error en el servidor');
    } finally {
        if (con) con.release();
    }
};


exports.finalizarRenta = async (req, res) => {
    const volver = msg => res.redirect('/cierre-eventos?error=' + encodeURIComponent(msg));
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) return volver('Renta no válida');

    let con;
    try {
        const previa = await query('SELECT inflable_id FROM rentas_inflable WHERE id = ?', [id]);
        if (previa.length === 0) return volver('Renta no encontrada');
        const inflableId = previa[0].inflable_id;

        con = await conectar();
        const q = promisify(con.query).bind(con);
        await q('START TRANSACTION');

        const fallo = async msg => { await q('ROLLBACK'); return volver(msg); };

        // Primero el inflable, luego la renta
        const inflable = await q('SELECT id, estado_id FROM inflables WHERE id = ? FOR UPDATE', [inflableId]);
        const r = await q(
            `SELECT id, inflable_id, estado_reserva_id, garantia_id,
                    DATE_FORMAT(fecha_renta, '%Y-%m-%d') AS fecha
             FROM rentas_inflable WHERE id = ? FOR UPDATE`,
            [id]
        );
        if (r.length === 0 || r[0].inflable_id !== inflableId) return await fallo('La renta cambió, intenta de nuevo');

        if (![1, 2].includes(r[0].estado_reserva_id)) {
            return await fallo('Esta renta ya no está activa (ya se finalizó o se canceló)');
        }
        if (r[0].fecha > hoyTexto()) return await fallo('La fecha de la renta todavía no llega');

        if (r[0].garantia_id) {
            const g = await q('SELECT estado_garantia_id FROM garantias WHERE id = ? FOR UPDATE', [r[0].garantia_id]);
            if (g.length > 0 && g[0].estado_garantia_id === 1) {
                return await fallo('Primero devuelve o retén la garantía de la renta #' + id);
            }
        }

        await mandarALimpieza(q, 'inflable', inflableId, inflable[0].estado_id, { rentaId: id });
        await q('UPDATE rentas_inflable SET estado_reserva_id = 3 WHERE id = ?', [id]);
        await q('COMMIT');
        res.redirect('/cierre-eventos?ok=' + encodeURIComponent('Renta #' + id + ' finalizada. El inflable pasó a limpieza'));
    } catch (error) {
        if (con) { try { await promisify(con.query).bind(con)('ROLLBACK'); } catch (e) { /* nada */ } }
        console.log(error);
        res.status(500).send('Error en el servidor');
    } finally {
        if (con) con.release();
    }
};