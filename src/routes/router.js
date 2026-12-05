const express = require("express");
const router = express.Router();

//controlador de autenticación
const authController = require('../controllers/authController.js');
const conexion = require('../Database/DB.js');

//controladores de los modulos
const empleados = require('../controllers/empleadosController');
const panel = require('../controllers/panelController');
const productos = require('../controllers/productosController');
const ingredientes = require('../controllers/ingredientesController');
const caja = require('../controllers/cajaController');
const pedidos = require('../controllers/pedidosController');
const cocina = require('../controllers/cocinaController');
const cobro = require('../controllers/cobroController');
const corte = require('../controllers/corteController');

//Modulo de salones 
const salones = require('../controllers/salonesController');
const reservas = require('../controllers/reservasController');

const comidaEvento = require('../controllers/reservaComidaController');

const pagosReserva = require('../controllers/pagosReservaController');

const garantiaReserva = require('../controllers/GarantiaReservaController');

const cancelacionReserva = require('../controllers/cancelacionReservaController');

const inflables = require('../controllers/inflablesController');

const brincolinReserva = require('../controllers/brincolinReservaController');

const rentasInflable = require('../controllers/rentasInflableController');

const pagosRenta = require('../controllers/pagosRentaController');

const modificarRenta = require('../controllers/modificarRentaController');

const cancelacionRenta = require('../controllers/cancelacionRentaController');

const movimientosCajaController = require('../controllers/movimientosCajaController');

const movimientosAdminController = require('../controllers/movimientosAdminController');

const saldosController = require('../controllers/saldosController');

const calendarioController = require('../controllers/calendarioController');

const cierreEventosController = require('../controllers/cierreEventosController');
const limpiezaController = require('../controllers/limpiezaController');

const paquetesController = require('../controllers/paquetesController');

const paquetesReservaController = require('../controllers/paquetesReservaController');

const cambiosInflableController = require('../controllers/cambiosInflableController');

const garantiasCtrl = require('../controllers/garantiasController');

//dibuja el index de views
router.get('/', (req, res) => {
    res.redirect('/login')
});
//vista de login
router.get('/login', (req, res) => {
    res.render('login')
});

//funcion que muestra segun el rol del user
router.get('/panel', authController.isAuthenticated, panel.mostrar);
//borra el JWT y redirige al token
router.get('/logout', authController.logout);

//rutas para controladores 
//verifica correo y contraseña con cookie
router.post('/login', authController.login);

//empleados
//ver lista de empleados
router.get('/empleados', authController.isAuthenticated, authController.requireRole('admin'), empleados.listar);
//crear empleado nuevo 
router.post('/empleados', authController.isAuthenticated, authController.requireRole('admin'), empleados.crear);
//cambiar un estado de empleado
router.post('/empleados/:id/estado', authController.isAuthenticated, authController.requireRole('admin'), empleados.cambiarEstado);

////asignaciones
//asignar cajeros a caja 
router.get('/asignaciones', authController.isAuthenticated, authController.requireRole('admin'), empleados.asignaciones);
//guardar la asignacion 
router.post('/asignaciones', authController.isAuthenticated, authController.requireRole('admin'), empleados.guardarAsignacion);

//productos
//ver lista de productos del menu 
router.get('/productos', authController.isAuthenticated, authController.requireRole('admin'), productos.listar);
router.post('/productos', authController.isAuthenticated, authController.requireRole('admin'), productos.subir, productos.crear);
router.get('/productos/:id/editar', authController.isAuthenticated, authController.requireRole('admin'), productos.editar);
router.post('/productos/:id/editar', authController.isAuthenticated, authController.requireRole('admin'), productos.subir, productos.actualizar);
//crear producto nuevo
router.post('/productos', authController.isAuthenticated, authController.requireRole('admin'), productos.crear);
//activar o desactivar un producto
router.post('/productos/:id/estado', authController.isAuthenticated, authController.requireRole('admin'), productos.cambiarEstado);
//cambiar vigencia de un producto
router.post('/productos/:id/vigencia', authController.isAuthenticated, authController.requireRole('admin'), productos.vigencia);
//crear un actegory nuevo
router.post('/categorias', authController.isAuthenticated, authController.requireRole('admin'), productos.crearCategoria);

//ingredientes
//ver lista de ingredientes
router.get('/ingredientes', authController.isAuthenticated, authController.requireRole('admin'), ingredientes.listar);
//crear ingrediente nuevo
router.post('/ingredientes', authController.isAuthenticated, authController.requireRole('admin'), ingredientes.crear);
//activar o desactivar un ingrediente
router.post('/ingredientes/:id/estado', authController.isAuthenticated, authController.requireRole('admin'), ingredientes.cambiarEstado);
//ver la receta de un producto
router.get('/productos/:id/ingredientes', authController.isAuthenticated, authController.requireRole('admin'), ingredientes.receta);
//agregar un ingrediente a un producto
router.post('/productos/:id/ingredientes', authController.isAuthenticated, authController.requireRole('admin'), ingredientes.agregarAProducto);
//quitar un ingrediente de un producto
router.post('/productos/:id/ingredientes/:ingId/quitar', authController.isAuthenticated, authController.requireRole('admin'), ingredientes.quitarDeProducto);
//cajas
//abrir caja
router.post('/caja/abrir', authController.isAuthenticated, authController.requireRole('cajero'), caja.abrir);


//pedidos

//ver lista de pedidos
router.get('/pedidos/nuevo', authController.isAuthenticated, authController.requireRole('cajero'), pedidos.nuevo);
//crear un pedido nuevo
router.post('/pedidos', authController.isAuthenticated, authController.requireRole('cajero'), pedidos.crear);

//cocina
//ver lista de pedidos pendientes
router.get('/cocina', authController.isAuthenticated, authController.requireRole('cocina', 'admin'), cocina.cola);
//avanzar un pedido
router.post('/cocina/:id/avanzar', authController.isAuthenticated, authController.requireRole('cocina', 'admin'), cocina.avanzar);
//ver ticket de un pedido
router.get('/pedidos/:id/ticket', authController.isAuthenticated, authController.requireRole('cajero', 'admin'), pedidos.ticket);
//ver cuenta de una mesa
router.get('/mesas/:id/cuenta', authController.isAuthenticated, authController.requireRole('cajero'), pedidos.cuentaMesa);
router.get('/mesas/:id/cuenta/ticket', authController.isAuthenticated, authController.requireRole('cajero'), pedidos.ticketMesa);
//cobro
router.get('/cobrar', authController.isAuthenticated, authController.requireRole('cajero'), cobro.pantalla);
router.post('/cobrar', authController.isAuthenticated, authController.requireRole('cajero'), cobro.cobrar);
router.get('/cobrar/ticket', authController.isAuthenticated, authController.requireRole('cajero'), cobro.ticket);
//ver cuenta de un pedido
router.post('/pedidos/:id/cancelar', authController.isAuthenticated, authController.requireRole('cajero'), cobro.cancelar);
router.get('/corte', authController.isAuthenticated, authController.requireRole('cajero'), corte.pantalla);
router.post('/corte', authController.isAuthenticated, authController.requireRole('cajero'), corte.cerrar);
router.get('/corte/:id', authController.isAuthenticated, authController.requireRole('cajero', 'admin'), corte.ver);
router.get('/cortes', authController.isAuthenticated, authController.requireRole('admin'), corte.lista);

//Rutas de salones 
router.get('/salones', authController.isAuthenticated, authController.requireRole('admin'), salones.listar);
router.post('/salones', authController.isAuthenticated, authController.requireRole('admin'), salones.crear);
router.post('/salones/:id', authController.isAuthenticated, authController.requireRole('admin'), salones.actualizar);
router.post('/salones/:id/estado', authController.isAuthenticated, authController.requireRole('admin'), salones.cambiarEstado);

router.get('/reservas', authController.isAuthenticated, authController.requireRole('cajero', 'admin'), reservas.listar);
router.get('/reservas/nueva', authController.isAuthenticated, authController.requireRole('cajero', 'admin'), reservas.nueva);
router.get('/reservas/disponibilidad', authController.isAuthenticated, authController.requireRole('cajero', 'admin'), reservas.disponibilidad);
router.post('/reservas', authController.isAuthenticated, authController.requireRole('cajero', 'admin'), reservas.crear);
router.get('/reservas/:id/contrato', authController.isAuthenticated, authController.requireRole('cajero', 'admin'), reservas.contrato);
router.get('/reservas/:id/cancelar', authController.isAuthenticated, authController.requireRole('cajero', 'admin'), cancelacionReserva.pagina);
router.post('/reservas/:id/cancelar', authController.isAuthenticated, authController.requireRole('cajero', 'admin'), cancelacionReserva.ejecutar);

router.get('/reservas/:id', authController.isAuthenticated, authController.requireRole('cajero', 'admin'), comidaEvento.detalle);
//router.post('/reservas/:id/comida', authController.isAuthenticated, authController.requireRole('cajero', 'admin'), comidaEvento.agregar);
router.post('/reservas/:id/comida/:detalleId/cancelar', authController.isAuthenticated, authController.requireRole('cajero', 'admin'), comidaEvento.cancelarLinea);
router.get('/cocina/eventos', authController.isAuthenticated, authController.requireRole('cocina', 'admin'), comidaEvento.cocinaEventos);
router.post('/cocina/eventos/:id/avanzar', authController.isAuthenticated, authController.requireRole('cocina', 'admin'), comidaEvento.cocinaAvanzar);

router.get('/reservas/:id/pagos', authController.isAuthenticated, authController.requireRole('cajero', 'admin'), pagosReserva.pagina);
router.post('/reservas/:id/pagos', authController.isAuthenticated, authController.requireRole('cajero', 'admin'), pagosReserva.pagar);
router.get('/reservas/:id/pagos/:movId/recibo', authController.isAuthenticated, authController.requireRole('cajero', 'admin'), pagosReserva.recibo);

router.get('/reservas/:id/garantia', authController.isAuthenticated, authController.requireRole('cajero', 'admin'), garantiaReserva.pagina);
router.post('/reservas/:id/garantia', authController.isAuthenticated, authController.requireRole('cajero', 'admin'), garantiaReserva.recibir);
router.post('/reservas/:id/garantia/resolver', authController.isAuthenticated, authController.requireRole('cajero', 'admin'), garantiaReserva.resolver);

router.get('/inflables', authController.isAuthenticated, authController.requireRole('admin'), inflables.listar);
router.post('/inflables', authController.isAuthenticated, authController.requireRole('admin'), inflables.subir, inflables.crear);
router.get('/inflables/:id', authController.isAuthenticated, authController.requireRole('admin'), inflables.editar);
router.post('/inflables/:id', authController.isAuthenticated, authController.requireRole('admin'), inflables.actualizar);
router.post('/inflables/:id/estado', authController.isAuthenticated, authController.requireRole('admin'), inflables.cambiarEstado);
router.post('/inflables/:id/imagenes', authController.isAuthenticated, authController.requireRole('admin'), inflables.subir, inflables.agregarImagenes);
router.post('/inflables/:id/imagenes/:imagenId/borrar', authController.isAuthenticated, authController.requireRole('admin'), inflables.borrarImagen);

router.get('/reservas/:id/brincolin', authController.isAuthenticated, authController.requireRole('cajero', 'admin'), brincolinReserva.pagina);
router.post('/reservas/:id/brincolin', authController.isAuthenticated, authController.requireRole('cajero', 'admin'), brincolinReserva.elegir);
router.post('/reservas/:id/brincolin/:inflableId/quitar', authController.isAuthenticated, authController.requireRole('cajero', 'admin'), brincolinReserva.quitar);

router.get('/brincolines-disponibles', authController.isAuthenticated, authController.requireRole('cajero', 'admin'), reservas.brincolines);

router.get('/rentas-inflables', authController.isAuthenticated, authController.requireRole('cajero', 'admin'), rentasInflable.listar);
router.get('/rentas-inflables/nueva', authController.isAuthenticated, authController.requireRole('cajero', 'admin'), rentasInflable.nueva);
router.post('/rentas-inflables', authController.isAuthenticated, authController.requireRole('cajero', 'admin'), rentasInflable.crear);
router.get('/inflables-libres', authController.isAuthenticated, authController.requireRole('cajero', 'admin'), rentasInflable.libres);
router.get('/rentas-inflables/:id/contrato', authController.isAuthenticated, authController.requireRole('cajero', 'admin'), rentasInflable.contrato);

router.get('/rentas-inflables/:id/pagos', authController.isAuthenticated, authController.requireRole('cajero', 'admin'), pagosRenta.pagina);
router.post('/rentas-inflables/:id/pagos', authController.isAuthenticated, authController.requireRole('cajero', 'admin'), pagosRenta.pagar);
router.get('/rentas-inflables/:id/pagos/:movId/recibo', authController.isAuthenticated, authController.requireRole('cajero', 'admin'), pagosRenta.recibo);
router.post('/rentas-inflables/:id/garantia', authController.isAuthenticated, authController.requireRole('cajero', 'admin'), pagosRenta.recibirGarantia);
router.post('/rentas-inflables/:id/garantia/resolver', authController.isAuthenticated, authController.requireRole('cajero', 'admin'), pagosRenta.resolverGarantia);

router.get('/rentas-inflables/:id/modificar', authController.isAuthenticated, authController.requireRole('cajero', 'admin'), modificarRenta.pagina);
router.post('/rentas-inflables/:id/modificar', authController.isAuthenticated, authController.requireRole('cajero', 'admin'), modificarRenta.modificar);

router.get('/rentas-inflables/:id/cancelar', authController.isAuthenticated, authController.requireRole('cajero', 'admin'), cancelacionRenta.pagina);
router.post('/rentas-inflables/:id/cancelar', authController.isAuthenticated, authController.requireRole('cajero', 'admin'), cancelacionRenta.ejecutar);
router.get('/rentas-inflables/:id', authController.isAuthenticated, authController.requireRole('cajero', 'admin'), rentasInflable.detalle);

router.get('/caja/movimientos', authController.isAuthenticated, authController.requireRole('cajero'), movimientosCajaController.pagina);
router.post('/caja/movimientos', authController.isAuthenticated, authController.requireRole('cajero'), movimientosCajaController.registrar);

router.get('/movimientos', authController.isAuthenticated, authController.requireRole('admin'), movimientosAdminController.pagina);

router.get('/saldos', authController.isAuthenticated, authController.requireRole('admin'), saldosController.pagina);
router.get('/saldos/datos', authController.isAuthenticated, authController.requireRole('admin'), saldosController.datos);

router.get('/calendario', authController.isAuthenticated, authController.requireRole('admin'), calendarioController.pagina);

router.get('/cierre-eventos', authController.isAuthenticated, authController.requireRole('admin'), cierreEventosController.pagina);
router.post('/cierre-eventos/reserva/:id', authController.isAuthenticated, authController.requireRole('admin'), cierreEventosController.finalizarReserva);
router.post('/cierre-eventos/renta/:id', authController.isAuthenticated, authController.requireRole('admin'), cierreEventosController.finalizarRenta);

// El permiso (limpieza o admin) se revisa dentro del controlador
router.get('/limpieza', authController.isAuthenticated, limpiezaController.pagina);
router.post('/limpieza/:id/terminar', authController.isAuthenticated, limpiezaController.terminar);
router.post('/limpieza/:id/revisar', authController.isAuthenticated, limpiezaController.revisar);
router.get('/paquetes', authController.isAuthenticated, authController.requireRole('admin'), paquetesController.listar);

router.get('/paquetes/:id', authController.isAuthenticated, authController.requireRole('admin'), paquetesController.editar);
router.post('/paquetes', authController.isAuthenticated, authController.requireRole('admin'), paquetesController.subir, paquetesController.crear);
router.post('/paquetes/:id', authController.isAuthenticated, authController.requireRole('admin'), paquetesController.subir, paquetesController.actualizar);

router.post('/paquetes/:id/productos', authController.isAuthenticated, authController.requireRole('admin'), paquetesController.agregarProducto);
router.post('/paquetes/:id/productos/:productoId/quitar', authController.isAuthenticated, authController.requireRole('admin'), paquetesController.quitarProducto);
router.post('/paquetes/:id/estado', authController.isAuthenticated, authController.requireRole('admin'), paquetesController.cambiarEstado);

router.get('/reservas/:id/paquetes', authController.isAuthenticated, paquetesReservaController.pagina);
router.post('/reservas/:id/paquetes', authController.isAuthenticated, paquetesReservaController.agregar);
router.post('/reservas/:id/paquetes/:rpId/quitar', authController.isAuthenticated, paquetesReservaController.quitar);

router.get('/cambios-inflable', authController.isAuthenticated, cambiosInflableController.pagina);
router.post('/cambios-inflable/:id/avisado', authController.isAuthenticated, cambiosInflableController.avisado);

router.get('/cambios-inflable/:id/elegir', authController.isAuthenticated, cambiosInflableController.elegirPagina);
router.post('/cambios-inflable/:id/elegir', authController.isAuthenticated, cambiosInflableController.elegir);

router.get('/garantias', authController.isAuthenticated, authController.requireRole('cajero', 'admin'), garantiasCtrl.pagina);
router.post('/garantias/reserva/:id/resolver', authController.isAuthenticated, authController.requireRole('cajero', 'admin'), garantiasCtrl.resolverReserva);
router.post('/garantias/renta/:id/resolver', authController.isAuthenticated, authController.requireRole('cajero', 'admin'), garantiasCtrl.resolverRenta);

//exporta a app.js
module.exports = router;