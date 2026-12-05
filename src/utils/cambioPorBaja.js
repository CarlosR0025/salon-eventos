const aFecha = d => d.toLocaleDateString('en-CA'); 

// Da de baja un inflable y deja marcado a quien lo tenía reservado desde hoy en adelante

async function darDeBaja(q, inflableId, userId) {
    const hoy = aFecha(new Date());

    // Se bloquea el inflable antes de cualquier otra lectura
    const filas = await q('SELECT id, nombre, estado_id FROM inflables WHERE id = ? FOR UPDATE', [inflableId]);
    if (filas.length === 0) return { error: 'Inflable no encontrado' };
    const inflable = filas[0];
    if (inflable.estado_id === 3) return { error: 'Ese inflable ya está dado de baja' };

    await q('UPDATE inflables SET estado_id = 3 WHERE id = ?', [inflableId]);

    const rentas = await q(
        `SELECT id, DATE_FORMAT(fecha_renta, '%Y-%m-%d') AS fecha
         FROM rentas_inflable
         WHERE inflable_id = ? AND estado_reserva_id = 1 AND fecha_renta >= ?
         ORDER BY fecha_renta, id FOR UPDATE`,
        [inflableId, hoy]
    );
    const reservas = await q(
        `SELECT r.id, DATE_FORMAT(r.fecha_evento, '%Y-%m-%d') AS fecha
         FROM reserva_salon_inflables rsi
         JOIN reservas_salon r ON r.id = rsi.reserva_salon_id
         WHERE rsi.inflable_id = ? AND r.estado_reserva_id = 1 AND r.fecha_evento >= ?
         ORDER BY r.fecha_evento, r.id FOR UPDATE`,
        [inflableId, hoy]
    );

    let pendientes = 0;

    for (const r of rentas) {
        const ya = await q(
            'SELECT id FROM cambios_inflable WHERE renta_inflable_id = ? AND inflable_anterior_id = ? AND inflable_nuevo_id IS NULL LIMIT 1',
            [r.id, inflableId]
        );
        if (ya.length === 0) {
            await q(
                'INSERT INTO cambios_inflable (renta_inflable_id, inflable_anterior_id, fecha, user_id) VALUES (?, ?, ?, ?)',
                [r.id, inflableId, r.fecha, userId]
            );
        }
        pendientes++;
    }

    for (const r of reservas) {
        const ya = await q(
            'SELECT id FROM cambios_inflable WHERE reserva_salon_id = ? AND inflable_anterior_id = ? AND inflable_nuevo_id IS NULL LIMIT 1',
            [r.id, inflableId]
        );
        if (ya.length === 0) {
            await q(
                'INSERT INTO cambios_inflable (reserva_salon_id, inflable_anterior_id, fecha, user_id) VALUES (?, ?, ?, ?)',
                [r.id, inflableId, r.fecha, userId]
            );
        }
        pendientes++;
    }

    return { nombre: inflable.nombre, pendientes };
}

module.exports = { darDeBaja };