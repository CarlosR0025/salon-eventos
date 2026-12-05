// Carga las variables de src/env/env antes de conectarse a la base de datos
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', 'env', 'env') });

const bcrypt = require('bcryptjs');
const conexion = require('./DB.js');

// Datos del administrador
const email = 'juanito@adminparty.com';
const password = '1234';

// Encripta la contraseña, nunca se guarda la real, solo el hash
const passHash = bcrypt.hashSync(password, 8);

// Crea el admin buscando en "roles" el id del rol 'admin'
conexion.query(
    'INSERT INTO users (name, email, password, role_id) SELECT ?, ?, ?, id FROM roles WHERE nombre = ?',
    ['Juanito', email, passHash, 'admin'],
    (error) => {
        if (error) {
            console.log(error.code === 'ER_DUP_ENTRY' ? 'El admin ya existe' : error);
        } else {
            console.log('Admin creado: ' + email);
        }
        conexion.end();
    }
);