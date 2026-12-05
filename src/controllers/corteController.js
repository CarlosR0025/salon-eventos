const conexion = require('../Database/DB.js');
const { promisify } = require('util');
const query = promisify(conexion.query).bind(conexion);
const { SIN_PAGAR } = require('./pedidosController').helpers;

const redondear = n => Math.round(n * 100) / 100;

// Junta todo lo que se necesita para mostrar el corte de UNA sesión de caja
async function armarCorte(sesionId) {
    const sesiones = await query(
        `SELECT s.id, s.user_id, s.abierta_en, s.cerrada_en, s.fondo_inicial, s.efectivo_contado,
                c.nombre AS caja, u.name AS cajero
         FROM sesiones_caja s
         JOIN cajas c ON c.id = s.caja_id
         JOIN users u ON u.id = s.user_id
         WHERE s.id = ?`,
        [sesionId]
    );
    if (sesiones.length === 0) return null;
    const s = sesiones[0];

    // Movimientos agrupados por concepto y método de pago
    const movimientos = await query(
        `SELECT tm.nombre AS tipo, tm.signo, mp.nombre AS metodo,
                COUNT(*) AS cantidad, SUM(mc.monto) AS total
         FROM movimientos_caja mc
         JOIN tipos_movimiento tm ON tm.id = mc.tipo_movimiento_id
         JOIN metodos_pago mp ON mp.id = mc.metodo_pago_id
         WHERE mc.sesion_caja_id = ?
         GROUP BY tm.nombre, tm.signo, mp.nombre
         ORDER BY tm.nombre, mp.nombre`,
        [sesionId]
    );
    movimientos.forEach(m => { m.total = Number(m.total); });

    // Solo el EFECTIVO afecta lo que debe haber en el cajón
    const efectivoNeto = redondear(
        movimientos.filter(m => m.metodo === 'Efectivo').reduce((suma, m) => suma + m.signo * m.total, 0)
    );
    const fondo = Number(s.fondo_inicial);
    const esperado = redondear(fondo + efectivoNeto);
    const ventas = redondear(
        movimientos.filter(m => m.tipo === 'Venta').reduce((suma, m) => suma + m.total, 0)
    );

    // Pedidos que todavía no se cobran ni se cancelan
    const pend = await query(
        `SELECT COUNT(*) AS n FROM pedidos p
         WHERE p.sesion_caja_id = ? AND p.estado_id <> 4 AND ${SIN_PAGAR}`,
        [sesionId]
    );

    const contado = s.efectivo_contado === null ? null : Number(s.efectivo_contado);
    return {
        s, movimientos, fondo, efectivoNeto, esperado, ventas,
        pendientes: pend[0].n,
        contado,
        diferencia: contado === null ? null : redondear(contado - esperado)
    };
}

// Sesión de caja abierta POR ESTE usuario (la más reciente)
async function sesionAbiertaDe(userId) {
    const filas = await query(
        'SELECT id FROM sesiones_caja WHERE user_id = ? AND cerrada_en IS NULL ORDER BY id DESC LIMIT 1',
        [userId]
    );
    return filas.length > 0 ? filas[0].id : null;
}

//pantalla para cerrar MI caja abierta
exports.pantalla = async (req, res) => {
    try {
        const id = await sesionAbiertaDe(req.user.id);
        if (!id) return res.redirect('/panel?error=' + encodeURIComponent('No tienes una caja abierta'));

        const corte = await armarCorte(id);
        res.render('corte', { user: req.user, corte, error: req.query.error || null });
    } catch (error) {
        console.log(error);
        res.status(500).send('Error en el servidor');
    }
};

//cierra la caja con el efectivo contado
exports.cerrar = async (req, res) => {
    const volver = msg => res.redirect('/corte?error=' + encodeURIComponent(msg));
    try {
        const id = await sesionAbiertaDe(req.user.id);
        if (!id) return res.redirect('/panel?error=' + encodeURIComponent('No tienes una caja abierta'));

        // Todo se recalcula aquí; no se confía en lo que mande el navegador
        const corte = await armarCorte(id);
        if (corte.pendientes > 0) {
            return volver('Tienes ' + corte.pendientes + ' pedido(s) sin cobrar. Cóbralos o cancélalos antes de cerrar la caja');
        }

        const texto = String(req.body.efectivo_contado || '').trim();
        const contado = Number(texto);
        if (texto === '' || isNaN(contado) || contado < 0) {
            return volver('Escribe el efectivo contado');
        }

        const r = await query(
            'UPDATE sesiones_caja SET cerrada_en = NOW(), efectivo_contado = ? WHERE id = ? AND cerrada_en IS NULL',
            [redondear(contado), id]
        );
        if (r.affectedRows === 0) return volver('Esta caja ya estaba cerrada');

        res.redirect('/corte/' + id);
    } catch (error) {
        console.log(error);
        res.status(500).send('Error en el servidor');
    }
};

//ver un corte (el cajero solo los suyos; el admin, todos)
exports.ver = async (req, res) => {
    try {
        const corte = await armarCorte(Number(req.params.id));
        if (!corte) return res.status(404).send('Corte no encontrado');
        if (req.user.role === 'cajero' && corte.s.user_id !== req.user.id) {
            return res.status(403).send('No tienes acceso a este corte');
        }
        res.render('corte', { user: req.user, corte, error: null });
    } catch (error) {
        console.log(error);
        res.status(500).send('Error en el servidor');
    }
};

//lista de todas las sesiones de caja (admin)
exports.lista = async (req, res) => {
    try {
        const cortes = await query(
            `SELECT s.id, s.abierta_en, s.cerrada_en, s.fondo_inicial, s.efectivo_contado,
                    c.nombre AS caja, u.name AS cajero,
                    s.fondo_inicial + COALESCE((
                        SELECT SUM(mc.monto * tm.signo)
                        FROM movimientos_caja mc
                        JOIN tipos_movimiento tm ON tm.id = mc.tipo_movimiento_id
                        JOIN metodos_pago mp ON mp.id = mc.metodo_pago_id
                        WHERE mc.sesion_caja_id = s.id AND mp.nombre = 'Efectivo'
                    ), 0) AS esperado
             FROM sesiones_caja s
             JOIN cajas c ON c.id = s.caja_id
             JOIN users u ON u.id = s.user_id
             ORDER BY s.id DESC
             LIMIT 100`
        );
        res.render('cortes', { user: req.user, cortes });
    } catch (error) {
        console.log(error);
        res.status(500).send('Error en el servidor');
    }
};

