const conexion = require('../Database/DB.js');
const { promisify } = require('util');
const query = promisify(conexion.query).bind(conexion);

const redondear = n => Math.round(n * 100) / 100;

// Junta el estado actual de todas las cajas
async function armarSaldos() {
    const [cajas, metodos, sesiones, movs] = await Promise.all([
        query('SELECT id, nombre, activa FROM cajas ORDER BY id'),
        query('SELECT id, nombre FROM metodos_pago ORDER BY id'),
        query(
            `SELECT s.id, s.caja_id, s.abierta_en, s.fondo_inicial, u.name AS cajero
             FROM sesiones_caja s
             JOIN users u ON u.id = s.user_id
             WHERE s.cerrada_en IS NULL
             ORDER BY s.id`
        ),
        // Entradas y salidas por método, solo de las sesiones abiertas
        query(
            `SELECT mc.sesion_caja_id, mp.nombre AS metodo,
                    COALESCE(SUM(CASE WHEN tm.signo > 0 THEN mc.monto END), 0) AS entradas,
                    COALESCE(SUM(CASE WHEN tm.signo < 0 THEN mc.monto END), 0) AS salidas
             FROM movimientos_caja mc
             JOIN tipos_movimiento tm ON tm.id = mc.tipo_movimiento_id
             JOIN metodos_pago mp ON mp.id = mc.metodo_pago_id
             WHERE mc.sesion_caja_id IN (SELECT id FROM sesiones_caja WHERE cerrada_en IS NULL)
             GROUP BY mc.sesion_caja_id, mp.id, mp.nombre`
        )
    ]);

    // porSesion[idSesion][metodo] = { entradas, salidas }
    const porSesion = {};
    movs.forEach(m => {
        if (!porSesion[m.sesion_caja_id]) porSesion[m.sesion_caja_id] = {};
        porSesion[m.sesion_caja_id][m.metodo] = {
            entradas: Number(m.entradas),
            salidas: Number(m.salidas)
        };
    });

    let efectivoEnCajones = 0;
    const netoPorMetodo = {};   // solo métodos que no son efectivo
    metodos.forEach(m => { netoPorMetodo[m.nombre] = 0; });

    const resultado = [];
    cajas.forEach(caja => {
        const susSesiones = sesiones.filter(s => s.caja_id === caja.id);
        // Una caja desactivada solo se muestra si todavía tiene un turno abierto
        if (!caja.activa && susSesiones.length === 0) return;

        const listaSesiones = susSesiones.map(s => {
            const fondo = Number(s.fondo_inicial);
            const datos = porSesion[s.id] || {};

            const filas = metodos.map(m => {
                const d = datos[m.nombre] || { entradas: 0, salidas: 0 };
                const neto = redondear(d.entradas - d.salidas);
                if (m.nombre !== 'Efectivo') netoPorMetodo[m.nombre] += neto;
                return { metodo: m.nombre, entradas: d.entradas, salidas: d.salidas, neto };
            });

            const efectivo = filas.find(f => f.metodo === 'Efectivo');
            const efectivoEnCaja = redondear(fondo + (efectivo ? efectivo.neto : 0));
            efectivoEnCajones += efectivoEnCaja;

            return {
                id: s.id,
                cajero: s.cajero,
                abierta_en: s.abierta_en,
                fondo,
                efectivoEnCaja,
                metodos: filas
            };
        });

        resultado.push({
            id: caja.id,
            nombre: caja.nombre,
            abierta: listaSesiones.length > 0,
            sesiones: listaSesiones
        });
    });

    return {
        actualizado: new Date().toISOString(),
        totales: {
            efectivoEnCajones: redondear(efectivoEnCajones),
            otrosMetodos: Object.keys(netoPorMetodo)
                .filter(nombre => nombre !== 'Efectivo')
                .map(nombre => ({ metodo: nombre, neto: redondear(netoPorMetodo[nombre]) })),
            cajasAbiertas: resultado.filter(c => c.abierta).length,
            cajasTotal: resultado.length
        },
        cajas: resultado
    };
}

// GET /saldos: la pantalla
exports.pagina = (req, res) => {
    res.render('saldos', { user: req.user });
};

// GET /saldos/datos: el JSON que consulta la pantalla cada 10 segundos
exports.datos = async (req, res) => {
    try {
        res.set('Cache-Control', 'no-store');
        res.json(await armarSaldos());
    } catch (error) {
        console.log(error);
        res.status(500).json({ error: 'Error en el servidor' });
    }
};