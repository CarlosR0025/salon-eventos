const fs = require('fs');
const path = require('path');
const conexion = require('../Database/DB.js');
const { promisify } = require('util');
const query = promisify(conexion.query).bind(conexion);
const getConnection = promisify(conexion.getConnection).bind(conexion);
const { terminosPara, generarContratoPdf } = require('../utils/contratoSalon');
const { disponiblesParaFecha, medidasTexto } = require('../utils/inflablesDisponibles');
const { DIAS_LIMPIEZA } = require('../utils/limpieza');

// La fecha del evento debe ser al menos esta cantidad de días después de hoy ("con anticipación")
const DIAS_ANTICIPACION = 1;
// Faltan 6 días o menos para el evento (contando sábados y domingos) = "Próximas"
const DIAS_PROXIMAS = 6;

// Carpeta donde se guardan los contratos en PDF (src/contratos). Se crea sola.
const CARPETA_CONTRATOS = path.join(__dirname, '..', 'contratos');

const texto = v => String(v || '').trim();
const aFecha = d => d.toLocaleDateString('en-CA'); // AAAA-MM-DD en hora local
const sumarDias = (fecha, n) => { const d = new Date(fecha); d.setDate(d.getDate() + n); return aFecha(d); };
const redondear = n => Math.round(n * 100) / 100;

// Alertas de pago y de garantía de una reserva (para la lista)
function alertasDe(r) {
    if (r.estado_reserva_id === 4) return { pago: null, garantia: null };   // cancelada: sin alertas

    const total = redondear(Number(r.total));
    const falta = redondear(total - Number(r.pagado));
    let pago;
    if (falta <= 0) pago = { clase: 'res-si', texto: 'Pagada' };
    else if (Number(r.pagado) > 0) pago = { clase: 'res-medio', texto: 'Pago parcial · falta $' + falta.toFixed(2) };
    else pago = { clase: 'res-no', texto: 'Sin pagar · $' + falta.toFixed(2) };

    const g = r.garantia_estado;
    let garantia;
    if (!g) garantia = { clase: 'res-no', texto: 'Falta la garantía' };
    else if (g === 1) garantia = { clase: 'res-si', texto: 'Garantía recibida' };
    else if (g === 2) garantia = { clase: 'res-nada', texto: 'Garantía devuelta' };
    else garantia = { clase: 'res-nada', texto: 'Garantía retenida' };

    return { pago, garantia };
}

function fechaMinima() {
    const d = new Date();
    d.setDate(d.getDate() + DIAS_ANTICIPACION);
    return aFecha(d);
}

function fechaValida(t) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(t)) return false;
    const f = new Date(t + 'T00:00:00');
    return !isNaN(f.getTime()) && aFecha(f) === t;
}

// Solo el admin o el cajero asignado HOY a la caja "Salón de fiestas" pueden usar este módulo
async function tieneAcceso(req, res) {
    if (req.user.role === 'admin') return true;
    const filas = await query(
        `SELECT c.nombre FROM asignaciones a
         JOIN cajas c ON c.id = a.caja_id
         WHERE a.user_id = ? AND a.fecha = ?`,
        [req.user.id, aFecha(new Date())]
    );
    if (filas.length > 0 && filas[0].nombre === 'Salón de fiestas') return true;
    res.status(403).send('Solo el administrador o la caja de Salón de fiestas pueden usar este módulo');
    return false;
}

// Dibuja el formulario de nueva reserva. "extra" trae el error y lo que ya se había escrito.
async function mostrarFormulario(req, res, extra = {}) {
    const salones = await query(
        `SELECT s.id, s.nombre, s.capacidad_maxima, s.precio_base, s.estado_id, t.nombre AS tamano
         FROM salones s
         JOIN tamanos_salon t ON t.id = s.tamano_id
         WHERE s.estado_id <> 3
         ORDER BY t.id, s.nombre`
    );
    res.render('reserva_nueva', {
        user: req.user,
        salones,
        terminos: terminosPara(true, true),
        minFecha: fechaMinima(),
        form: {},
        error: null,
        ...extra
    });
}


//lista de reservas en tres secciones (próximas, más adelante y concluidas)
exports.listar = async (req, res) => {
    try {
        if (!(await tieneAcceso(req, res))) return;

        const hoy = aFecha(new Date());
        const limite = sumarDias(new Date(), DIAS_PROXIMAS);

        // Total de la reserva = renta + comida no cancelada. Pagado = ventas menos devoluciones
        // (la garantía se maneja aparte, por eso no cuenta aquí).
        const columnas = `r.id, DATE_FORMAT(r.fecha_evento, '%Y-%m-%d') AS fecha,
                          TIME_FORMAT(r.hora_inicio, '%H:%i') AS inicio, TIME_FORMAT(r.hora_fin, '%H:%i') AS fin,
                          r.num_personas, r.con_alimentos, r.es_fiesta_menores, r.monto_renta,
                          r.estado_reserva_id, e.nombre AS estado, s.nombre AS salon,
                          c.nombre AS cliente, c.telefono,
                          g.estado_garantia_id AS garantia_estado,
                          (r.monto_renta + COALESCE((SELECT SUM(d.cantidad * d.precio_unitario)
                                                     FROM reserva_salon_detalles d
                                                     WHERE d.reserva_salon_id = r.id AND d.estado_id <> 4), 0)) AS total,
                          COALESCE((SELECT SUM(CASE m.tipo_movimiento_id WHEN 1 THEN m.monto WHEN 4 THEN -m.monto ELSE 0 END)
                                    FROM movimientos_caja m
                                                                        WHERE m.reserva_salon_id = r.id), 0) AS pagado,
                          (SELECT COUNT(*) FROM cambios_inflable ci
                           WHERE ci.reserva_salon_id = r.id AND ci.avisado = 0
                             AND ci.inflable_nuevo_id IS NOT NULL) AS cambio_aviso,
                          (SELECT COUNT(*) FROM cambios_inflable ci
                           WHERE ci.reserva_salon_id = r.id AND ci.inflable_nuevo_id IS NULL
                             AND EXISTS (SELECT 1 FROM reserva_salon_inflables x
                                         WHERE x.reserva_salon_id = r.id AND x.inflable_id = ci.inflable_anterior_id)) AS cambio_sin`;
        const origen = `FROM reservas_salon r
                        JOIN salones s ON s.id = r.salon_id
                        JOIN clientes c ON c.id = r.cliente_id
                        JOIN estados_reserva e ON e.id = r.estado_reserva_id
                        LEFT JOIN garantias g ON g.id = r.garantia_id`;

        const preparar = filas => filas.map(r => {
            const a = alertasDe(r);
            r.alerta_pago = a.pago;
            r.alerta_garantia = a.garantia;
            // Un evento que ya pasó pero sigue "Reservada" se muestra como concluido
            r.estado_vista = ([1, 2].includes(r.estado_reserva_id) && r.fecha < hoy) ? 'Concluida' : r.estado;
            return r;
        });

        const proximas = preparar(await query(
            `SELECT ${columnas} ${origen}
             WHERE r.estado_reserva_id IN (1, 2) AND r.fecha_evento >= ? AND r.fecha_evento <= ?
             ORDER BY r.fecha_evento, r.hora_inicio`,
            [hoy, limite]
        ));
        const lejanas = preparar(await query(
            `SELECT ${columnas} ${origen}
             WHERE r.estado_reserva_id IN (1, 2) AND r.fecha_evento > ?
             ORDER BY r.fecha_evento, r.hora_inicio`,
            [limite]
        ));
        const concluidas = preparar(await query(
            `SELECT ${columnas} ${origen}
             WHERE r.estado_reserva_id IN (3, 4) OR r.fecha_evento < ?
             ORDER BY r.fecha_evento DESC, r.hora_inicio DESC
             LIMIT 50`,
            [hoy]
        ));

        res.render('reservas', {
            user: req.user,
            proximas, lejanas, concluidas,
            diasProximas: DIAS_PROXIMAS,
            ok: Number(req.query.ok) || null,
            mensaje: req.query.msg || null,
            error: req.query.error || null
        });
    } catch (error) {
        console.log(error);
        res.status(500).send('Error en el servidor');
    }
};//lista de reservas en tres secciones (próximas, más adelante y concluidas)
exports.listar = async (req, res) => {
    try {
        if (!(await tieneAcceso(req, res))) return;

        const hoy = aFecha(new Date());
        const limite = sumarDias(new Date(), DIAS_PROXIMAS);

        const columnas = `r.id, DATE_FORMAT(r.fecha_evento, '%Y-%m-%d') AS fecha,
                          TIME_FORMAT(r.hora_inicio, '%H:%i') AS inicio, TIME_FORMAT(r.hora_fin, '%H:%i') AS fin,
                          r.num_personas, r.con_alimentos, r.es_fiesta_menores, r.monto_renta,
                          r.estado_reserva_id, e.nombre AS estado, s.nombre AS salon,
                          c.nombre AS cliente, c.telefono,
                          g.estado_garantia_id AS garantia_estado,
                          (r.monto_renta + COALESCE((SELECT SUM(d.cantidad * d.precio_unitario)
                                                     FROM reserva_salon_detalles d
                                                     WHERE d.reserva_salon_id = r.id AND d.estado_id <> 4), 0)) AS total,
                          COALESCE((SELECT SUM(CASE m.tipo_movimiento_id WHEN 1 THEN m.monto WHEN 4 THEN -m.monto ELSE 0 END)
                                    FROM movimientos_caja m
                                    WHERE m.reserva_salon_id = r.id), 0) AS pagado`;
        const origen = `FROM reservas_salon r
                        JOIN salones s ON s.id = r.salon_id
                        JOIN clientes c ON c.id = r.cliente_id
                        JOIN estados_reserva e ON e.id = r.estado_reserva_id
                        LEFT JOIN garantias g ON g.id = r.garantia_id`;

        const preparar = filas => filas.map(r => {
            const a = alertasDe(r);
            r.alerta_pago = a.pago;
            r.alerta_garantia = a.garantia;
            // Un evento que ya pasó pero sigue "Reservada" se muestra como concluido
            r.estado_vista = ([1, 2].includes(r.estado_reserva_id) && r.fecha < hoy) ? 'Concluida' : r.estado;
            return r;
        });

        const proximas = preparar(await query(
            `SELECT ${columnas} ${origen}
             WHERE r.estado_reserva_id IN (1, 2) AND r.fecha_evento >= ? AND r.fecha_evento <= ?
             ORDER BY r.fecha_evento, r.hora_inicio`,
            [hoy, limite]
        ));
        const lejanas = preparar(await query(
            `SELECT ${columnas} ${origen}
             WHERE r.estado_reserva_id IN (1, 2) AND r.fecha_evento > ?
             ORDER BY r.fecha_evento, r.hora_inicio`,
            [limite]
        ));
        const concluidas = preparar(await query(
            `SELECT ${columnas} ${origen}
             WHERE r.estado_reserva_id IN (3, 4) OR r.fecha_evento < ?
             ORDER BY r.fecha_evento DESC, r.hora_inicio DESC
             LIMIT 50`,
            [hoy]
        ));

        res.render('reservas', {
            user: req.user,
            proximas, lejanas, concluidas,
            diasProximas: DIAS_PROXIMAS,
            ok: Number(req.query.ok) || null,
            mensaje: req.query.msg || null,
            error: req.query.error || null
        });
    } catch (error) {
        console.log(error);
        res.status(500).send('Error en el servidor');
    }
};

exports.nueva = async (req, res) => {
    try {
        if (!(await tieneAcceso(req, res))) return;
        await mostrarFormulario(req, res);
    } catch (error) {
        console.log(error);
        res.status(500).send('Error en el servidor');
    }
};

// Devuelve los horarios ya ocupados de ese salón ese día (lo usa el formulario)
exports.disponibilidad = async (req, res) => {
    try {
        if (!(await tieneAcceso(req, res))) return;

        const salonId = Number(req.query.salon_id);
        const fecha = texto(req.query.fecha);
        if (!salonId || !fechaValida(fecha)) return res.json({ ocupados: [], cercanos: [], dias_limpieza: DIAS_LIMPIEZA });

        const ocupados = await query(
            `SELECT id, TIME_FORMAT(hora_inicio, '%H:%i') AS inicio, TIME_FORMAT(hora_fin, '%H:%i') AS fin
             FROM reservas_salon
             WHERE salon_id = ? AND fecha_evento = ? AND estado_reserva_id <> 4
             ORDER BY hora_inicio`,
            [salonId, fecha]
        );

        // Eventos de otros días que quedan dentro de los días de limpieza de esa fecha
        const cercanos = await query(
            `SELECT id, DATE_FORMAT(fecha_evento, '%d/%m/%Y') AS fecha
             FROM reservas_salon
             WHERE salon_id = ? AND estado_reserva_id <> 4 AND fecha_evento <> ?
               AND fecha_evento BETWEEN DATE_SUB(?, INTERVAL ? DAY) AND DATE_ADD(?, INTERVAL ? DAY)
             ORDER BY fecha_evento`,
            [salonId, fecha, fecha, DIAS_LIMPIEZA, fecha, DIAS_LIMPIEZA]
        );
        res.json({ ocupados, cercanos, dias_limpieza: DIAS_LIMPIEZA });
    } catch (error) {
        console.log(error);
        res.status(500).json({ error: 'Error en el servidor' });
    }
};

// Devuelve los brincolines libres ese día y cuántos incluye el salón (lo usa el formulario)
exports.brincolines = async (req, res) => {
    try {
        if (!(await tieneAcceso(req, res))) return;

        const vacio = { max: 0, tamano: '', inflables: [] };
        const salonId = Number(req.query.salon_id);
        const fecha = texto(req.query.fecha);
        if (!salonId || !fechaValida(fecha)) return res.json(vacio);

        const s = await query(
            `SELECT t.nombre AS tamano, t.max_inflables AS max
             FROM salones s JOIN tamanos_salon t ON t.id = s.tamano_id
             WHERE s.id = ?`,
            [salonId]
        );
        if (s.length === 0) return res.json(vacio);

        const libres = await disponiblesParaFecha(query, 0, fecha);
        res.json({
            max: s[0].max,
            tamano: s[0].tamano,
            inflables: libres.map(i => ({
                id: i.id, nombre: i.nombre, descripcion: i.descripcion, foto: i.foto, medidas: medidasTexto(i)
            }))
        });
    } catch (error) {
        console.log(error);
        res.status(500).json({ error: 'Error en el servidor' });
    }
};

//valida todo, guarda la reserva y genera el contrato en PDF.
//el precio y el aforo se leen de la base, no de lo que manda el navegador.
exports.crear = async (req, res) => {
    let cn = null;
    let q = null;
    let rutaArchivo = null;
    try {
        if (!(await tieneAcceso(req, res))) return;

        const b = req.body;
        const fallo = mensaje => mostrarFormulario(req, res, { form: b, error: mensaje });

        const nombre = texto(b.cliente_nombre);
        const telefono = texto(b.cliente_telefono);
        const email = texto(b.cliente_email);
        const salonId = Number(b.salon_id);
        const fecha = texto(b.fecha_evento);
        const inicio = texto(b.hora_inicio);
        const fin = texto(b.hora_fin);
        const personas = Number(b.num_personas);
        const conAlimentos = b.con_alimentos === '1' ? 1 : 0;
        const esMenores = b.es_fiesta_menores === '1' ? 1 : 0;
        const adulto = texto(b.adulto_responsable);
        const firma = texto(b.firma);

        // ----- Datos del cliente -----
        if (!nombre || nombre.length > 100) return fallo('Escribe el nombre del cliente');
        if (!telefono || telefono.length > 20) return fallo('Escribe un teléfono de contacto');
        if (email && (email.length > 150 || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email))) {
            return fallo('El correo no es válido');
        }

             // ----- Salón -----
        const salones = await query(
            `SELECT s.id, s.nombre, s.capacidad_maxima, s.precio_base, s.estado_id, t.nombre AS tamano, t.max_inflables
             FROM salones s JOIN tamanos_salon t ON t.id = s.tamano_id
             WHERE s.id = ? AND s.estado_id <> 3`,
            [salonId]
        );
        if (salones.length === 0) return fallo('Elige un salón');
        const salon = salones[0];
        if (salon.estado_id === 2) {
            return fallo('El ' + salon.nombre + ' está en limpieza y no se puede reservar hasta que el encargado lo dé de alta');
        }
                // ----- Brincolín incluido (opcional) -----
        const inflableIds = [...new Set([].concat(b.inflables || []).map(Number))];
        if (inflableIds.some(n => !Number.isInteger(n) || n < 1)) return fallo('Hay un brincolín que no es válido');
        if (inflableIds.length > salon.max_inflables) {
            return fallo('El salón ' + salon.tamano.toLowerCase() + ' incluye máximo ' + salon.max_inflables
                + (salon.max_inflables === 1 ? ' brincolín' : ' brincolines'));
        }
        const nombresInflables = [];

        // ----- Fecha y horario -----
        if (!fechaValida(fecha)) return fallo('La fecha no es válida');
        if (fecha < fechaMinima()) {
            return fallo('El salón se reserva con anticipación: la fecha debe ser al menos ' + DIAS_ANTICIPACION + ' día(s) después de hoy');
        }
        if (!/^\d{2}:\d{2}$/.test(inicio) || !/^\d{2}:\d{2}$/.test(fin)) return fallo('Elige la hora de inicio y la de fin');
        if (inicio >= fin) return fallo('La hora de fin debe ser después de la hora de inicio');

        // ----- Aforo-----
        if (!Number.isInteger(personas) || personas < 1) return fallo('Escribe cuántas personas asistirán');
        if (personas > salon.capacidad_maxima) {
            return fallo('Se excede el aforo: el ' + salon.nombre + ' admite máximo ' + salon.capacidad_maxima + ' personas');
        }

        // ----- Fiesta de menores -----
        if (esMenores && !adulto) return fallo('En una fiesta de menores debe haber un adulto responsable');

        // ----- Términos y firma -----
        if (b.acepto_terminos !== '1') return fallo('El cliente debe aceptar los términos y condiciones');
        if (firma.length < 3) return fallo('Escribe la firma del cliente (su nombre completo)');

        const usuario = await query('SELECT name FROM users WHERE id = ?', [req.user.id]);

        // ----- Guardado en una transacción -----
        cn = await getConnection();
        q = promisify(cn.query).bind(cn);
        await q('START TRANSACTION');

        // Bloqueamos el salón: si dos personas reservan a la vez, la segunda espera y ya ve el choque
        await q('SELECT id FROM salones WHERE id = ? FOR UPDATE', [salon.id]);
                if (inflableIds.length > 0) {
            await q('SELECT id FROM inflables WHERE id IN (?) ORDER BY id FOR UPDATE', [inflableIds]);
        }

        // Dos horarios se empalman si uno empieza antes de que el otro termine.
        const choques = await q(
            `SELECT TIME_FORMAT(hora_inicio, '%H:%i') AS inicio, TIME_FORMAT(hora_fin, '%H:%i') AS fin
             FROM reservas_salon
             WHERE salon_id = ? AND fecha_evento = ? AND estado_reserva_id <> 4
               AND hora_inicio < ? AND hora_fin > ?
             LIMIT 1`,
            [salon.id, fecha, fin, inicio]
        );
        if (choques.length > 0) {
            await q('ROLLBACK');
            return fallo('El ' + salon.nombre + ' ya está reservado ese día de ' + choques[0].inicio + ' a ' + choques[0].fin);
        }

                // Después de cada evento el salón necesita días de limpieza: no se reserva muy cerca de otro evento
        const cercanos = await q(
            `SELECT DATE_FORMAT(fecha_evento, '%d/%m/%Y') AS f
             FROM reservas_salon
             WHERE salon_id = ? AND estado_reserva_id <> 4 AND fecha_evento <> ?
               AND fecha_evento BETWEEN DATE_SUB(?, INTERVAL ? DAY) AND DATE_ADD(?, INTERVAL ? DAY)
             ORDER BY ABS(DATEDIFF(fecha_evento, ?))
             LIMIT 1`,
            [salon.id, fecha, fecha, DIAS_LIMPIEZA, fecha, DIAS_LIMPIEZA, fecha]
        );
        if (cercanos.length > 0) {
            await q('ROLLBACK');
            return fallo('El ' + salon.nombre + ' tiene otro evento el ' + cercanos[0].f + '. Después de cada evento necesita '
                + DIAS_LIMPIEZA + ' días de limpieza: elige una fecha con al menos ' + (DIAS_LIMPIEZA + 1) + ' días de diferencia');
        }

        // Cliente: si ya existe con ese nombre y teléfono se reutiliza
        const existente = await q('SELECT id FROM clientes WHERE nombre = ? AND telefono = ? LIMIT 1', [nombre, telefono]);
        const clienteId = existente.length > 0
            ? existente[0].id
            : (await q('INSERT INTO clientes (nombre, telefono, email) VALUES (?, ?, ?)', [nombre, telefono, email || null])).insertId;

        const monto = Number(salon.precio_base);

        // estado_reserva_id queda en 1 (Reservada) por defecto
        const reserva = await q(
            `INSERT INTO reservas_salon
               (salon_id, cliente_id, user_id, fecha_evento, hora_inicio, hora_fin, num_personas,
                con_alimentos, es_fiesta_menores, adulto_responsable, monto_renta, acepto_terminos)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`,
            [salon.id, clienteId, req.user.id, fecha, inicio, fin, personas,
             conAlimentos, esMenores, esMenores ? adulto : null, monto]
        );
        const id = reserva.insertId;
                // Brincolines elegidos: se revisa que sigan libres ese día y se guardan con la reserva
        if (inflableIds.length > 0) {
            const libres = await disponiblesParaFecha(q, id, fecha);
            for (const inflableId of inflableIds) {
                const elegido = libres.find(i => i.id === inflableId);
                if (!elegido) {
                    await q('ROLLBACK');
                    return fallo('Uno de los brincolines ya no está disponible para esa fecha. Elige otro');
                }
                await q('INSERT INTO reserva_salon_inflables (reserva_salon_id, inflable_id) VALUES (?, ?)', [id, inflableId]);
                nombresInflables.push(elegido.nombre);
            }
        }
        // Contrato en PDF: se genera y se guarda ANTES de confirmar la reserva
        const pdf = await generarContratoPdf({
            id,
            cliente: nombre, telefono, email,
            salon: salon.nombre, tamano: salon.tamano, capacidad: salon.capacidad_maxima,
            fecha, inicio, fin, personas,
            conAlimentos, esMenores, adulto,
            monto,
                        brincolines: nombresInflables,
            terminos: terminosPara(conAlimentos, esMenores),
            firma,
            firmadoEn: new Date(),
            atendio: usuario[0] ? usuario[0].name : ''
        });
        fs.mkdirSync(CARPETA_CONTRATOS, { recursive: true });
        const archivo = 'contrato-' + id + '.pdf';
        rutaArchivo = path.join(CARPETA_CONTRATOS, archivo);
        fs.writeFileSync(rutaArchivo, pdf);

        await q('UPDATE reservas_salon SET contrato_pdf = ? WHERE id = ?', [archivo, id]);
        await q('COMMIT');

        res.redirect('/reservas?ok=' + id);
    } catch (error) {
        // Si algo falló, deshacemos la reserva y borramos el PDF a medias
        if (q) { try { await q('ROLLBACK'); } catch (e) { /* nada */ } }
        if (rutaArchivo) { try { fs.rmSync(rutaArchivo, { force: true }); } catch (e) { /* nada */ } }
        console.log(error);
        if (!res.headersSent) res.status(500).send('Error en el servidor');
    } finally {
        if (cn) cn.release(); // devolvemos la conexión al pool
    }
};

//abre el PDF del contrato guardado
exports.contrato = async (req, res) => {
    try {
        if (!(await tieneAcceso(req, res))) return;

        const id = Number(req.params.id);
        const filas = await query('SELECT contrato_pdf FROM reservas_salon WHERE id = ?', [id]);
        if (filas.length === 0 || !filas[0].contrato_pdf) return res.status(404).send('Contrato no encontrado');

        // La ruta se arma con el número de reserva, nunca con texto que venga del navegador
        const ruta = path.join(CARPETA_CONTRATOS, 'contrato-' + id + '.pdf');
        if (!fs.existsSync(ruta)) return res.status(404).send('El archivo del contrato no está en el servidor');

        res.setHeader('Content-Type', 'application/pdf');
        res.setHeader('Content-Disposition', 'inline; filename="contrato-' + id + '.pdf"');
        fs.createReadStream(ruta).pipe(res);
    } catch (error) {
        console.log(error);
        if (!res.headersSent) res.status(500).send('Error en el servidor');
    }
};

//cancela una reserva (queda libre la fecha y el horario).
exports.cancelar = async (req, res) => {
    try {
        if (!(await tieneAcceso(req, res))) return;

        const id = Number(req.params.id);
        const r = await query(
            'UPDATE reservas_salon SET estado_reserva_id = 4 WHERE id = ? AND estado_reserva_id = 1',
            [id]
        );
        if (r.affectedRows === 0) {
            return res.redirect('/reservas?error=' + encodeURIComponent('No se pudo cancelar esa reserva'));
        }
        res.redirect('/reservas?msg=' + encodeURIComponent('Reserva #' + id + ' cancelada'));
    } catch (error) {
        console.log(error);
        res.status(500).send('Error en el servidor');
    }
};

exports.helpers = { tieneAcceso, aFecha };