const conexion = require('../Database/DB.js');
const { promisify } = require('util');
const query = promisify(conexion.query).bind(conexion);

// Redirige al panel con un mensaje de error en la URL
function errorPanel(res, mensaje) {
    return res.redirect('/panel?error=' + encodeURIComponent(mensaje));
}

// el cajero abre la caja que le asignaron hoy
exports.abrir = async (req, res) => {
    try {
        // Valida el fondo inicial (dinero en efectivo con el que arranca la caja)
        const fondo = Number(req.body.fondo_inicial);
        if (req.body.fondo_inicial === '' || isNaN(fondo) || fondo < 0) {
            return errorPanel(res, 'El fondo inicial no es válido');
        }

        // La caja sale de la asignación de hoy en la base, NO del formulario.
        //    Así nadie puede abrir una caja que no le tocó.
        const hoy = new Date().toLocaleDateString('en-CA');
        const asignacion = await query(
            'SELECT caja_id FROM asignaciones WHERE user_id = ? AND fecha = ?',
            [req.user.id, hoy]
        );
        if (asignacion.length === 0) {
            return errorPanel(res, 'No tienes una caja asignada para hoy');
        }
        const cajaId = asignacion[0].caja_id;

        // Una caja solo puede tener una sesión abierta a la vez
        const abiertas = await query(
            'SELECT id FROM sesiones_caja WHERE caja_id = ? AND cerrada_en IS NULL',
            [cajaId]
        );
        if (abiertas.length > 0) {
            return errorPanel(res, 'Esa caja ya está abierta');
        }

        // Crear la sesión. abierta_en se llena sola con la hora actual.
        await query(
            'INSERT INTO sesiones_caja (caja_id, user_id, fondo_inicial) VALUES (?, ?, ?)',
            [cajaId, req.user.id, fondo]
        );

        res.redirect('/panel');
    } catch (error) {
        console.log(error);
        res.status(500).send('Error en el servidor');
    }
};