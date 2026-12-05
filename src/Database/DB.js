const mysql = require('mysql2');

// Un pool es un grupo de conexiones listas para usarse. Cada petición toma una,
// la usa y la devuelve. Permite transacciones sin que se mezclen entre usuarios.
const pool = mysql.createPool({
    host: process.env.DB_HOST,
    port: process.env.DB_PORT,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME,
    waitForConnections: true,
    connectionLimit: 10
});

// Cada conexión nueva del pool fija la zona horaria de MySQL a México (UTC-6)
pool.on('connection', (conexion) => {
    conexion.query("SET time_zone = '-06:00'");
});

// Prueba de conexión al arrancar
pool.getConnection((error, conexion) => {
    if (error) {
        console.log('error de conexion con DB: ' + error);
        return;
    }
    console.log('Conexion con DB exitosa');
    conexion.release(); // devuelve la conexión al pool
});

module.exports = pool;