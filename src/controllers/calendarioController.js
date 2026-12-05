const conexion = require('../Database/DB.js');
const { promisify } = require('util');
const query = promisify(conexion.query).bind(conexion);

const dos = n => String(n).padStart(2, '0');
const MESES = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio',
               'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
const ESTADOS = { 1: 'Reservada', 2: 'En curso', 3: 'Finalizada' };

function hoyTexto() {
    const d = new Date();
    return d.getFullYear() + '-' + dos(d.getMonth() + 1) + '-' + dos(d.getDate());
}

// GET /calendario (solo admin)
exports.pagina = async (req, res) => {
    try {
        
        let mes = String(req.query.mes || '');
        if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(mes)) mes = hoyTexto().slice(0, 7);
        const ver = ['todo', 'salones', 'inflables'].includes(req.query.ver) ? req.query.ver : 'todo';

        const [anio, numMes] = mes.split('-').map(Number);
        const inicio = mes + '-01';
        const siguiente = numMes === 12 ? (anio + 1) + '-01' : anio + '-' + dos(numMes + 1);
        const fin = siguiente + '-01';
        const anterior = numMes === 1 ? (anio - 1) + '-12' : anio + '-' + dos(numMes - 1);

        const porDia = {};   
        const agregar = (fecha, evento) => {
            if (!porDia[fecha]) porDia[fecha] = [];
            porDia[fecha].push(evento);
        };

        
        if (ver !== 'inflables') {
            const reservas = await query(
                `SELECT r.id, DATE_FORMAT(r.fecha_evento, '%Y-%m-%d') AS fecha,
                        TIME_FORMAT(r.hora_inicio, '%H:%i') AS inicio,
                        TIME_FORMAT(r.hora_fin, '%H:%i') AS fin,
                        r.num_personas, r.estado_reserva_id,
                        sa.nombre AS salon, cl.nombre AS cliente
                 FROM reservas_salon r
                 JOIN salones sa ON sa.id = r.salon_id
                 JOIN clientes cl ON cl.id = r.cliente_id
                 WHERE r.fecha_evento >= ? AND r.fecha_evento < ?
                   AND r.estado_reserva_id <> 4
                 ORDER BY r.hora_inicio`,
                [inicio, fin]
            );
            reservas.forEach(r => agregar(r.fecha, {
                tipo: 'salon',
                titulo: r.salon,
                detalle: r.cliente + ' · ' + r.inicio + ' a ' + r.fin + ' · ' + r.num_personas + ' personas',
                estado: ESTADOS[r.estado_reserva_id] || '',
                enlace: '/reservas/' + r.id
            }));
        }

        
        if (ver !== 'salones') {
            //Rentas a domicilio
            const rentas = await query(
                `SELECT rn.id, DATE_FORMAT(rn.fecha_renta, '%Y-%m-%d') AS fecha,
                        rn.inflable_id, rn.direccion_entrega, rn.estado_reserva_id,
                        i.nombre AS inflable, cl.nombre AS cliente
                 FROM rentas_inflable rn
                 JOIN inflables i ON i.id = rn.inflable_id
                 JOIN clientes cl ON cl.id = rn.cliente_id
                 WHERE rn.fecha_renta >= ? AND rn.fecha_renta < ?
                   AND rn.estado_reserva_id <> 4`,
                [inicio, fin]
            );
            rentas.forEach(r => agregar(r.fecha, {
                tipo: 'inflable',
                inflableId: r.inflable_id,
                titulo: r.inflable + ' (renta a domicilio)',
                detalle: r.cliente + ' · ' + r.direccion_entrega,
                estado: ESTADOS[r.estado_reserva_id] || '',
                enlace: '/rentas-inflables/' + r.id + '/pagos'
            }));

            // Brincolines incluidos en una reserva de salón
            const incluidos = await query(
                `SELECT r.id AS reserva_id, DATE_FORMAT(r.fecha_evento, '%Y-%m-%d') AS fecha,
                        rsi.inflable_id, r.estado_reserva_id,
                        i.nombre AS inflable, sa.nombre AS salon
                 FROM reserva_salon_inflables rsi
                 JOIN reservas_salon r ON r.id = rsi.reserva_salon_id
                 JOIN inflables i ON i.id = rsi.inflable_id
                 JOIN salones sa ON sa.id = r.salon_id
                 WHERE r.fecha_evento >= ? AND r.fecha_evento < ?
                   AND r.estado_reserva_id <> 4`,
                [inicio, fin]
            );
            incluidos.forEach(r => agregar(r.fecha, {
                tipo: 'inflable',
                inflableId: r.inflable_id,
                titulo: r.inflable + ' (en salón)',
                detalle: 'Incluido en la reserva #' + r.reserva_id + ' · ' + r.salon,
                estado: ESTADOS[r.estado_reserva_id] || '',
                enlace: '/reservas/' + r.reserva_id
            }));
        }

        // Inflables disponibles en el catálogo
        const inflables = await query(
            'SELECT id, nombre FROM inflables WHERE estado_id = 1 ORDER BY nombre'
        );

        // Cuadrícula del mes
        const primerDia = new Date(Date.UTC(anio, numMes - 1, 1));
        const huecos = (primerDia.getUTCDay() + 6) % 7;
        const diasMes = new Date(Date.UTC(anio, numMes, 0)).getUTCDate();

        const celdas = [];
        for (let i = 0; i < huecos; i++) celdas.push(null);
        for (let d = 1; d <= diasMes; d++) {
            const fecha = mes + '-' + dos(d);
            const lista = porDia[fecha] || [];
            celdas.push({
                dia: d,
                fecha,
                salones: lista.filter(e => e.tipo === 'salon').length,
                inflables: lista.filter(e => e.tipo === 'inflable').length
            });
        }
        while (celdas.length % 7 !== 0) celdas.push(null);

        
        const datosJson = JSON.stringify({ porDia, inflables, ver }).replace(/</g, '\\u003c');

        res.render('calendario', {
            user: req.user,
            titulo: MESES[numMes - 1] + ' ' + anio,
            mes, anterior, siguiente, ver,
            hoy: hoyTexto(),
            celdas,
            datosJson
        });
    } catch (error) {
        console.log(error);
        res.status(500).send('Error en el servidor');
    }
};