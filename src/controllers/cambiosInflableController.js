const conexion = require('../Database/DB.js');
const { promisify } = require('util');
const query = promisify(conexion.query).bind(conexion);
const getConnection = promisify(conexion.getConnection).bind(conexion);
const { inflablesLibres } = require('./rentasInflableController').helpers;
const { disponiblesParaFecha, medidasTexto } = require('../utils/inflablesDisponibles');

const aFecha = d => d.toLocaleDateString('en-CA');

// Los ve el admin y los cajeros de Salón de fiestas o Inflables (quienes atienden a los clientes)
async function permitido(req, res) {
    if (req.user.role === 'admin') return true;
    if (req.user.role === 'cajero') {
        const filas = await query(
            `SELECT c.nombre FROM asignaciones a
             JOIN cajas c ON c.id = a.caja_id
             WHERE a.user_id = ? AND a.fecha = ?`,
            [req.user.id, aFecha(new Date())]
        );
        if (filas.length > 0 && ['Salón de fiestas', 'Inflables'].includes(filas[0].nombre)) return true;
    }
    res.status(403).send('No tienes permiso para ver esta página');
    return false;
}

const SQL_CAMBIOS = `SELECT ci.id, ci.avisado, ci.avisado_en, ci.renta_inflable_id, ci.reserva_salon_id,
        ci.inflable_anterior_id, ci.inflable_nuevo_id,
        DATE_FORMAT(COALESCE(ri.fecha_renta, rs.fecha_evento), '%Y-%m-%d') AS fecha,
        ia.nombre AS anterior, inn.nombre AS nuevo,
        COALESCE(c1.nombre, c2.nombre) AS cliente,
        COALESCE(c1.telefono, c2.telefono) AS telefono,
        COALESCE(ri.estado_reserva_id, rs.estado_reserva_id) AS estado_reserva_id,
        IF(ci.inflable_nuevo_id IS NOT NULL, 0,
           IF(ci.renta_inflable_id IS NOT NULL,
              (ri.inflable_id = ci.inflable_anterior_id),
              EXISTS (SELECT 1 FROM reserva_salon_inflables x
                      WHERE x.reserva_salon_id = ci.reserva_salon_id
                        AND x.inflable_id = ci.inflable_anterior_id))) AS sin_resolver
     FROM cambios_inflable ci
     JOIN inflables ia ON ia.id = ci.inflable_anterior_id
     LEFT JOIN inflables inn ON inn.id = ci.inflable_nuevo_id
     LEFT JOIN rentas_inflable ri ON ri.id = ci.renta_inflable_id
     LEFT JOIN clientes c1 ON c1.id = ri.cliente_id
     LEFT JOIN reservas_salon rs ON rs.id = ci.reserva_salon_id
     LEFT JOIN clientes c2 ON c2.id = rs.cliente_id`;

const ORDEN = ' ORDER BY COALESCE(ri.fecha_renta, rs.fecha_evento), ci.id';

exports.pagina = async (req, res) => {
    try {
        if (!(await permitido(req, res))) return;
        const hoy = aFecha(new Date());

        const filas = await query(SQL_CAMBIOS + ORDEN);

        // Una reserva o renta cancelada ya no necesita nada
        const activas = filas.filter(f => f.estado_reserva_id !== 4);

        const pendientes = activas.filter(f =>
            (Number(f.sin_resolver) === 1 && f.fecha >= hoy) || (f.inflable_nuevo_id && !f.avisado && f.fecha >= hoy)
        );
        const hechos = filas
            .filter(f => f.inflable_nuevo_id && f.avisado)
            .sort((a, b) => new Date(b.avisado_en) - new Date(a.avisado_en))
            .slice(0, 20);

        res.render('cambios_inflable', {
            user: req.user, pendientes, hechos,
            mensaje: req.query.msg || null, error: req.query.error || null
        });
    } catch (error) {
        console.log(error);
        res.status(500).send('Error en el servidor');
    }
};

exports.avisado = async (req, res) => {
    try {
        if (!(await permitido(req, res))) return;
        const id = Number(req.params.id);
        if (!Number.isInteger(id)) return res.status(404).send('Cambio no encontrado');

        const u = await query(
            'UPDATE cambios_inflable SET avisado = 1, avisado_en = NOW() WHERE id = ? AND avisado = 0 AND inflable_nuevo_id IS NOT NULL',
            [id]
        );
        if (u.affectedRows === 0) {
            return res.redirect('/cambios-inflable?error=' + encodeURIComponent('Ese aviso ya estaba marcado o no existe'));
        }
        res.redirect('/cambios-inflable?msg=' + encodeURIComponent('Listo, quedó marcado como avisado'));
    } catch (error) {
        console.log(error);
        res.status(500).send('Error en el servidor');
    }
};

// Inflables libres para la fecha de ese cambio
async function librosPara(q, c) {
    return c.renta_inflable_id
        ? inflablesLibres(q, c.fecha, c.renta_inflable_id)
        : disponiblesParaFecha(q, c.reserva_salon_id, c.fecha);
}

exports.elegirPagina = async (req, res) => {
    try {
        if (!(await permitido(req, res))) return;
        const id = Number(req.params.id);
        if (!Number.isInteger(id)) return res.status(404).send('Cambio no encontrado');

        const filas = await query(SQL_CAMBIOS + ' WHERE ci.id = ?', [id]);
        if (filas.length === 0) return res.status(404).send('Cambio no encontrado');
        const c = filas[0];

        if (Number(c.sin_resolver) !== 1 || c.estado_reserva_id !== 1) {
            return res.redirect('/cambios-inflable?error=' + encodeURIComponent('Ese cambio ya no necesita elegir inflable'));
        }

        const libres = await librosPara(query, c);
        res.render('cambio_elegir', {
            user: req.user, cambio: c,
            libres: libres.map(i => ({
                id: i.id, nombre: i.nombre, descripcion: i.descripcion, foto: i.foto,
                medidas: medidasTexto(i), precio: Number(i.precio_dia)
            })),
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
    const volver = msg => res.redirect('/cambios-inflable/' + id + '/elegir?error=' + encodeURIComponent(msg));
    try {
        if (!(await permitido(req, res))) return;
        if (!Number.isInteger(id)) return res.status(404).send('Cambio no encontrado');
        const inflableId = Number(req.body.inflable_id);
        if (!Number.isInteger(inflableId) || inflableId <= 0) return volver('Elige un inflable de la lista');

        cn = await getConnection();
        q = promisify(cn.query).bind(cn);
        await q('START TRANSACTION');

        // Primero los bloqueos y después las lecturas
        await q('SELECT id FROM inflables WHERE id = ? FOR UPDATE', [inflableId]);
        const bloqueado = await q(
            'SELECT id, renta_inflable_id, reserva_salon_id FROM cambios_inflable WHERE id = ? FOR UPDATE', [id]
        );
        if (bloqueado.length === 0) { await q('ROLLBACK'); return res.status(404).send('Cambio no encontrado'); }
        if (bloqueado[0].renta_inflable_id) {
            await q('SELECT id FROM rentas_inflable WHERE id = ? FOR UPDATE', [bloqueado[0].renta_inflable_id]);
        } else {
            await q('SELECT id FROM reservas_salon WHERE id = ? FOR UPDATE', [bloqueado[0].reserva_salon_id]);
        }

        const filas = await q(SQL_CAMBIOS + ' WHERE ci.id = ?', [id]);
        const c = filas[0];
        if (!c || Number(c.sin_resolver) !== 1 || c.estado_reserva_id !== 1) {
            await q('ROLLBACK');
            return res.redirect('/cambios-inflable?error=' + encodeURIComponent('Ese cambio ya no necesita elegir inflable'));
        }

        const libres = await librosPara(q, c);
        const elegido = libres.find(i => i.id === inflableId);
        if (!elegido) {
            await q('ROLLBACK');
            return volver('Ese inflable ya no está disponible para el ' + c.fecha.split('-').reverse().join('/') + '. Elige otro');
        }

        if (c.renta_inflable_id) {
            await q('UPDATE rentas_inflable SET inflable_id = ? WHERE id = ?', [inflableId, c.renta_inflable_id]);
        } else {
            await q(
                'UPDATE reserva_salon_inflables SET inflable_id = ? WHERE reserva_salon_id = ? AND inflable_id = ?',
                [inflableId, c.reserva_salon_id, c.inflable_anterior_id]
            );
        }
        await q(
            'UPDATE cambios_inflable SET inflable_nuevo_id = ?, avisado = 1, avisado_en = NOW() WHERE id = ?',
            [inflableId, id]
        );
        await q('COMMIT');

        res.redirect('/cambios-inflable?msg=' + encodeURIComponent(
            'Listo: ' + c.anterior + ' → ' + elegido.nombre + ' para ' + c.cliente + ', sin costo'
        ));
    } catch (error) {
        if (q) { try { await q('ROLLBACK'); } catch (e) { /* nada */ } }
        console.log(error);
        if (!res.headersSent) res.status(500).send('Error en el servidor');
    } finally {
        if (cn) cn.release();
    }
};