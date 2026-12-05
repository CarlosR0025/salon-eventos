const express = require("express");
const path = require("path");
const dotenv = require("dotenv");
const cookieParser = require("cookie-parser");

const app = express();

//configurar carpetas de views
app.set('views', path.join(__dirname, 'views'));

//configurar motor de plantillas
app.set('view engine', 'ejs');
//configurar carpeta public
app.use(express.static(path.join(__dirname, 'public')));

//configuracion para recibir datos desde formularios
app.use(express.urlencoded({ extended: true }));
app.use(express.json());

//configurar las variables de entorno
dotenv.config({ path: path.join(__dirname, 'env', 'env') });

//configuarcion de cookies 
app.use(cookieParser());



//rutas
app.use('/',require('./routes/router.js'));


//configuracion del servidor 
app.listen(4000, () => {
  console.log("Server is running on port 4000");
});

