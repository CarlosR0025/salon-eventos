const dos = n => String(n).padStart(2, '0');
const aFecha = d => d.getFullYear() + '-' + dos(d.getMonth() + 1) + '-' + dos(d.getDate());
const aHora = d => dos(d.getHours()) + ':' + dos(d.getMinutes()) + ':' + dos(d.getSeconds());

const SQL_RESERVAS = `SELECT r.id, DATE_FORMAT(r.fecha_evento, '%Y-%m-%d') AS fecha,
        TIME_FORMAT(r.hora_inicio, '%H:%i') AS inicio, TIME_FORMAT(r.hora_fin, '%H:%i') AS fin,
        sa.nombre AS lugar, cl.nombre AS cliente, cl.telefono, g.id AS garantia_id, g.monto,
        (r.fecha_evento < ? OR (r.fecha_evento = ? AND r.hora_fin <= ?)) AS termino,
        (SELECT COUNT(*) FROM limpiezas l WHERE l.reserva_salon_id = r.id) AS total_limpiezas,
        (SELECT COUNT(*) FROM limpiezas l
          WHERE l.reserva_salon_id = r.id AND l.limpiada_en IS NULL AND l.revisada_en IS NULL) AS sin_revisar
     FROM reservas_salon r
     JOIN salones sa ON sa.id = r.salon_id
     JOIN clientes cl ON cl.id = r.cliente_id
     JOIN garantias g ON g.id = r.garantia_id
     WHERE g.estado_garantia_id = 1 AND r.estado_reserva_id IN (1, 2, 3)`;

const SQL_RENTAS = `SELECT rn.id, DATE_FORMAT(rn.fecha_renta, '%Y-%m-%d') AS fecha,
        NULL AS inicio, NULL AS fin,
        i.nombre AS lugar, cl.nombre AS cliente, cl.telefono, g.id AS garantia_id, g.monto,
        (rn.fecha_renta < ?) AS termino,
        (SELECT COUNT(*) FROM limpiezas l WHERE l.renta_inflable_id = rn.id) AS total_limpiezas,
        (SELECT COUNT(*) FROM limpiezas l
          WHERE l.renta_inflable_id = rn.id AND l.limpiada_en IS NULL AND l.revisada_en IS NULL) AS sin_revisar
     FROM rentas_inflable rn
     JOIN inflables i ON i.id = rn.inflable_id
     JOIN clientes cl ON cl.id = rn.cliente_id
     JOIN garantias g ON g.id = rn.garantia_id
     WHERE g.estado_garantia_id = 1 AND rn.estado_reserva_id IN (1, 2, 3)`;

// Lo que reportó limpieza de cada salón o inflable usado
async function reportesDe(q, tipo, ids) {
    if (ids.length === 0) return {};
    const columna = tipo === 'reserva' ? 'reserva_salon_id' : 'renta_inflable_id';
    const filas = await q(
        `SELECT l.id, l.${columna} AS origen, l.condicion, l.reporte, l.revisada_en,
                COALESCE(sa.nombre, i.nombre) AS recurso,
                IF(l.salon_id IS NULL, 'Inflable', 'Salón') AS tipo
         FROM limpiezas l
         LEFT JOIN salones sa ON sa.id = l.salon_id
         LEFT JOIN inflables i ON i.id = l.inflable_id
         WHERE l.${columna} IN (?)
         ORDER BY l.id`,
        [ids]
    );
    const mapa = {};
    filas.forEach(f => { (mapa[f.origen] = mapa[f.origen] || []).push(f); });
    return mapa;
}

function textoReporte(r) {
    const nota = r.reporte ? ' (' + r.reporte + ')' : '';
    if (r.condicion === 2) return r.recurso + ': con daños' + nota;
    if (r.condicion === 1) return r.recurso + ': en buen estado' + nota;
    return r.recurso + ': sin revisión registrada';
}

// Garantías recibidas y todavía sin resolver.
async function pendientes(q, { reservas = true, rentas = true } = {}, id = null) {
    const ahora = new Date();
    const hoy = aFecha(ahora);
    const hora = aHora(ahora);
    const salida = [];

    const trabajar = async (tipo, sql, params) => {
        const filas = await q(sql + (id ? ` AND ${tipo === 'reserva' ? 'r' : 'rn'}.id = ?` : '') +
            ` ORDER BY ${tipo === 'reserva' ? 'r.fecha_evento, r.hora_inicio' : 'rn.fecha_renta, rn.id'}`,
            id ? [...params, id] : params);
        const reportes = await reportesDe(q, tipo, filas.map(f => f.id));
        filas.forEach(f => {
            f.tipo = tipo;
            f.monto = Number(f.monto);
            f.reportes = reportes[f.id] || [];
            f.con_danos = f.reportes.some(r => r.condicion === 2);
            f.sugerencia = (f.reportes.length > 0
                ? f.reportes.map(textoReporte).join('. ')
                : 'Sin reporte de limpieza').slice(0, 255);
            if (!Number(f.termino)) {
                f.habilitada = false;
                f.motivo = 'El evento todavía no termina';
            } else if (Number(f.sin_revisar) > 0) {
                f.habilitada = false;
                f.motivo = 'Falta la revisión de limpieza (' + f.sin_revisar + ' pendiente' + (Number(f.sin_revisar) === 1 ? '' : 's') + ')';
            } else {
                f.habilitada = true;
                f.motivo = null;
            }
            salida.push(f);
        });
    };

    if (reservas) await trabajar('reserva', SQL_RESERVAS, [hoy, hoy, hora]);
    if (rentas) await trabajar('renta', SQL_RENTAS, [hoy]);
    salida.sort((a, b) => (a.fecha < b.fecha ? -1 : a.fecha > b.fecha ? 1 : 0));
    return salida;
}


async function puedeResolver(q, tipo, id) {
    const lista = await pendientes(q, { reservas: tipo === 'reserva', rentas: tipo === 'renta' }, id);
    if (lista.length === 0) return { ok: false, motivo: 'Esta garantía ya fue resuelta o no existe' };
    if (!lista[0].habilitada) return { ok: false, motivo: 'La garantía sigue en espera: ' + lista[0].motivo };
    return { ok: true, item: lista[0] };
}

module.exports = { pendientes, puedeResolver };