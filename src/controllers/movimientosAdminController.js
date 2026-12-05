const conexion = require('../Database/DB.js');
const { promisify } = require('util');
const query = promisify(conexion.query).bind(conexion);

const LIMITE = 500;

function hoyTexto() {
    const d = new Date();
    const dos = n => String(n).padStart(2, '0');
    return d.getFullYear() + '-' + dos(d.getMonth() + 1) + '-' + dos(d.getDate());
}

// Acepta solo fechas reales con formato AAAA-MM-DD
function fechaValida(txt) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(txt)) return false;
    const d = new Date(txt + 'T00:00:00');
    return !isNaN(d.getTime()) && d.toISOString().slice(0, 10) === txt;
}

function idONulo(valor) {
    const n = Number(valor);
    return Number.isInteger(n) && n > 0 ? n : null;
}

exports.pagina = async (req, res) => {
    try {
        const q = req.query;
        let error = null;

        // Fechas: si no vienen en la URL, se usa hoy. Si vienen vacías, no se filtra por fecha
        let desde = 'desde' in q ? String(q.desde).trim() : hoyTexto();
        let hasta = 'hasta' in q ? String(q.hasta).trim() : hoyTexto();

        if (desde !== '' && !fechaValida(desde)) { error = 'La fecha "desde" no es válida'; desde = hoyTexto(); }
        if (hasta !== '' && !fechaValida(hasta)) { error = 'La fecha "hasta" no es válida'; hasta = hoyTexto(); }
        if (desde !== '' && hasta !== '' && desde > hasta) {
            error = 'La fecha "desde" no puede ser mayor que "hasta"';
            desde = hasta;
        }

        const cajaId = idONulo(q.caja);
        const tipoId = idONulo(q.tipo);
        const metodoId = idONulo(q.metodo);

        // Se arma el WHERE solo con los filtros que se usaron
        const where = [];
        const params = [];
        if (cajaId)   { where.push('s.caja_id = ?');             params.push(cajaId); }
        if (tipoId)   { where.push('mc.tipo_movimiento_id = ?'); params.push(tipoId); }
        if (metodoId) { where.push('mc.metodo_pago_id = ?');     params.push(metodoId); }
        if (desde)    { where.push('mc.creado_en >= ?');         params.push(desde + ' 00:00:00'); }
        if (hasta)    { where.push('mc.creado_en < DATE_ADD(?, INTERVAL 1 DAY)'); params.push(hasta + ' 00:00:00'); }
        const filtro = where.length > 0 ? 'WHERE ' + where.join(' AND ') : '';

        const base = `
            FROM movimientos_caja mc
            JOIN tipos_movimiento tm ON tm.id = mc.tipo_movimiento_id
            JOIN metodos_pago mp ON mp.id = mc.metodo_pago_id
            JOIN sesiones_caja s ON s.id = mc.sesion_caja_id
            JOIN cajas c ON c.id = s.caja_id
            JOIN users u ON u.id = s.user_id
            ${filtro}`;

        const sumas = `
            COALESCE(SUM(CASE WHEN tm.signo > 0 THEN mc.monto END), 0) AS entradas,
            COALESCE(SUM(CASE WHEN tm.signo < 0 THEN mc.monto END), 0) AS salidas,
            COUNT(*) AS cantidad`;

        const [total, porCaja, porMetodo, movimientos, cajas, tipos, metodos] = await Promise.all([
            query(`SELECT ${sumas} ${base}`, params),
            query(`SELECT c.nombre AS nombre, ${sumas} ${base} GROUP BY c.id, c.nombre ORDER BY c.nombre`, params),
            query(`SELECT mp.nombre AS nombre, ${sumas} ${base} GROUP BY mp.id, mp.nombre ORDER BY mp.nombre`, params),
            query(
                `SELECT mc.id, mc.monto, mc.descripcion, mc.creado_en,
                        mc.pedido_id, mc.reserva_salon_id, mc.renta_inflable_id,
                        tm.nombre AS tipo, tm.signo, mp.nombre AS metodo,
                        c.nombre AS caja, u.name AS cajero
                 ${base}
                 ORDER BY mc.id DESC
                 LIMIT ${LIMITE}`,
                params
            ),
            query('SELECT id, nombre FROM cajas ORDER BY nombre'),
            query('SELECT id, nombre FROM tipos_movimiento ORDER BY nombre'),
            query('SELECT id, nombre FROM metodos_pago ORDER BY id')
        ]);

        // Se agrega el neto (entradas - salidas) a cada fila de totales
        const conNeto = fila => {
            const entradas = Number(fila.entradas);
            const salidas = Number(fila.salidas);
            return {
                nombre: fila.nombre,
                cantidad: fila.cantidad,
                entradas,
                salidas,
                neto: Math.round((entradas - salidas) * 100) / 100
            };
        };

        res.render('movimientos_admin', {
            user: req.user,
            error,
            filtros: { caja: cajaId, tipo: tipoId, metodo: metodoId, desde, hasta },
            total: conNeto(total[0]),
            porCaja: porCaja.map(conNeto),
            porMetodo: porMetodo.map(conNeto),
            movimientos,
            limite: LIMITE,
            cajas, tipos, metodos
        });
    } catch (error) {
        console.log(error);
        res.status(500).send('Error en el servidor');
    }
};