const conexion = require('../Database/DB.js');
const { promisify } = require('util');
const query = promisify(conexion.query).bind(conexion);
const getConnection = promisify(conexion.getConnection).bind(conexion);
const { tieneAcceso, aFecha } = require('./reservasController').helpers;
const { CAMPOS_INFLABLE, disponiblesParaFecha } = require('../utils/inflablesDisponibles');

// Datos de la reserva y del tamaño de su salón. Si bloquear = true se bloquea la fila (en transacción).
async function leerReserva(q, id, bloquear) {
    const filas = await q(
        `SELECT r.id, DATE_FORMAT(r.fecha_evento, '%Y-%m-%d') AS fecha,
                TIME_FORMAT(r.hora_inicio, '%H:%i') AS inicio, TIME_FORMAT(r.hora_fin, '%H:%i') AS fin,
                r.estado_reserva_id, e.nombre AS estado,
                s.nombre AS salon, t.nombre AS tamano, t.max_inflables AS max,
                c.nombre AS cliente
         FROM reservas_salon r
         JOIN salones s ON s.id = r.salon_id
         JOIN tamanos_salon t ON t.id = s.tamano_id
         JOIN clientes c ON c.id = r.cliente_id
         JOIN estados_reserva e ON e.id = r.estado_reserva_id
         WHERE r.id = ? ${bloquear ? 'FOR UPDATE' : ''}`,
        [id]
    );
    return filas[0] || null;
}


function motivoNoEditable(reserva) {
    if (![1, 2].includes(reserva.estado_reserva_id)) {
        return 'Esta reserva está "' + reserva.estado + '": ya no se puede cambiar el brincolín';
    }
    if (reserva.fecha < aFecha(new Date())) return 'El evento ya pasó: ya no se puede cambiar el brincolín';
    return null;
}


exports.pagina = async (req, res) => {
    try {
        if (!(await tieneAcceso(req, res))) return;
        const id = Number(req.params.id);
        if (!Number.isInteger(id)) return res.status(404).send('Reserva no encontrada');

        const reserva = await leerReserva(query, id, false);
        if (!reserva) return res.status(404).send('Reserva no encontrada');

        const elegidos = await query(
                        `SELECT ${CAMPOS_INFLABLE}, i.estado_id
             FROM reserva_salon_inflables rsi
             JOIN inflables i ON i.id = rsi.inflable_id
             WHERE rsi.reserva_salon_id = ?
             ORDER BY i.nombre`,
            [id]
        );
        const motivo = motivoNoEditable(reserva);
        const disponibles = motivo ? [] : await disponiblesParaFecha(query, id, reserva.fecha);

        res.render('reserva_brincolin', {
            user: req.user,
            reserva, elegidos, disponibles, motivo,
            quedan: Math.max(0, reserva.max - elegidos.length),
            mensaje: req.query.msg || null,
            error: req.query.error || null
        });
    } catch (error) {
        console.log(error);
        res.status(500).send('Error en el servidor');
    }
};


exports.elegir = async (req, res) => {
    let cn = null;
    let q = null;
    const id = Number(req.params.id);
    const volver = (tipo, msg) => res.redirect('/reservas/' + id + '/brincolin?' + tipo + '=' + encodeURIComponent(msg));

    try {
        if (!(await tieneAcceso(req, res))) return;
        if (!Number.isInteger(id)) return res.status(404).send('Reserva no encontrada');
        const inflableId = Number(req.body.inflable_id);
        if (!Number.isInteger(inflableId)) return volver('error', 'Elige un inflable');

        cn = await getConnection();
        q = promisify(cn.query).bind(cn);
        await q('START TRANSACTION');

        const reserva = await leerReserva(q, id, true);
        if (!reserva) { await q('ROLLBACK'); return res.status(404).send('Reserva no encontrada'); }
        const bloqueado = await q('SELECT id FROM inflables WHERE id = ? FOR UPDATE', [inflableId]);
        if (bloqueado.length === 0) { await q('ROLLBACK'); return volver('error', 'Ese inflable no existe'); }

        const motivo = motivoNoEditable(reserva);
        if (motivo) { await q('ROLLBACK'); return volver('error', motivo); }

        const actuales = await q('SELECT COUNT(*) AS n FROM reserva_salon_inflables WHERE reserva_salon_id = ?', [id]);
        if (Number(actuales[0].n) >= reserva.max) {
            await q('ROLLBACK');
            return volver('error', 'El salón ' + reserva.tamano.toLowerCase() + ' incluye máximo ' + reserva.max
                + (reserva.max === 1 ? ' brincolín' : ' brincolines') + '. Quita uno para poder elegir otro');
        }

        const libres = await disponiblesParaFecha(q, id, reserva.fecha);
        const elegido = libres.find(i => i.id === inflableId);
        if (!elegido) {
            await q('ROLLBACK');
            return volver('error', 'Ese inflable ya no está disponible para el ' + reserva.fecha.split('-').reverse().join('/'));
        }

        await q('INSERT INTO reserva_salon_inflables (reserva_salon_id, inflable_id) VALUES (?, ?)', [id, inflableId]);
        await q('COMMIT');
        volver('msg', elegido.nombre + ' agregado a la reserva');
    } catch (error) {
        if (q) { try { await q('ROLLBACK'); } catch (e) { /* nada */ } }
        console.log(error);
        if (!res.headersSent) res.status(500).send('Error en el servidor');
    } finally {
        if (cn) cn.release();
    }
};

exports.quitar = async (req, res) => {
    const id = Number(req.params.id);
    const volver = (tipo, msg) => res.redirect('/reservas/' + id + '/brincolin?' + tipo + '=' + encodeURIComponent(msg));
    try {
        if (!(await tieneAcceso(req, res))) return;
        if (!Number.isInteger(id)) return res.status(404).send('Reserva no encontrada');

        const reserva = await leerReserva(query, id, false);
        if (!reserva) return res.status(404).send('Reserva no encontrada');
        const motivo = motivoNoEditable(reserva);
        if (motivo) return volver('error', motivo);

        const r = await query(
            'DELETE FROM reserva_salon_inflables WHERE reserva_salon_id = ? AND inflable_id = ?',
            [id, Number(req.params.inflableId)]
        );
        if (r.affectedRows === 0) return volver('error', 'Ese inflable no estaba en la reserva');
        volver('msg', 'Brincolín quitado de la reserva');
    } catch (error) {
        console.log(error);
        res.status(500).send('Error en el servidor');
    }
};