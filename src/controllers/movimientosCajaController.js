const conexion = require('../Database/DB.js');
const { promisify } = require('util');
const query = promisify(conexion.query).bind(conexion);

const redondear = n => Math.round(n * 100) / 100;
const MAX_MONTO = 99999.99;

// "salida" saca dinero de la caja y "entrada" lo mete
const TIPOS = {
    salida: 'Préstamo o gasto',
    entrada: 'Ingreso extra'
};

function conectar() {
    return new Promise((ok, fallo) => {
        conexion.getConnection((err, con) => (err ? fallo(err) : ok(con)));
    });
}

// Caja abierta de este cajero (la más reciente)
async function sesionAbiertaDe(userId) {
    const filas = await query(
        `SELECT s.id, s.fondo_inicial, c.nombre AS caja
         FROM sesiones_caja s
         JOIN cajas c ON c.id = s.caja_id
         WHERE s.user_id = ? AND s.cerrada_en IS NULL
         ORDER BY s.id DESC LIMIT 1`,
        [userId]
    );
    return filas.length > 0 ? filas[0] : null;
}

exports.pagina = async (req, res) => {
    try {
        const sesion = await sesionAbiertaDe(req.user.id);
        if (!sesion) {
            return res.redirect('/panel?error=' + encodeURIComponent('Primero abre tu caja'));
        }

        const metodos = await query('SELECT id, nombre FROM metodos_pago ORDER BY id');

        // Lo que debe haber en el cajón ahorita (solo efectivo)
        const ef = await query(
            `SELECT COALESCE(SUM(mc.monto * tm.signo), 0) AS neto
             FROM movimientos_caja mc
             JOIN tipos_movimiento tm ON tm.id = mc.tipo_movimiento_id
             JOIN metodos_pago mp ON mp.id = mc.metodo_pago_id
             WHERE mc.sesion_caja_id = ? AND mp.nombre = 'Efectivo'`,
            [sesion.id]
        );
        const efectivoEnCaja = redondear(Number(sesion.fondo_inicial) + Number(ef[0].neto));

        // Movimientos manuales de este turno
        const movimientos = await query(
            `SELECT mc.id, mc.monto, mc.descripcion, mc.creado_en,
                    tm.nombre AS tipo, tm.signo, mp.nombre AS metodo
             FROM movimientos_caja mc
             JOIN tipos_movimiento tm ON tm.id = mc.tipo_movimiento_id
             JOIN metodos_pago mp ON mp.id = mc.metodo_pago_id
             WHERE mc.sesion_caja_id = ? AND tm.nombre IN (?, ?)
             ORDER BY mc.id DESC`,
            [sesion.id, TIPOS.salida, TIPOS.entrada]
        );

        res.render('movimientos_caja', {
            user: req.user,
            sesion,
            metodos,
            efectivoEnCaja,
            movimientos,
            error: req.query.error || null,
            ok: req.query.ok || null
        });
    } catch (error) {
        console.log(error);
        res.status(500).send('Error en el servidor');
    }
};


exports.registrar = async (req, res) => {
    const volver = msg => res.redirect('/caja/movimientos?error=' + encodeURIComponent(msg));
    const b = req.body;

    // Validar lo que mandó el formulario
    const nombreTipo = TIPOS[b.tipo];
    if (!nombreTipo) return volver('Elige si es una salida o una entrada de dinero');

    const metodoId = Number(b.metodo_pago_id);
    if (!Number.isInteger(metodoId) || metodoId <= 0) return volver('Elige el método de pago');

    const monto = redondear(Number(String(b.monto || '').trim()));
    if (!isFinite(monto) || monto <= 0) return volver('Escribe un monto mayor a cero');
    if (monto > MAX_MONTO) return volver('El monto máximo es $' + MAX_MONTO.toFixed(2));

    const motivo = String(b.descripcion || '').trim();
    if (motivo.length < 3 || motivo.length > 150) {
        return volver('El motivo debe tener entre 3 y 150 letras');
    }

    // Registrar dentro de una transacción
    const con = await conectar();
    const q = promisify(con.query).bind(con);
    try {
        await q('START TRANSACTION');

        // Primero se bloquea mi sesión de caja (evita dos registros al mismo tiempo)
        const ses = await q(
            `SELECT id, fondo_inicial FROM sesiones_caja
             WHERE user_id = ? AND cerrada_en IS NULL
             ORDER BY id DESC LIMIT 1 FOR UPDATE`,
            [req.user.id]
        );
        if (ses.length === 0) {
            await q('ROLLBACK');
            return res.redirect('/panel?error=' + encodeURIComponent('No tienes una caja abierta'));
        }
        const sesionId = ses[0].id;

        const metodo = await q('SELECT id, nombre FROM metodos_pago WHERE id = ?', [metodoId]);
        if (metodo.length === 0) {
            await q('ROLLBACK');
            return volver('Método de pago no válido');
        }

        const tipo = await q('SELECT id FROM tipos_movimiento WHERE nombre = ?', [nombreTipo]);
        if (tipo.length === 0) {
            await q('ROLLBACK');
            return volver('No existe el tipo de movimiento "' + nombreTipo + '" en la base de datos');
        }

        // Una salida en efectivo no puede ser mayor al efectivo que hay
        if (b.tipo === 'salida' && metodo[0].nombre === 'Efectivo') {
            const ef = await q(
                `SELECT COALESCE(SUM(mc.monto * tm.signo), 0) AS neto
                 FROM movimientos_caja mc
                 JOIN tipos_movimiento tm ON tm.id = mc.tipo_movimiento_id
                 JOIN metodos_pago mp ON mp.id = mc.metodo_pago_id
                 WHERE mc.sesion_caja_id = ? AND mp.nombre = 'Efectivo'`,
                [sesionId]
            );
            const disponible = redondear(Number(ses[0].fondo_inicial) + Number(ef[0].neto));
            if (monto > disponible) {
                await q('ROLLBACK');
                return volver('Solo hay $' + disponible.toFixed(2) + ' en efectivo en tu caja');
            }
        }

        await q(
            `INSERT INTO movimientos_caja
                (sesion_caja_id, tipo_movimiento_id, metodo_pago_id, monto, descripcion)
             VALUES (?, ?, ?, ?, ?)`,
            [sesionId, tipo[0].id, metodoId, monto, motivo]
        );

        await q('COMMIT');
        res.redirect('/caja/movimientos?ok=' + encodeURIComponent('Movimiento registrado'));
    } catch (error) {
        try { await q('ROLLBACK'); } catch (e) { /* nada */ }
        console.log(error);
        res.status(500).send('Error en el servidor');
    } finally {
        con.release();
    }
};