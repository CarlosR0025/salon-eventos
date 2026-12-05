const conexion = require('../Database/DB.js');
const { promisify } = require('util');
const query = promisify(conexion.query).bind(conexion);
const { tieneAcceso, aFecha } = require('./reservasController').helpers;

const redondear = n => Math.round(n * 100) / 100;
const MAX_CANTIDAD = 500;

// Un producto se puede vender si está activo y vigente hoy (misma regla que el menú)
const DISPONIBLE = `p.activo = 1
    AND (p.vigente_desde IS NULL OR p.vigente_desde <= CURDATE())
    AND (p.vigente_hasta IS NULL OR p.vigente_hasta >= CURDATE())`;

function conectar() {
    return new Promise((ok, fallo) => {
        conexion.getConnection((err, con) => (err ? fallo(err) : ok(con)));
    });
}

async function cargarReserva(q, id) {
    const filas = await q(
        `SELECT r.id, DATE_FORMAT(r.fecha_evento, '%Y-%m-%d') AS fecha, r.num_personas,
                r.con_alimentos, r.estado_reserva_id, s.nombre AS salon, c.nombre AS cliente
         FROM reservas_salon r
         JOIN salones s ON s.id = r.salon_id
         JOIN clientes c ON c.id = r.cliente_id
         WHERE r.id = ?`,
        [id]
    );
    return filas.length > 0 ? filas[0] : null;
}

// Mismas reglas que la comida del evento: con alimentos, Reservada y evento no pasado
function puedeEditar(reserva) {
    return reserva.con_alimentos === 1 && reserva.estado_reserva_id === 1 && reserva.fecha >= aFecha(new Date());
}

// Personas que ya cubren los paquetes vigentes de la reserva
async function personasCubiertas(q, reservaId) {
    const f = await q(
        `SELECT COALESCE(SUM(cantidad * personas_cubre), 0) AS n
         FROM reserva_salon_paquetes WHERE reserva_salon_id = ? AND cancelado = 0`,
        [reservaId]
    );
    return Number(f[0].n);
}

// Paquetes que se pueden ofrecer hoy, con su contenido y los ingredientes de cada producto
async function catalogo() {
    const paquetes = await query(
              'SELECT id, nombre, descripcion, personas_cubre, imagen_url FROM paquetes WHERE activo = 1 ORDER BY nombre'
    );
    if (paquetes.length === 0) return [];

    const items = await query(
        `SELECT pp.paquete_id, p.id AS producto_id, p.nombre, p.precio, pp.cantidad,
                (${DISPONIBLE}) AS disponible
         FROM paquete_productos pp
         JOIN productos p ON p.id = pp.producto_id
         WHERE pp.paquete_id IN (?)
         ORDER BY p.nombre`,
        [paquetes.map(p => p.id)]
    );

    const productoIds = [...new Set(items.map(i => i.producto_id))];
    const ingredientes = productoIds.length === 0 ? [] : await query(
        `SELECT pi.producto_id, i.nombre
         FROM producto_ingredientes pi
         JOIN ingredientes i ON i.id = pi.ingrediente_id
         WHERE (pi.es_fijo = 1 OR pi.incluido_por_defecto = 1) AND pi.producto_id IN (?)
         ORDER BY i.nombre`,
        [productoIds]
    );

    const resultado = [];
    paquetes.forEach(pq => {
        const suyos = items.filter(i => i.paquete_id === pq.id);
        // Si algo del paquete no está disponible hoy, no se ofrece
        if (suyos.length === 0 || suyos.some(i => !i.disponible)) return;

        pq.productos = suyos.map(i => ({
            nombre: i.nombre,
            cantidad: i.cantidad,
            ingredientes: ingredientes.filter(g => g.producto_id === i.producto_id).map(g => g.nombre)
        }));
        pq.precio = redondear(suyos.reduce((s, i) => s + Number(i.precio) * i.cantidad, 0));
        resultado.push(pq);
    });
    return resultado;
}

exports.pagina = async (req, res) => {
    try {
        if (!(await tieneAcceso(req, res))) return;
        const id = Number(req.params.id);
        if (!Number.isInteger(id)) return res.status(404).send('Reserva no encontrada');

        const reserva = await cargarReserva(query, id);
        if (!reserva) return res.status(404).send('Reserva no encontrada');

        const editable = puedeEditar(reserva);
        const paquetes = editable ? await catalogo() : [];

        const elegidos = await query(
            `SELECT rp.id, rp.cantidad, rp.personas_cubre, rp.cancelado, pq.nombre,
                    (SELECT COALESCE(SUM(d.cantidad * d.precio_unitario), 0)
                     FROM reserva_salon_detalles d WHERE d.reserva_paquete_id = rp.id) AS subtotal,
                    (SELECT COUNT(*) FROM reserva_salon_detalles d
                     WHERE d.reserva_paquete_id = rp.id AND d.estado_id NOT IN (1, 4)) AS avanzadas
             FROM reserva_salon_paquetes rp
             JOIN paquetes pq ON pq.id = rp.paquete_id
             WHERE rp.reserva_salon_id = ?
             ORDER BY rp.id`,
            [id]
        );
        elegidos.forEach(e => {
            e.subtotal = redondear(Number(e.subtotal));
            e.puedeQuitar = !e.cancelado && Number(e.avanzadas) === 0 && reserva.estado_reserva_id === 1;
            e.estado = e.cancelado ? 'Quitado'
                : Number(e.avanzadas) > 0 ? 'En preparación o entregado'
                : 'Pendiente';
        });
        const vigentes = elegidos.filter(e => !e.cancelado);

        res.render('reserva_paquetes', {
            user: req.user, reserva, editable, paquetes, elegidos,
            cubiertas: vigentes.reduce((s, e) => s + e.cantidad * e.personas_cubre, 0),
            totalPaquetes: redondear(vigentes.reduce((s, e) => s + e.subtotal, 0)),
            mensaje: req.query.msg || null, error: req.query.error || null
        });
    } catch (error) {
        console.log(error);
        res.status(500).send('Error en el servidor');
    }
};

//agrega paquetes (campos paq_<id> = cantidad)
exports.agregar = async (req, res) => {
    const id = Number(req.params.id);
    const volver = (tipo, msg) => res.redirect('/reservas/' + id + '/paquetes?' + tipo + '=' + encodeURIComponent(msg));
    let con;
    try {
        if (!(await tieneAcceso(req, res))) return;
        if (!Number.isInteger(id)) return res.status(404).send('Reserva no encontrada');

        const pedidos = [];
        for (const clave of Object.keys(req.body)) {
            const m = /^paq_(\d+)$/.exec(clave);
            if (!m) continue;
            const crudo = String(req.body[clave]).trim();
            if (crudo === '' || Number(crudo) === 0) continue;
            const cantidad = Number(crudo);
            if (!Number.isInteger(cantidad) || cantidad < 1 || cantidad > MAX_CANTIDAD) {
                return volver('error', 'Las cantidades deben ser números enteros entre 1 y ' + MAX_CANTIDAD);
            }
            pedidos.push({ paqueteId: Number(m[1]), cantidad });
        }
        if (pedidos.length === 0) return volver('error', 'Escribe la cantidad de al menos un paquete');

        con = await conectar();
        const q = promisify(con.query).bind(con);
        await q('START TRANSACTION');
        const fallo = async msg => { await q('ROLLBACK'); return volver('error', msg); };

        // Se bloquea la reserva para que dos capturas a la vez no se pasen del número de personas
        await q('SELECT id FROM reservas_salon WHERE id = ? FOR UPDATE', [id]);
        const reserva = await cargarReserva(q, id);
        if (!reserva) { await q('ROLLBACK'); return res.status(404).send('Reserva no encontrada'); }
        if (!reserva.con_alimentos) return await fallo('Esta reserva no incluye alimentos');
        if (!puedeEditar(reserva)) {
            return await fallo('Ya no se pueden agregar paquetes: la reserva no está activa o el evento ya pasó');
        }

        // Los paquetes y sus precios se leen de la base, no de lo que manda el navegador
        const ids = pedidos.map(p => p.paqueteId);
        const paquetes = await q('SELECT id, personas_cubre FROM paquetes WHERE id IN (?) AND activo = 1', [ids]);
        if (paquetes.length !== ids.length) return await fallo('Un paquete ya no está disponible');

        const items = await q(
            `SELECT pp.paquete_id, pp.producto_id, pp.cantidad, p.precio, (${DISPONIBLE}) AS disponible
             FROM paquete_productos pp
             JOIN productos p ON p.id = pp.producto_id
             WHERE pp.paquete_id IN (?)`,
            [ids]
        );
        for (const pq of paquetes) {
            const suyos = items.filter(i => i.paquete_id === pq.id);
            if (suyos.length === 0 || suyos.some(i => !i.disponible)) {
                return await fallo('Un paquete tiene un producto que ya no está disponible');
            }
        }

        // Cobertura: no se puede pedir comida para más personas de las registradas
        let nuevas = 0;
        pedidos.forEach(p => {
            nuevas += p.cantidad * paquetes.find(x => x.id === p.paqueteId).personas_cubre;
        });
        const actuales = await personasCubiertas(q, id);
        if (actuales + nuevas > reserva.num_personas) {
            return await fallo('Los paquetes cubrirían a ' + (actuales + nuevas) + ' personas y la reserva es para '
                + reserva.num_personas + '. Reduce las cantidades');
        }

        // Se guarda el paquete y sus productos como líneas de comida de la reserva
        for (const p of pedidos) {
            const pq = paquetes.find(x => x.id === p.paqueteId);
            const ins = await q(
                'INSERT INTO reserva_salon_paquetes (reserva_salon_id, paquete_id, cantidad, personas_cubre) VALUES (?, ?, ?, ?)',
                [id, p.paqueteId, p.cantidad, pq.personas_cubre]
            );
            const filas = items.filter(i => i.paquete_id === p.paqueteId).map(i => [
                id, i.producto_id, p.cantidad * i.cantidad, Number(i.precio), ins.insertId
            ]);
            await q(
                `INSERT INTO reserva_salon_detalles
                    (reserva_salon_id, producto_id, cantidad, precio_unitario, reserva_paquete_id) VALUES ?`,
                [filas]
            );
        }

        await q('COMMIT');
        volver('msg', 'Paquetes agregados a la reserva');
    } catch (error) {
        if (con) { try { await promisify(con.query).bind(con)('ROLLBACK'); } catch (e) { /* nada */ } }
        console.log(error);
        res.status(500).send('Error en el servidor');
    } finally {
        if (con) con.release();
    }
};

//quita un paquete completo (solo si cocina no ha empezado)
exports.quitar = async (req, res) => {
    const id = Number(req.params.id);
    const rpId = Number(req.params.rpId);
    const volver = (tipo, msg) => res.redirect('/reservas/' + id + '/paquetes?' + tipo + '=' + encodeURIComponent(msg));
    let con;
    try {
        if (!(await tieneAcceso(req, res))) return;
        if (!Number.isInteger(id) || !Number.isInteger(rpId)) return res.status(404).send('No encontrado');

        con = await conectar();
        const q = promisify(con.query).bind(con);
        await q('START TRANSACTION');
        const fallo = async msg => { await q('ROLLBACK'); return volver('error', msg); };

        const rp = await q(
            'SELECT id, cancelado FROM reserva_salon_paquetes WHERE id = ? AND reserva_salon_id = ? FOR UPDATE',
            [rpId, id]
        );
        if (rp.length === 0) return await fallo('Ese paquete no pertenece a esta reserva');
        if (rp[0].cancelado) return await fallo('Ese paquete ya estaba quitado');

        const reserva = await cargarReserva(q, id);
        if (!reserva || reserva.estado_reserva_id !== 1) return await fallo('La reserva ya no está activa');

        const lineas = await q(
            'SELECT id, estado_id FROM reserva_salon_detalles WHERE reserva_paquete_id = ? FOR UPDATE',
            [rpId]
        );
        if (lineas.some(l => l.estado_id !== 1 && l.estado_id !== 4)) {
            return await fallo('No se puede quitar: la cocina ya inició la preparación');
        }

        await q('UPDATE reserva_salon_detalles SET estado_id = 4 WHERE reserva_paquete_id = ? AND estado_id = 1', [rpId]);
        await q('UPDATE reserva_salon_paquetes SET cancelado = 1 WHERE id = ?', [rpId]);

        await q('COMMIT');
        volver('msg', 'Paquete quitado de la reserva');
    } catch (error) {
        if (con) { try { await promisify(con.query).bind(con)('ROLLBACK'); } catch (e) { /* nada */ } }
        console.log(error);
        res.status(500).send('Error en el servidor');
    } finally {
        if (con) con.release();
    }
};