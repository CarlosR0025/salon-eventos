const conexion = require('../Database/DB.js');
const { promisify } = require('util');
const query = promisify(conexion.query).bind(conexion);

// Después de cada evento, el salón o el inflable necesita estos días de limpieza.
const DIAS_LIMPIEZA = 2;

// Cada cuántos minutos se revisa si hay eventos terminados que mandar a limpieza
const MINUTOS_REVISION = 5;

const dos = n => String(n).padStart(2, '0');
const aFecha = d => d.getFullYear() + '-' + dos(d.getMonth() + 1) + '-' + dos(d.getDate());
const aHora = d => dos(d.getHours()) + ':' + dos(d.getMinutes()) + ':' + dos(d.getSeconds());

function conectar() {
    return new Promise((ok, fallo) => {
        conexion.getConnection((err, con) => (err ? fallo(err) : ok(con)));
    });
}

// Manda un salón o un inflable a limpieza (dentro de una transacción ya abierta).
async function mandarALimpieza(q, tipo, recursoId, estadoActual, origen) {
    if (estadoActual === 3) return false;   // dado de baja: se queda como está

    const tabla = tipo === 'salon' ? 'salones' : 'inflables';
    const columna = tipo === 'salon' ? 'salon_id' : 'inflable_id';
    const columnaOrigen = origen.reservaId ? 'reserva_salon_id' : 'renta_inflable_id';
    const origenId = origen.reservaId || origen.rentaId;

    const yaEnviado = await q(
        'SELECT id FROM limpiezas WHERE ' + columna + ' = ? AND ' + columnaOrigen + ' = ? LIMIT 1',
        [recursoId, origenId]
    );
    if (yaEnviado.length > 0) return false;

    // Fecha del evento: de ella se cuentan los días de limpieza
    const f = origen.reservaId
        ? await q(`SELECT DATE_FORMAT(fecha_evento, '%Y-%m-%d') AS f FROM reservas_salon WHERE id = ?`, [origenId])
        : await q(`SELECT DATE_FORMAT(fecha_renta, '%Y-%m-%d') AS f FROM rentas_inflable WHERE id = ?`, [origenId]);
    const fechaEvento = f.length > 0 ? f[0].f : aFecha(new Date());

    await q('UPDATE ' + tabla + ' SET estado_id = 2 WHERE id = ?', [recursoId]);

    // Si ya hay una limpieza pendiente de este recurso, no se repite: solo se alarga la fecha si hace falta
    const pendiente = await q(
        'SELECT id FROM limpiezas WHERE ' + columna + ' = ? AND limpiada_en IS NULL LIMIT 1',
        [recursoId]
    );
    if (pendiente.length === 0) {
        await q(
            'INSERT INTO limpiezas (' + columna + ', reserva_salon_id, renta_inflable_id, disponible_desde) ' +
            'VALUES (?, ?, ?, DATE_ADD(?, INTERVAL ? DAY))',
            [recursoId, origen.reservaId || null, origen.rentaId || null, fechaEvento, DIAS_LIMPIEZA + 1]
        );
    } else {
        await q(
            'UPDATE limpiezas SET disponible_desde = GREATEST(COALESCE(disponible_desde, ?), DATE_ADD(?, INTERVAL ? DAY)) WHERE id = ?',
            [fechaEvento, fechaEvento, DIAS_LIMPIEZA + 1, pendiente[0].id]
        );
    }
    return true;
}

// Manda a limpieza una reserva de salón ya terminada (el salón y sus brincolines)
async function procesarReserva(id, salonId) {
    const con = await conectar();
    const q = promisify(con.query).bind(con);
    try {
        await q('START TRANSACTION');

        // Primero los recursos (en orden) y luego la reserva, igual que en "Cierre de eventos"
        const salon = await q('SELECT id, estado_id FROM salones WHERE id = ? FOR UPDATE', [salonId]);
        const ids = (await q(
            'SELECT inflable_id FROM reserva_salon_inflables WHERE reserva_salon_id = ?', [id]
        )).map(f => f.inflable_id).sort((a, b) => a - b);
        const inflables = ids.length > 0
            ? await q('SELECT id, estado_id FROM inflables WHERE id IN (?) ORDER BY id FOR UPDATE', [ids])
            : [];

        const r = await q('SELECT id FROM reservas_salon WHERE id = ? AND estado_reserva_id IN (1, 2) FOR UPDATE', [id]);
        if (r.length === 0 || salon.length === 0) { await q('ROLLBACK'); return; }

        await mandarALimpieza(q, 'salon', salonId, salon[0].estado_id, { reservaId: id });
        for (const inf of inflables) {
            await mandarALimpieza(q, 'inflable', inf.id, inf.estado_id, { reservaId: id });
        }
        await q('COMMIT');
    } catch (error) {
        try { await q('ROLLBACK'); } catch (e) { /* nada */ }
        throw error;
    } finally {
        con.release();
    }
}

// Manda a limpieza una renta de inflable ya terminada
async function procesarRenta(id, inflableId) {
    const con = await conectar();
    const q = promisify(con.query).bind(con);
    try {
        await q('START TRANSACTION');
        const inflable = await q('SELECT id, estado_id FROM inflables WHERE id = ? FOR UPDATE', [inflableId]);
        const r = await q('SELECT id FROM rentas_inflable WHERE id = ? AND estado_reserva_id IN (1, 2) FOR UPDATE', [id]);
        if (r.length === 0 || inflable.length === 0) { await q('ROLLBACK'); return; }

        await mandarALimpieza(q, 'inflable', inflableId, inflable[0].estado_id, { rentaId: id });
        await q('COMMIT');
    } catch (error) {
        try { await q('ROLLBACK'); } catch (e) { /* nada */ }
        throw error;
    } finally {
        con.release();
    }
}

// Busca eventos y rentas que ya terminaron y los manda a limpieza.
// La reserva NO cambia de estado: el admin la finaliza después en "Cierre de eventos" (cuando la garantía ya está resuelta).
let corriendo = false;
async function enviarVencidos() {
    if (corriendo) return;
    corriendo = true;
    try {
        const ahora = new Date();
        const hoy = aFecha(ahora);
        const hora = aHora(ahora);

        // Salón: terminó si la fecha ya pasó, o es hoy y la hora de fin ya pasó
        const reservas = await query(
            `SELECT r.id, r.salon_id
             FROM reservas_salon r
             WHERE r.estado_reserva_id IN (1, 2)
               AND (r.fecha_evento < ? OR (r.fecha_evento = ? AND r.hora_fin <= ?))
               AND NOT EXISTS (SELECT 1 FROM limpiezas l WHERE l.reserva_salon_id = r.id AND l.salon_id = r.salon_id)`,
            [hoy, hoy, hora]
        );
        for (const r of reservas) {
            try { await procesarReserva(r.id, r.salon_id); }
            catch (e) { console.log('Limpieza automática, reserva #' + r.id + ':', e.message); }
        }

        // Inflable rentado: terminó cuando la fecha de la renta ya pasó
        const rentas = await query(
            `SELECT rn.id, rn.inflable_id
             FROM rentas_inflable rn
             WHERE rn.estado_reserva_id IN (1, 2)
               AND rn.fecha_renta < ?
               AND NOT EXISTS (SELECT 1 FROM limpiezas l WHERE l.renta_inflable_id = rn.id AND l.inflable_id = rn.inflable_id)`,
            [hoy]
        );
        for (const r of rentas) {
            try { await procesarRenta(r.id, r.inflable_id); }
            catch (e) { console.log('Limpieza automática, renta #' + r.id + ':', e.message); }
        }
    } finally {
        corriendo = false;
    }
}

// Arranca la revisión automática (una sola vez, al iniciar el servidor)
let iniciado = false;
function iniciarAutomatico() {
    if (iniciado) return;
    iniciado = true;
    const correr = () => enviarVencidos().catch(e => console.log('Limpieza automática:', e.message));
    setTimeout(correr, 5000);
    setInterval(correr, MINUTOS_REVISION * 60 * 1000);
}

module.exports = { DIAS_LIMPIEZA, mandarALimpieza, enviarVencidos, iniciarAutomatico };