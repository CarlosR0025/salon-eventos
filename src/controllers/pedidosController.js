const conexion = require('../Database/DB.js');
const { promisify } = require('util');
const query = promisify(conexion.query).bind(conexion);
const getConnection = promisify(conexion.getConnection).bind(conexion);
const PDFDocument = require('pdfkit');

// Busca la sesión de caja abierta POR ESTE cajero, en la caja que le tocó hoy
async function sesionDelCajero(userId) {
    const hoy = new Date().toLocaleDateString('en-CA');
    const filas = await query(
        `SELECT s.id, c.nombre AS caja
         FROM asignaciones a
         JOIN cajas c ON c.id = a.caja_id
         JOIN sesiones_caja s ON s.caja_id = a.caja_id AND s.user_id = a.user_id AND s.cerrada_en IS NULL
         WHERE a.user_id = ? AND a.fecha = ?`,
        [userId, hoy]
    );
    return filas.length > 0 ? filas[0] : null;
}

// GET /pedidos/nuevo: pantalla para armar el pedido
// GET /pedidos/nuevo: pantalla para armar el pedido
exports.nuevo = async (req, res) => {
    try {
        const sesion = await sesionDelCajero(req.user.id);
        if (!sesion) {
            return res.redirect('/panel?error=' + encodeURIComponent('Abre tu caja antes de tomar pedidos'));
        }
        if (sesion.caja !== 'Restaurante') {
            return res.redirect('/panel?error=' + encodeURIComponent('Tu caja de hoy no toma pedidos de restaurante'));
        }

        // Productos activos y vigentes hoy, con su categoría, foto y descripción
        const productos = await query(
            `SELECT p.id, p.nombre, p.precio, p.descripcion, p.imagen_url, p.es_temporada,
                    c.nombre AS categoria
             FROM productos p
             JOIN categorias c ON c.id = p.categoria_id
             WHERE p.activo = 1
               AND (p.vigente_desde IS NULL OR p.vigente_desde <= CURDATE())
               AND (p.vigente_hasta IS NULL OR p.vigente_hasta >= CURDATE())
             ORDER BY c.nombre, p.nombre`
        );

        // Ingredientes de todos los productos (solo ingredientes activos)
        const ings = await query(
            `SELECT pi.producto_id, i.id, i.nombre, i.precio_extra, pi.es_fijo, pi.incluido_por_defecto
             FROM producto_ingredientes pi
             JOIN ingredientes i ON i.id = pi.ingrediente_id
             WHERE i.activo = 1
             ORDER BY i.nombre`
        );

        // Armamos cada producto con sus ingredientes clasificados:
        // fijos (no se tocan), quitables (vienen incluidos) y extras (se pueden agregar)
        const lista = productos.map(p => ({
            id: p.id, nombre: p.nombre, categoria: p.categoria, precio: Number(p.precio),
            descripcion: p.descripcion || '',
            imagen_url: p.imagen_url || null,
            temporada: Boolean(p.es_temporada),
            fijos: [], quitables: [], extras: []
        }));
        const porId = {};
        lista.forEach(p => { porId[p.id] = p; });

        ings.forEach(r => {
            const p = porId[r.producto_id];
            if (!p) return; // el producto no está activo o vigente
            const item = { id: r.id, nombre: r.nombre, precio_extra: Number(r.precio_extra) };
            if (r.es_fijo) p.fijos.push(item);
            else if (r.incluido_por_defecto) p.quitables.push(item);
            else p.extras.push(item);
        });

        // Secciones del menú: una por categoría (sin los de temporada) y una aparte para los de temporada
        const secciones = [];
        lista.filter(p => !p.temporada).forEach(p => {
            let sec = secciones.find(s => s.nombre === p.categoria);
            if (!sec) { sec = { id: 'cat-' + secciones.length, nombre: p.categoria, productos: [] }; secciones.push(sec); }
            sec.productos.push(p);
        });
        const deTemporada = lista.filter(p => p.temporada);
        if (deTemporada.length > 0) {
            secciones.push({ id: 'temporada', nombre: 'De temporada', productos: deTemporada });
        }

        const mesas = await query('SELECT id, numero FROM mesas WHERE activa = 1 ORDER BY numero');
        const tipos = await query('SELECT id, nombre FROM tipos_pedido ORDER BY id');

        res.render('pedido_nuevo', {
            user: req.user,
            secciones,
            // Datos para el JavaScript de la página. Se reemplaza "<" para que no rompa el HTML.
            productosJson: JSON.stringify(lista).replace(/</g, '\\u003c'),
            mesas,
            tipos,
            ok: req.query.ok || null,
            mesaOk: Number(req.query.mesa) || null
        });
    } catch (error) {
        console.log(error);
        res.status(500).send('Error en el servidor');
    }
};

// recibe el pedido en JSON y lo guarda.
exports.crear = async (req, res) => {
    let cn = null;
    let q = null;
    try {
        const sesion = await sesionDelCajero(req.user.id);
        if (!sesion || sesion.caja !== 'Restaurante') {
            return res.status(400).json({ error: 'Abre tu caja de restaurante para tomar pedidos' });
        }

        const { tipo_pedido_id, mesa_id, nombre_cliente, items } = req.body;

        const nombre = String(nombre_cliente || '').trim();
        if (!nombre) return res.status(400).json({ error: 'Escribe el nombre del cliente' });
        if (!Array.isArray(items) || items.length === 0 || items.length > 50) {
            return res.status(400).json({ error: 'El pedido está vacío' });
        }

        // Tipo de pedido; si es Local, exige una mesa válida
        const tipos = await query('SELECT id, nombre FROM tipos_pedido WHERE id = ?', [tipo_pedido_id]);
        if (tipos.length === 0) return res.status(400).json({ error: 'Tipo de pedido no válido' });

        let mesaId = null;
        if (tipos[0].nombre === 'Local') {
            const mesa = await query('SELECT id FROM mesas WHERE id = ? AND activa = 1', [mesa_id]);
            if (mesa.length === 0) return res.status(400).json({ error: 'Elige una mesa' });
            mesaId = mesa[0].id;
        }

        // Validamos cada producto y sus cambios contra la base
        const lineas = [];
        for (const item of items) {
            const cantidad = Number(item.cantidad);
            if (!Number.isInteger(cantidad) || cantidad < 1 || cantidad > 50) {
                return res.status(400).json({ error: 'Cantidad no válida' });
            }

            const prod = await query('SELECT id, precio FROM productos WHERE id = ? AND activo = 1', [item.producto_id]);
            if (prod.length === 0) return res.status(400).json({ error: 'Un producto ya no está disponible' });

            // Ingredientes que realmente tiene este producto
            const ings = await query(
                `SELECT i.id, i.precio_extra, pi.es_fijo, pi.incluido_por_defecto
                 FROM producto_ingredientes pi
                 JOIN ingredientes i ON i.id = pi.ingrediente_id
                 WHERE pi.producto_id = ? AND i.activo = 1`,
                [prod[0].id]
            );

            const quitar = [...new Set((Array.isArray(item.quitar) ? item.quitar : []).map(Number))];
            const agregar = [...new Set((Array.isArray(item.agregar) ? item.agregar : []).map(Number))];
            const cambios = [];

            // Solo se puede quitar lo que es quitable (no fijo, incluido por defecto)
            for (const id of quitar) {
                const ing = ings.find(x => x.id === id);
                if (!ing || ing.es_fijo || !ing.incluido_por_defecto) {
                    return res.status(400).json({ error: 'Un ingrediente no se puede quitar' });
                }
                cambios.push({ ingrediente_id: id, accion: 'quitar', precio: 0 });
            }
            // Solo se puede agregar lo que es extra no fijo, no incluido, se cobra su precio actual
            for (const id of agregar) {
                const ing = ings.find(x => x.id === id);
                if (!ing || ing.es_fijo || ing.incluido_por_defecto) {
                    return res.status(400).json({ error: 'Un ingrediente no se puede agregar' });
                }
                cambios.push({ ingrediente_id: id, accion: 'agregar', precio: Number(ing.precio_extra) });
            }

            lineas.push({ producto_id: prod[0].id, cantidad, precio: Number(prod[0].precio), cambios });
        }

        // Guardamos todo en una transacción
        cn = await getConnection();
        q = promisify(cn.query).bind(cn);
        await q('START TRANSACTION');

        // estado_id queda en 1 por defecto
        const pedido = await q(
            'INSERT INTO pedidos (sesion_caja_id, tipo_pedido_id, mesa_id, nombre_cliente) VALUES (?, ?, ?, ?)',
            [sesion.id, tipos[0].id, mesaId, nombre]
        );

        for (const l of lineas) {
            const detalle = await q(
                'INSERT INTO pedido_detalles (pedido_id, producto_id, cantidad, precio_unitario) VALUES (?, ?, ?, ?)',
                [pedido.insertId, l.producto_id, l.cantidad, l.precio]
            );
            for (const c of l.cambios) {
                await q(
                    'INSERT INTO pedido_detalle_ingredientes (pedido_detalle_id, ingrediente_id, accion, precio_cobrado) VALUES (?, ?, ?, ?)',
                    [detalle.insertId, c.ingrediente_id, c.accion, c.precio]
                );
            }
        }

        await q('COMMIT');
                res.json({ ok: true, pedidoId: pedido.insertId, mesaId: mesaId });
    } catch (error) {
        // Si algo falló a la mitad, deshacemos todo lo que se alcanzó a guardar
        if (q) { try { await q('ROLLBACK'); } catch (e) { /* nada */ } }
        console.log(error);
        res.status(500).json({ error: 'Error en el servidor' });
    } finally {
        if (cn) cn.release(); // devolvemos la conexión al pool
    }
};

// ================== TICKETS Y CUENTA DE LA MESA ==================

async function detallesDe(ids) {
    const detalles = await query(
        `SELECT d.id, d.pedido_id, d.cantidad, d.precio_unitario, pr.nombre AS producto
         FROM pedido_detalles d
         JOIN productos pr ON pr.id = d.producto_id
         WHERE d.pedido_id IN (?)
         ORDER BY d.pedido_id, d.id`,
        [ids]
    );
    const cambios = detalles.length > 0 ? await query(
        `SELECT x.pedido_detalle_id, x.accion, x.precio_cobrado, i.nombre
         FROM pedido_detalle_ingredientes x
         JOIN ingredientes i ON i.id = x.ingrediente_id
         WHERE x.pedido_detalle_id IN (?)`,
        [detalles.map(d => d.id)]
    ) : [];

    detalles.forEach(d => {
        d.cambios = cambios.filter(c => c.pedido_detalle_id === d.id);
        const extras = d.cambios
            .filter(c => c.accion === 'agregar')
            .reduce((suma, c) => suma + Number(c.precio_cobrado), 0);
        d.subtotal = (Number(d.precio_unitario) + extras) * d.cantidad;
    });
    return detalles;
}

// Condición reutilizable: el pedido "p" todavía NO tiene un movimiento de tipo Venta (no está pagado)
const SIN_PAGAR = `NOT EXISTS (
    SELECT 1 FROM movimientos_caja mc
    JOIN tipos_movimiento tm ON tm.id = mc.tipo_movimiento_id
    WHERE mc.pedido_id = p.id AND tm.nombre = 'Venta')`;

// La "cuenta" de una mesa = pedidos de esa mesa en la sesión actual, sin cancelados y sin pagar
async function pedidosDeMesa(mesaId, sesionId) {
    return query(
        `SELECT p.id, p.nombre_cliente
         FROM pedidos p
         WHERE p.mesa_id = ? AND p.sesion_caja_id = ? AND p.estado_id <> 4
           AND ${SIN_PAGAR}
         ORDER BY p.id`,
        [mesaId, sesionId]
    );
}

// Dibuja un ticket de 80 mm. Lo usan el ticket de un pedido y el de la cuenta de una mesa.

function dibujarTicket(res, cfg) {
    const ANCHO = 226.77;   
    const M = 14;            
    const W = ANCHO - M * 2; 

    // El alto se calcula según el contenido (mejor que sobre y no que falte)
    const todos = cfg.grupos.reduce((a, g) => a.concat(g.detalles), []);
    const alto = 280 + cfg.datos.length * 12 + cfg.grupos.length * 24
               + todos.reduce((a, d) => a + 28 + d.cambios.length * 11, 0);

    const money = n => '$' + Number(n).toFixed(2);
    const doc = new PDFDocument({ size: [ANCHO, alto], margin: M });

    // "inline" abre el PDF en el navegador, desde donde se puede imprimir o descargar
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', 'inline; filename="' + cfg.archivo + '.pdf"');
    doc.pipe(res);

    function centrado(texto, tam, negrita) {
        doc.font(negrita ? 'Helvetica-Bold' : 'Helvetica').fontSize(tam)
           .text(texto, M, doc.y, { width: W, align: 'center' });
    }
    function linea(texto, tam, negrita) {
        doc.font(negrita ? 'Helvetica-Bold' : 'Helvetica').fontSize(tam)
           .text(texto, M, doc.y, { width: W });
    }
    function fila(izq, der, tam, negrita, sangria) {
        const y = doc.y;
        const sang = sangria || 0;
        doc.font(negrita ? 'Helvetica-Bold' : 'Helvetica').fontSize(tam);
        if (der) doc.text(der, M + W - 60, y, { width: 60, align: 'right' });
        doc.text(izq, M + sang, y, { width: W - 60 - sang });
    }
    function separador() {
        doc.moveDown(0.3);
        doc.moveTo(M, doc.y).lineTo(M + W, doc.y).lineWidth(0.5).dash(2, { space: 2 }).stroke().undash();
        doc.moveDown(0.5);
    }

    // Encabezado
    centrado('SALÓN DE EVENTOS', 14, true);
    centrado(cfg.caja, 8, false);
    separador();

    // Datos (pedido o mesa, fecha, cliente, quién atendió...)
    cfg.datos.forEach(d => linea(d[0], d[1], d[2]));
    separador();

    // Productos, agrupados por pedido (el ticket de un pedido tiene un solo grupo, sin título)
    cfg.grupos.forEach(g => {
        if (g.titulo) {
            linea(g.titulo, 8.5, true);
            doc.moveDown(0.3);
        }
        g.detalles.forEach(d => {
            fila(d.cantidad + '× ' + d.producto, money(d.subtotal), 9, true, 0);
            if (d.cantidad > 1) fila(d.cantidad + ' × ' + money(d.precio_unitario) + ' c/u', '', 7.5, false, 8);
            d.cambios.forEach(c => {
                if (c.accion === 'quitar') {
                    fila('sin ' + c.nombre, '', 7.5, false, 8);
                } else {
                    fila('+ ' + c.nombre, '+' + money(c.precio_cobrado) + (d.cantidad > 1 ? ' c/u' : ''), 7.5, false, 8);
                }
            });
            doc.moveDown(0.3);
        });
    });

    separador();
    fila('TOTAL', money(cfg.total), 12, true, 0);
    doc.moveDown(0.8);
    centrado('¡Gracias por su visita!', 9, false);

    doc.end();
}


exports.ticket = async (req, res) => {
    try {
        const id = Number(req.params.id);

        const pedidos = await query(
            `SELECT p.id, p.nombre_cliente, p.creado_en, t.nombre AS tipo, m.numero AS mesa,
                    c.nombre AS caja, u.name AS cajero, s.user_id AS cajero_id
             FROM pedidos p
             JOIN sesiones_caja s ON s.id = p.sesion_caja_id
             JOIN cajas c ON c.id = s.caja_id
             JOIN users u ON u.id = s.user_id
             JOIN tipos_pedido t ON t.id = p.tipo_pedido_id
             LEFT JOIN mesas m ON m.id = p.mesa_id
             WHERE p.id = ?`,
            [id]
        );
        if (pedidos.length === 0) return res.status(404).send('Pedido no encontrado');
        const p = pedidos[0];

        // Un cajero solo puede ver tickets de pedidos tomados en su propia caja
        if (req.user.role === 'cajero' && p.cajero_id !== req.user.id) {
            return res.status(403).send('No tienes acceso a este ticket');
        }

        const detalles = await detallesDe([id]);
        const total = detalles.reduce((suma, d) => suma + d.subtotal, 0);

        const fecha = new Date(p.creado_en).toLocaleString('es-MX', {
            day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit'
        });

        dibujarTicket(res, {
            archivo: 'ticket-' + p.id,
            caja: p.caja,
            datos: [
                ['Pedido #' + p.id, 11, true],
                ['Fecha: ' + fecha, 8.5, false],
                ['Cliente: ' + p.nombre_cliente, 8.5, false],
                ['Tipo: ' + p.tipo + (p.mesa ? ' · Mesa ' + p.mesa : ''), 8.5, false],
                ['Atendió: ' + p.cajero, 8.5, false]
            ],
            grupos: [{ titulo: null, detalles }],
            total
        });
    } catch (error) {
        console.log(error);
        if (!res.headersSent) res.status(500).send('Error al generar el ticket');
    }
};

//datos de la cuenta de una mesa (JSON, lo usa la pantalla de nuevo pedido)
exports.cuentaMesa = async (req, res) => {
    try {
        const sesion = await sesionDelCajero(req.user.id);
        if (!sesion) return res.status(400).json({ error: 'Abre tu caja' });

        const pedidos = await pedidosDeMesa(Number(req.params.id), sesion.id);
        let total = 0;
        if (pedidos.length > 0) {
            const detalles = await detallesDe(pedidos.map(p => p.id));
            total = detalles.reduce((suma, d) => suma + d.subtotal, 0);
        }
        res.json({
            pedidos: pedidos.map(p => ({ id: p.id, cliente: p.nombre_cliente })),
            total
        });
    } catch (error) {
        console.log(error);
        res.status(500).json({ error: 'Error en el servidor' });
    }
};

//PDF con TODOS los pedidos de la mesa y un solo total
exports.ticketMesa = async (req, res) => {
    try {
        const sesion = await sesionDelCajero(req.user.id);
        if (!sesion) return res.status(400).send('Abre tu caja primero');

        const mesaId = Number(req.params.id);
        const mesas = await query('SELECT numero FROM mesas WHERE id = ?', [mesaId]);
        if (mesas.length === 0) return res.status(404).send('Mesa no encontrada');

        const pedidos = await pedidosDeMesa(mesaId, sesion.id);
        if (pedidos.length === 0) return res.status(404).send('Esta mesa no tiene pedidos en tu caja');

        const detalles = await detallesDe(pedidos.map(p => p.id));
        const grupos = pedidos.map(p => ({
            titulo: 'Pedido #' + p.id + ' · ' + p.nombre_cliente,
            detalles: detalles.filter(d => d.pedido_id === p.id)
        }));
        const total = detalles.reduce((suma, d) => suma + d.subtotal, 0);

        const usuario = await query('SELECT name FROM users WHERE id = ?', [req.user.id]);
        const fecha = new Date().toLocaleString('es-MX', {
            day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit'
        });

        dibujarTicket(res, {
            archivo: 'cuenta-mesa-' + mesas[0].numero,
            caja: sesion.caja,
            datos: [
                ['Cuenta · Mesa ' + mesas[0].numero, 11, true],
                ['Fecha: ' + fecha, 8.5, false],
                ['Atendió: ' + (usuario[0] ? usuario[0].name : ''), 8.5, false]
            ],
            grupos,
            total
        });
    } catch (error) {
        console.log(error);
        if (!res.headersSent) res.status(500).send('Error al generar la cuenta');
    }
};

// Funciones que comparte cobroController.js
exports.helpers = { sesionDelCajero, detallesDe, pedidosDeMesa, dibujarTicket, SIN_PAGAR };