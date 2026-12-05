const { DIAS_LIMPIEZA } = require('./limpieza');

// Datos de un inflable para mostrarlo (con su primera imagen)
const CAMPOS_INFLABLE = `i.id, i.nombre, i.descripcion, i.largo_m, i.ancho_m, i.alto_m,
    (SELECT url FROM inflable_imagenes WHERE inflable_id = i.id ORDER BY orden, id LIMIT 1) AS foto`;

// Inflables que se pueden elegir para una reserva de salón: están Disponibles y nadie los usa
async function disponiblesParaFecha(q, reservaId, fecha) {
    return q(
        `SELECT ${CAMPOS_INFLABLE}, i.precio_dia
         FROM inflables i
         WHERE i.estado_id = 1
           AND i.id NOT IN (SELECT inflable_id FROM reserva_salon_inflables WHERE reserva_salon_id = ?)
           AND NOT EXISTS (
               SELECT 1 FROM rentas_inflable ri
               WHERE ri.inflable_id = i.id AND ri.estado_reserva_id <> 4
                 AND ri.fecha_renta BETWEEN DATE_SUB(?, INTERVAL ? DAY) AND DATE_ADD(?, INTERVAL ? DAY))
           AND NOT EXISTS (
               SELECT 1 FROM reserva_salon_inflables x
               JOIN reservas_salon rr ON rr.id = x.reserva_salon_id
               WHERE x.inflable_id = i.id AND rr.estado_reserva_id <> 4 AND rr.id <> ?
                 AND rr.fecha_evento BETWEEN DATE_SUB(?, INTERVAL ? DAY) AND DATE_ADD(?, INTERVAL ? DAY))
         ORDER BY i.nombre`,
        [reservaId, fecha, DIAS_LIMPIEZA, fecha, DIAS_LIMPIEZA, reservaId, fecha, DIAS_LIMPIEZA, fecha, DIAS_LIMPIEZA]
    );
}

//Medidas
function medidasTexto(i) {
    if (!i.largo_m && !i.ancho_m && !i.alto_m) return 'Sin medidas';
    const n = v => v ? Number(v) + ' m' : '?';
    return n(i.largo_m) + ' × ' + n(i.ancho_m) + ' × ' + n(i.alto_m);
}

module.exports = { CAMPOS_INFLABLE, disponiblesParaFecha, medidasTexto };