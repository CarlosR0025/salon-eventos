const conexion = require('../Database/DB.js');
const { promisify } = require('util');
const query = promisify(conexion.query).bind(conexion);
const { pendientes } = require('../utils/garantias');

//muestra el panel del usuario
exports.mostrar = async (req, res) => {
    try {
        // Fecha de hoy y zona horaria
        const hoy = new Date().toLocaleDateString('en-CA');

        // Caja que le tocó hoy a este usuario
        const filas = await query(
            'SELECT c.id, c.nombre FROM asignaciones a JOIN cajas c ON c.id = a.caja_id WHERE a.user_id = ? AND a.fecha = ?',
            [req.user.id, hoy]
        );
        const cajaHoy = filas.length > 0 ? filas[0].nombre : null;

        // Si tiene caja, buscamos si ya hay una sesión abierta de esa caja
        let sesion = null;
        if (filas.length > 0) {
            const abiertas = await query(
                'SELECT id, user_id, abierta_en, fondo_inicial FROM sesiones_caja WHERE caja_id = ? AND cerrada_en IS NULL',
                [filas[0].id]
            );
            sesion = abiertas.length > 0 ? abiertas[0] : null;
        }

        // Contadores del dashboard (solo para el admin)
        let stats = null;
        if (req.user.role === 'admin') {
            const empleados = await query(
                "SELECT COUNT(*) AS n FROM users u JOIN roles r ON r.id = u.role_id WHERE u.activo = 1 AND r.nombre <> 'admin'"
            );
            const productos = await query('SELECT COUNT(*) AS n FROM productos WHERE activo = 1');
            const cajas = await query('SELECT COUNT(*) AS n FROM sesiones_caja WHERE cerrada_en IS NULL');
            const pedidos = await query('SELECT COUNT(*) AS n FROM pedidos WHERE DATE(creado_en) = CURDATE()');
            stats = {
                empleados: empleados[0].n,
                productos: productos[0].n,
                cajas: cajas[0].n,
                pedidos: pedidos[0].n
            };
        }

        // Resumen para el encargado de limpieza: lo que espera limpieza y lo que ya se puede dar de alta
        let limpieza = null;
        if (req.user.role === 'limpieza') {
            const lista = await query(
                `SELECT l.id, DATE_FORMAT(l.disponible_desde, '%Y-%m-%d') AS desde,
                        COALESCE(sa.nombre, i.nombre) AS recurso,
                        IF(l.salon_id IS NULL, 'Inflable', 'Salón') AS tipo
                 FROM limpiezas l
                 LEFT JOIN salones sa ON sa.id = l.salon_id
                 LEFT JOIN inflables i ON i.id = l.inflable_id
                 WHERE l.limpiada_en IS NULL
                 ORDER BY l.disponible_desde, l.enviada_en`
            );
            lista.forEach(p => { p.puede = !p.desde || p.desde <= hoy; });
            limpieza = {
                total: lista.length,
                listos: lista.filter(p => p.puede).length,
                lista: lista.slice(0, 5)
            };
        }

        // Garantías: las que ya puede decidir la caja de hoy (limpieza ya revisó) y las que siguen en espera
        let garantias = null;
        if (req.user.role === 'cajero' && ['Salón de fiestas', 'Inflables'].includes(cajaHoy)) {
            const lista = await pendientes(query, { reservas: cajaHoy === 'Salón de fiestas', rentas: cajaHoy === 'Inflables' });
            garantias = {
                habilitadas: lista.filter(g => g.habilitada).length,
                espera: lista.filter(g => !g.habilitada).length
            };
        }

        res.render('panel', {
            user: req.user,
            cajaHoy,
            hoy,
            sesion,
            stats,
            limpieza,
            garantias,
            error: req.query.error || null
        });
    } catch (error) {
        console.log(error);
        res.status(500).send('Error en el servidor');
    }
};