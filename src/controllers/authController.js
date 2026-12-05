const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const conexion = require('../Database/DB.js');
const { promisify } = require('util');

// Convierte conexion.query en una función que regresa una promesa
const query = promisify(conexion.query).bind(conexion);

// Muestra el login con un aviso de sweetalert 
function mostrarLogin(res, titulo, mensaje, icono) {
    return res.render('login', {
        alert: true,
        alertTitle: titulo,
        alertMessage: mensaje,
        alertIcon: icono,
        showConfirmButton: true,
        timer: false,
        ruta: 'login',
    });
}

// Crear usuario después lo restringimos a que solo lo use el admin
exports.register = async (req, res) => {
    try {
        const name = req.body.name;
        const email = req.body.email;
        const password = req.body.password;

        const passHash = await bcrypt.hash(password, 8);

        conexion.query('INSERT INTO users SET ?', { email: email, name: name, password: passHash }, (error) => {
            if (error) {
                console.log(error);
                return res.status(500).send('No se pudo crear el usuario');
            }
            res.redirect('/');
        });
    } catch (error) {
        console.log(error);
        res.status(500).send('Error en el servidor');
    }
};

// Iniciar sesión
exports.login = async (req, res) => {
    try {
        const email = req.body.email;
        const password = req.body.password;

        if (!email || !password) {
            return mostrarLogin(res, 'Advertencia', 'Ingrese los datos en los campos', 'info');
        }

  
const results = await query(

    'SELECT u.id, u.name, u.email, u.password, r.nombre AS role FROM users u JOIN roles r ON r.id = u.role_id WHERE u.email = ? AND u.activo = 1',
    [email] 
);

        if (results.length === 0) {
            return mostrarLogin(res, 'Error', 'Usuario o contraseña incorrectos', 'error');
        }

        const user = results[0];
        const passwordMatch = await bcrypt.compare(password, user.password);

        if (!passwordMatch) {
            return mostrarLogin(res, 'Error', 'Usuario o contraseña incorrectos', 'error');
        }

        console.log('Login exitoso para: ' + email + ' (' + user.role + ')');

        // generar el JWT y guardar la cookie
                const token = jwt.sign(
            { id: user.id, role: user.role },
            process.env.JWT_SECRET,
            { expiresIn: process.env.JWT_TIEMPO_EXPIRA }
        );

        res.cookie('jwt', token, {
            expires: new Date(Date.now() + process.env.JWT_COOKIE_EXPIRES * 24 * 60 * 60 * 1000),
            httpOnly: true,
            sameSite: 'lax'
        });

        return res.redirect('/panel');

    } catch (error) {
        console.log(error);
        res.status(500).send('Error en el servidor');
    }
};

// Revisa que haya una sesión válida
exports.isAuthenticated = async (req, res, next) => {
    try {
        const token = req.cookies.jwt;
        if (!token) return res.redirect('/login');

        const decoded = await promisify(jwt.verify)(token, process.env.JWT_SECRET);
  
const results = await query(
    'SELECT u.id, u.name, u.email, r.nombre AS role FROM users u JOIN roles r ON r.id = u.role_id WHERE u.id = ? AND u.activo = 1',
    [decoded.id] 
);

        if (results.length === 0) return res.redirect('/login');

        req.user = results[0];
        next();
    } catch (error) {
        res.clearCookie('jwt');
        return res.redirect('/login');
    }
};


exports.requireRole = (...roles) => (req, res, next) => {
    if (!roles.includes(req.user.role)) {
        return res.status(403).send('No tienes permiso para ver esta página');
    }
    next();
};

// Cerrar sesión
exports.logout = (req, res) => {
    res.clearCookie('jwt');
    return res.redirect('/login');
};