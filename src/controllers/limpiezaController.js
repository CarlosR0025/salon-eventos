const conexion = require('../Database/DB.js');
const { promisify } = require('util');
const query = promisify(conexion.query).bind(conexion);
const { enviarVencidos, iniciarAutomatico } = require('../utils/limpieza');

// Al cargar este archivo (cuando arranca el servidor) empieza la revisión automática:
// cada pocos minutos manda a limpieza los salones e inflables cuyo evento ya terminó.
iniciarAutomatico();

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

// Solo limpieza y admin
function permitido(req, res) {
    if (!['limpieza', 'admin'].includes(req.user.role)) {
        res.status(403).send('No tienes permiso para ver esta página');
        return false;
    }
    return true;
}

exports.pagina = async (req, res) => {
    if (!permitido(req, res)) return;
    try {
        // Antes de mostrar la lista, se manda a limpieza lo que ya terminó
        try { await enviarVencidos(); } catch (e) { console.log('Limpieza automática:', e.message); }

        const hoy = hoyTexto();

        const pendientes = await query(
            `SELECT l.id, l.enviada_en, l.reserva_salon_id, l.renta_inflable_id,
                    l.condicion, l.reporte, l.revisada_en,
                    DATE_FORMAT(l.disponible_desde, '%Y-%m-%d') AS desde,
                    COALESCE(sa.nombre, i.nombre) AS recurso,
                    IF(l.salon_id IS NULL, 'Inflable', 'Salón') AS tipo
             FROM limpiezas l
             LEFT JOIN salones sa ON sa.id = l.salon_id
             LEFT JOIN inflables i ON i.id = l.inflable_id
             WHERE l.limpiada_en IS NULL
             ORDER BY l.enviada_en`
        );
        // Solo se puede dar de alta cuando ya pasaron los días de limpieza
        pendientes.forEach(p => { p.puede = !p.desde || p.desde <= hoy; });

        const historial = await query(
            `SELECT l.id, l.enviada_en, l.limpiada_en, l.observaciones, l.condicion, l.reporte,
                    COALESCE(sa.nombre, i.nombre) AS recurso,
                    IF(l.salon_id IS NULL, 'Inflable', 'Salón') AS tipo,
                    u.name AS limpio_por
             FROM limpiezas l
             LEFT JOIN salones sa ON sa.id = l.salon_id
             LEFT JOIN inflables i ON i.id = l.inflable_id
             LEFT JOIN users u ON u.id = l.limpiada_por
             WHERE l.limpiada_en IS NOT NULL
             ORDER BY l.limpiada_en DESC
             LIMIT 20`
        );

        res.render('limpieza', {
            user: req.user,
            pendientes, historial,
            error: req.query.error || null,
            ok: req.query.ok || null
        });
    } catch (error) {
        console.log(error);
        res.status(500).send('Error en el servidor');
    }
};


// Con esta revisión se habilita la garantía para la caja del evento (se puede corregir mientras no se dé de alta).
exports.revisar = async (req, res) => {
    if (!permitido(req, res)) return;
    const volver = msg => res.redirect('/limpieza?error=' + encodeURIComponent(msg));
    try {
        const id = Number(req.params.id);
        if (!Number.isInteger(id) || id <= 0) return volver('Limpieza no válida');

        const condicion = Number(req.body.condicion);
        const reporte = String(req.body.reporte || '').trim();
        if (![1, 2].includes(condicion)) return volver('Elige si llegó en buen estado o con daños');
        if (reporte.length > 255) return volver('El reporte puede tener máximo 255 letras');
        if (condicion === 2 && reporte.length < 5) return volver('Describe los daños (mínimo 5 letras)');

        const r = await query(
            `UPDATE limpiezas SET condicion = ?, reporte = ?, revisada_en = NOW(), revisada_por = ?
             WHERE id = ? AND limpiada_en IS NULL`,
            [condicion, reporte === '' ? null : reporte, req.user.id, id]
        );
        if (r.affectedRows === 0) return volver('Esa limpieza no existe o ya se dio de alta');

        res.redirect('/limpieza?ok=' + encodeURIComponent('Revisión guardada. La caja del evento ya puede decidir la garantía'));
    } catch (error) {
        console.log(error);
        res.status(500).send('Error en el servidor');
    }
};


exports.terminar = async (req, res) => {
    if (!permitido(req, res)) return;
    const volver = msg => res.redirect('/limpieza?error=' + encodeURIComponent(msg));

    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) return volver('Limpieza no válida');

    const obs = String(req.body.observaciones || '').trim();
    if (obs.length > 255) return volver('Las observaciones pueden tener máximo 255 letras');

    let con;
    try {
        con = await conectar();
        const q = promisify(con.query).bind(con);
        await q('START TRANSACTION');

        const l = await q(
            `SELECT id, salon_id, inflable_id, limpiada_en, revisada_en,
                    DATE_FORMAT(disponible_desde, '%Y-%m-%d') AS desde
             FROM limpiezas WHERE id = ? FOR UPDATE`,
            [id]
        );
        if (l.length === 0) { await q('ROLLBACK'); return volver('Limpieza no encontrada'); }
        if (l[0].limpiada_en) { await q('ROLLBACK'); return volver('Esta limpieza ya estaba marcada como terminada'); }
        if (!l[0].revisada_en) { await q('ROLLBACK'); return volver('Primero registra la revisión: en buen estado o con daños'); }

        // Los días de limpieza deben cumplirse completos antes de dar de alta
        if (l[0].desde && l[0].desde > hoyTexto()) {
            await q('ROLLBACK');
            return volver('Todavía no se puede dar de alta: se podrá a partir del ' + l[0].desde.split('-').reverse().join('/'));
        }

        const tabla = l[0].salon_id ? 'salones' : 'inflables';
        const recursoId = l[0].salon_id || l[0].inflable_id;

        const rec = await q('SELECT estado_id FROM ' + tabla + ' WHERE id = ? FOR UPDATE', [recursoId]);
        // Solo vuelve a Disponible si estaba En limpieza (uno dado de baja no se toca)
        if (rec.length > 0 && rec[0].estado_id === 2) {
            await q('UPDATE ' + tabla + ' SET estado_id = 1 WHERE id = ?', [recursoId]);
        }

        await q(
            'UPDATE limpiezas SET limpiada_en = NOW(), limpiada_por = ?, observaciones = ? WHERE id = ?',
            [req.user.id, obs === '' ? null : obs, id]
        );

        await q('COMMIT');
        res.redirect('/limpieza?ok=' + encodeURIComponent('Listo, ya quedó disponible'));
    } catch (error) {
        if (con) { try { await promisify(con.query).bind(con)('ROLLBACK'); } catch (e) { /* nada */ } }
        console.log(error);
        res.status(500).send('Error en el servidor');
    } finally {
        if (con) con.release();
    }
};