const bcrypt = require('bcryptjs');
const conexion = require('../Database/DB.js');
const { promisify } = require('util');
const query = promisify(conexion.query).bind(conexion);

// carga empleados y roles de la base y dibuja la página.
// permite mandar un mensaje de éxito o de error a la vista.
async function mostrarEmpleados(req, res, extra = {}) {
    // Todos los empleados con el nombre de su rol.
    // Primero los activos, luego por nombre.
    const empleados = await query(
        'SELECT u.id, u.name, u.email, u.activo, r.nombre AS role FROM users u JOIN roles r ON r.id = u.role_id ORDER BY u.activo DESC, u.name'
    );
    // Roles que el admin puede asignar
    const roles = await query('SELECT nombre FROM roles WHERE nombre <> ? ORDER BY nombre', ['admin']);

    res.render('empleados', {
        user: req.user,  
        empleados,
        roles,
        mensaje: null,
        error: null,
        ...extra         
    });
}

// muestra la página
exports.listar = async (req, res) => {
    try {
        await mostrarEmpleados(req, res);
    } catch (error) {
        console.log(error);
        res.status(500).send('Error en el servidor');
    }
};

// crea un empleado nuevo
exports.crear = async (req, res) => {
    try {
        const { name, email, password, role } = req.body;

        // Validaciones básicas
        if (!name || !email || !password || !role) {
            return mostrarEmpleados(req, res, { error: 'Completa todos los campos' });
        }
        if (password.length < 6) {
            return mostrarEmpleados(req, res, { error: 'La contraseña debe tener al menos 6 caracteres' });
        }

        // Encriptamos la contraseña; nunca se guarda la real
        const passHash = await bcrypt.hash(password, 8);

        // Insertamos buscando el id del rol por su nombre.
        // No permitimos crear admins desde aquí.
        const resultado = await query(
            "INSERT INTO users (name, email, password, role_id) SELECT ?, ?, ?, id FROM roles WHERE nombre = ? AND nombre <> 'admin'",
            [name, email, passHash, role]
        );

        // Si el rol no existe, el SELECT no devuelve filas y no se inserta nada
        if (resultado.affectedRows === 0) {
            return mostrarEmpleados(req, res, { error: 'Rol no válido' });
        }

        await mostrarEmpleados(req, res, { mensaje: 'Empleado creado: ' + email });
    } catch (error) {
        
        if (error.code === 'ER_DUP_ENTRY') {
            return mostrarEmpleados(req, res, { error: 'Ese correo ya está registrado' });
        }
        console.log(error);
        res.status(500).send('Error en el servidor');
    }
};

// activa o desactiva a un empleado
exports.cambiarEstado = async (req, res) => {
    try {
        const id = Number(req.params.id);

        // El admin no puede desactivarse a sí mismo
        if (id === req.user.id) {
            return mostrarEmpleados(req, res, { error: 'No puedes desactivar tu propia cuenta' });
        }

        // si estaba en 1 pasa a 0, y si estaba en 0 pasa a 1
        await query('UPDATE users SET activo = 1 - activo WHERE id = ?', [id]);
        res.redirect('/empleados');
    } catch (error) {
        console.log(error);
        res.status(500).send('Error en el servidor');
    }
};

// Valida la fecha 
const FORMATO_FECHA = /^\d{4}-\d{2}-\d{2}$/;

// muestra quién está en qué caja ese día
exports.asignaciones = async (req, res) => {
    try {
        // Fecha elegida
        let fecha = req.query.fecha;
        if (!fecha || !FORMATO_FECHA.test(fecha)) {
            fecha = new Date().toLocaleDateString('en-CA');
        }

        // Cajeros activos, trae su asignación de ESA fecha si existe
        // si no tiene, caja_id viene vacío y se muestra "Sin asignar".
        const cajeros = await query(
            `SELECT u.id, u.name, a.caja_id
             FROM users u
             JOIN roles r ON r.id = u.role_id
             LEFT JOIN asignaciones a ON a.user_id = u.id AND a.fecha = ?
             WHERE u.activo = 1 AND r.nombre = 'cajero'
             ORDER BY u.name`,
            [fecha]
        );

        // Cajas disponibles 
        const cajas = await query('SELECT id, nombre FROM cajas WHERE activa = 1 ORDER BY nombre');

        res.render('asignaciones', { user: req.user, fecha, cajeros, cajas });
    } catch (error) {
        console.log(error);
        res.status(500).send('Error en el servidor');
    }
};

//guarda o quita la caja de un empleado en una fecha
exports.guardarAsignacion = async (req, res) => {
    try {
        const { fecha, user_id, caja_id } = req.body;

        if (!FORMATO_FECHA.test(fecha)) {
            return res.status(400).send('Fecha no válida');
        }

        if (!caja_id) {
            // si se eligio Sin asignar borramos la asignación de ese día
            await query('DELETE FROM asignaciones WHERE user_id = ? AND fecha = ?', [user_id, fecha]);
        } else {
            // Si ya había una asignación ese día, la actualiza, sino la crea 
            await query(
                'INSERT INTO asignaciones (user_id, caja_id, fecha) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE caja_id = ?',
                [user_id, caja_id, fecha, caja_id]
            );
        }

        // Volvemos a la misma fecha para seguir asignando
        res.redirect('/asignaciones?fecha=' + fecha);
    } catch (error) {
        console.log(error);
        res.status(500).send('Error en el servidor');
    }
};

