const conexion = require('../Database/DB.js');
const { promisify } = require('util');
const query = promisify(conexion.query).bind(conexion);
const { tieneAcceso, aFecha } = require('./reservasController').helpers;

// Cocina ve la comida de los eventos de hoy y de los próximos N días
const DIAS_ADELANTE_COCINA = 1;
// Máximo de piezas de un mismo producto en una captura
const MAX_CANTIDAD = 500;

const redondear = n => Math.round(n * 100) / 100;

// Datos de una reserva (null si no existe)
async function cargarReserva(id) {
    const filas = await query(
        `SELECT r.id, DATE_FORMAT(r.fecha_evento, '%Y-%m-%d') AS fecha,
                TIME_FORMAT(r.hora_inicio, '%H:%i') AS inicio, TIME_FORMAT(r.hora_fin, '%H:%i') AS fin,
                r.num_personas, r.con_alimentos, r.es_fiesta_menores, r.adulto_responsable,
                r.monto_renta, r.estado_reserva_id, e.nombre AS estado,
                s.nombre AS salon, c.nombre AS cliente, c.telefono
         FROM reservas_salon r
         JOIN salones s ON s.id = r.salon_id
         JOIN clientes c ON c.id = r.cliente_id
         JOIN estados_reserva e ON e.id = r.estado_reserva_id
         WHERE r.id = ?`,
        [id]
    );
    return filas.length > 0 ? filas[0] : null;
}

// La comida solo se puede modificar si la reserva incluye alimentos, sigue "Reservada" y el evento no ha pasado
function puedeEditar(reserva) {
    return reserva.con_alimentos === 1 && reserva.estado_reserva_id === 1 && reserva.fecha >= aFecha(new Date());
}

// Dibuja la página de detalle de una reserva. "extra" manda mensajes de éxito o error.
async function mostrar(req, res, id, extra = {}) {
    const reserva = await cargarReserva(id);
    if (!reserva) return res.status(404).send('Reserva no encontrada');

    const comida = await query(
                `SELECT d.id, d.cantidad, d.precio_unitario, d.estado_id, d.reserva_paquete_id, e.nombre AS estado, p.nombre AS producto
         FROM reserva_salon_detalles d
         JOIN productos p ON p.id = d.producto_id
         JOIN estados_pedido e ON e.id = d.estado_id
         WHERE d.reserva_salon_id = ?
         ORDER BY d.id`,
        [id]
    );
    comida.forEach(d => { d.subtotal = redondear(d.cantidad * Number(d.precio_unitario)); });

    // Lo cancelado (estado 4) no se cobra
    const totalComida = redondear(comida.filter(d => d.estado_id !== 4).reduce((s, d) => s + d.subtotal, 0));
    const total = redondear(Number(reserva.monto_renta) + totalComida);

    // El menú solo se carga si se puede agregar comida: productos activos y vigentes hoy
    const editable = puedeEditar(reserva);
    const categorias = [];
    if (editable) {
        const productos = await query(
            `SELECT p.id, p.nombre, p.precio, c.nombre AS categoria
             FROM productos p
             JOIN categorias c ON c.id = p.categoria_id
             WHERE p.activo = 1
               AND (p.vigente_desde IS NULL OR p.vigente_desde <= CURDATE())
               AND (p.vigente_hasta IS NULL OR p.vigente_hasta >= CURDATE())
             ORDER BY c.nombre, p.nombre`
        );
        productos.forEach(p => {
            let cat = categorias.find(c => c.nombre === p.categoria);
            if (!cat) { cat = { nombre: p.categoria, productos: [] }; categorias.push(cat); }
            cat.productos.push(p);
        });
    }
        // Cambios de brincolín por baja de un inflable (para avisar al cliente)
    const cambios = await query(
    `SELECT ci.id, ci.inflable_nuevo_id, ia.nombre AS anterior, inn.nombre AS nuevo
     FROM cambios_inflable ci
     JOIN inflables ia ON ia.id = ci.inflable_anterior_id
     LEFT JOIN inflables inn ON inn.id = ci.inflable_nuevo_id
     WHERE ci.reserva_salon_id = ?
       AND (ci.inflable_nuevo_id IS NOT NULL
            OR EXISTS (SELECT 1 FROM reserva_salon_inflables x
                       WHERE x.reserva_salon_id = ci.reserva_salon_id
                         AND x.inflable_id = ci.inflable_anterior_id))
     ORDER BY ci.id`,
    [id]
);


    
    res.render('reserva', {
        user: req.user, reserva, comida, totalComida, total, editable, categorias,
        mensaje: null, error: null,
        ...extra
        
    });
}

//detalle de la reserva con su comida
exports.detalle = async (req, res) => {
    try {
        if (!(await tieneAcceso(req, res))) return;
        const id = Number(req.params.id);
        if (!Number.isInteger(id)) return res.status(404).send('Reserva no encontrada');
        await mostrar(req, res, id, { mensaje: req.query.msg || null, error: req.query.error || null });
    } catch (error) {
        console.log(error);
        res.status(500).send('Error en el servidor');
    }
};

//agrega productos del menú a la reserva
exports.agregar = async (req, res) => {
    try {
        if (!(await tieneAcceso(req, res))) return;
        const id = Number(req.params.id);
        if (!Number.isInteger(id)) return res.status(404).send('Reserva no encontrada');

        const reserva = await cargarReserva(id);
        if (!reserva) return res.status(404).send('Reserva no encontrada');
        if (!reserva.con_alimentos) {
            return mostrar(req, res, id, { error: 'Esta reserva no incluye alimentos' });
        }
        if (!puedeEditar(reserva)) {
            return mostrar(req, res, id, { error: 'Ya no se pueden agregar alimentos: la reserva no está activa o el evento ya pasó' });
        }

        const pedidos = [];
        for (const clave of Object.keys(req.body)) {
            const m = /^p_(\d+)$/.exec(clave);
            if (!m) continue;
            const crudo = String(req.body[clave]).trim();
            if (crudo === '' || Number(crudo) === 0) continue;
            const cantidad = Number(crudo);
            if (!Number.isInteger(cantidad) || cantidad < 1 || cantidad > MAX_CANTIDAD) {
                return mostrar(req, res, id, { error: 'Las cantidades deben ser números enteros entre 1 y ' + MAX_CANTIDAD });
            }
            pedidos.push({ productoId: Number(m[1]), cantidad });
        }
        if (pedidos.length === 0) return mostrar(req, res, id, { error: 'Escribe la cantidad de al menos un producto' });
        if (pedidos.length > 100) return mostrar(req, res, id, { error: 'Son demasiados productos a la vez' });

        // Solo productos activos y vigentes; el precio es el de hoy y queda guardado en la línea
        const productos = await query(
            `SELECT p.id, p.precio FROM productos p
             WHERE p.id IN (?) AND p.activo = 1
               AND (p.vigente_desde IS NULL OR p.vigente_desde <= CURDATE())
               AND (p.vigente_hasta IS NULL OR p.vigente_hasta >= CURDATE())`,
            [pedidos.map(p => p.productoId)]
        );
        if (productos.length !== pedidos.length) {
            return mostrar(req, res, id, { error: 'Un producto ya no está disponible' });
        }

        const filas = pedidos.map(p => [
            id, p.productoId, p.cantidad, Number(productos.find(x => x.id === p.productoId).precio)
        ]);
        // estado_id queda en 1 (Pendiente) por defecto
        await query(
            'INSERT INTO reserva_salon_detalles (reserva_salon_id, producto_id, cantidad, precio_unitario) VALUES ?',
            [filas]
        );
        res.redirect('/reservas/' + id + '?msg=' + encodeURIComponent('Alimentos agregados a la reserva'));
    } catch (error) {
        console.log(error);
        res.status(500).send('Error en el servidor');
    }
};

//cancela una línea de comida.

exports.cancelarLinea = async (req, res) => {
    try {
        if (!(await tieneAcceso(req, res))) return;
        const id = Number(req.params.id);
        if (!Number.isInteger(id)) return res.status(404).send('Reserva no encontrada');

               const r = await query(
            'UPDATE reserva_salon_detalles SET estado_id = 4 WHERE id = ? AND reserva_salon_id = ? AND estado_id = 1 AND reserva_paquete_id IS NULL',
            [Number(req.params.detalleId), id]
        );
        if (r.affectedRows === 0) {
            return res.redirect('/reservas/' + id + '?error=' + encodeURIComponent(
                'No se puede cancelar: la cocina ya inició la preparación, ya estaba cancelado o es parte de un paquete (quita el paquete completo en Paquetes de comida)'));
        }
        res.redirect('/reservas/' + id + '?msg=' + encodeURIComponent('Producto cancelado'));
    } catch (error) {
        console.log(error);
        res.status(500).send('Error en el servidor');
    }
};

//comida de los eventos próximos que cocina debe preparar
exports.cocinaEventos = async (req, res) => {
    try {
        const lineas = await query(
            `SELECT r.id AS reserva_id, DATE_FORMAT(r.fecha_evento, '%Y-%m-%d') AS fecha,
                    TIME_FORMAT(r.hora_inicio, '%H:%i') AS inicio, TIME_FORMAT(r.hora_fin, '%H:%i') AS fin,
                    r.num_personas, s.nombre AS salon, c.nombre AS cliente,
                    d.cantidad, d.estado_id, p.nombre AS producto
             FROM reserva_salon_detalles d
             JOIN reservas_salon r ON r.id = d.reserva_salon_id
             JOIN salones s ON s.id = r.salon_id
             JOIN clientes c ON c.id = r.cliente_id
             JOIN productos p ON p.id = d.producto_id
             WHERE d.estado_id IN (1, 2)
               AND r.estado_reserva_id IN (1, 2)
               AND r.fecha_evento BETWEEN CURDATE() AND DATE_ADD(CURDATE(), INTERVAL ? DAY)
             ORDER BY r.fecha_evento, r.hora_inicio, r.id, d.id`,
            [DIAS_ADELANTE_COCINA]
        );

        // Agrupamos las líneas por evento
        const eventos = [];
        lineas.forEach(l => {
            let ev = eventos.find(e => e.id === l.reserva_id);
            if (!ev) {
                ev = {
                    id: l.reserva_id, fecha: l.fecha, inicio: l.inicio, fin: l.fin,
                    personas: l.num_personas, salon: l.salon, cliente: l.cliente,
                    lineas: [], pendientes: 0, enPreparacion: 0
                };
                eventos.push(ev);
            }
            ev.lineas.push(l);
            if (l.estado_id === 1) ev.pendientes++;
            if (l.estado_id === 2) ev.enPreparacion++;
        });

        res.render('cocina_eventos', { user: req.user, eventos, hoy: aFecha(new Date()) });
    } catch (error) {
        console.log(error);
        res.status(500).send('Error en el servidor');
    }
};

//cocina pasa la comida de un evento al siguiente estado

exports.cocinaAvanzar = async (req, res) => {
    try {
        const id = Number(req.params.id);
        const accion = req.body.accion;

        if (accion === 'preparar') {
            await query('UPDATE reserva_salon_detalles SET estado_id = 2 WHERE reserva_salon_id = ? AND estado_id = 1', [id]);
        } else if (accion === 'entregar') {
            await query('UPDATE reserva_salon_detalles SET estado_id = 3 WHERE reserva_salon_id = ? AND estado_id = 2', [id]);
        } else {
            return res.status(400).send('Acción no válida');
        }
        res.redirect('/cocina/eventos');
    } catch (error) {
        console.log(error);
        res.status(500).send('Error en el servidor');
    }
};