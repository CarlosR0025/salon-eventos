const fs = require('fs');
const path = require('path');
const conexion = require('../Database/DB.js');
const { promisify } = require('util');
const query = promisify(conexion.query).bind(conexion);
const getConnection = promisify(conexion.getConnection).bind(conexion);
const { CAMPOS_INFLABLE, medidasTexto } = require('../utils/inflablesDisponibles');
const { CUOTA_GARANTIA_INFLABLE, terminosRenta, generarContratoInflablePdf } = require('../utils/contratoInflable');
const { DIAS_LIMPIEZA } = require('../utils/limpieza');

// La renta se reserva con al menos estos días de anticipación
const DIAS_ANTICIPACION = 1;

// Los contratos se guardan junto a los del salón, con el nombre renta-<folio>.pdf
const CARPETA_CONTRATOS = path.join(__dirname, '..', 'contratos');

const texto = v => String(v || '').trim();
const aFecha = d => d.toLocaleDateString('en-CA'); 

const DIAS_PROX_RENTAS = 6;
const sumarDiasR = (fecha, n) => { const d = new Date(fecha); d.setDate(d.getDate() + n); return d.toLocaleDateString('en-CA'); };
const redondearR = n => Math.round(n * 100) / 100;

// Busca un dato de la renta por parte del nombre de su columna
function campoDe(fila, patrones) {
    for (const p of patrones) {
        const k = Object.keys(fila).find(x => p.test(x));
        if (k && fila[k] !== null && fila[k] !== undefined) return fila[k];
    }
    return null;
}

// Alertas de pago y de garantía de una renta (para la lista)
function alertasRenta(r) {
    if (r.estado_reserva_id === 4) return { pago: null, garantia: null }; 

    const falta = redondearR(Number(r.total) - Number(r.pagado));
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

const COLUMNAS_RENTA = `ri.*, DATE_FORMAT(ri.fecha_renta, '%Y-%m-%d') AS fecha,
    e.nombre AS estado, i.nombre AS inflable, i.estado_id AS inflable_estado_id,
    c.nombre AS cliente, c.telefono,
    g.estado_garantia_id AS garantia_estado, g.monto AS garantia_monto,
    COALESCE((SELECT SUM(CASE m.tipo_movimiento_id WHEN 1 THEN m.monto WHEN 4 THEN -m.monto ELSE 0 END)
              FROM movimientos_caja m WHERE m.renta_inflable_id = ri.id), 0) AS pagado,
    (SELECT ci.id FROM cambios_inflable ci
      WHERE ci.renta_inflable_id = ri.id AND ci.inflable_nuevo_id IS NULL AND ci.inflable_anterior_id = ri.inflable_id
      ORDER BY ci.id DESC LIMIT 1) AS cambio_pendiente_id`;
const ORIGEN_RENTA = `FROM rentas_inflable ri
    JOIN inflables i ON i.id = ri.inflable_id
    JOIN clientes c ON c.id = ri.cliente_id
    JOIN estados_reserva e ON e.id = ri.estado_reserva_id
    LEFT JOIN garantias g ON g.id = ri.garantia_id`;

function prepararRentas(filas) {
    const hoy = new Date().toLocaleDateString('en-CA');
    return filas.map(r => {
        r.domicilio_txt = campoDe(r, [/^domicilio/, /direccion/, /domicilio/, /entrega/]) || '—';
        r.total = Number(campoDe(r, [/^monto_renta$/, /^monto$/, /^precio/, /^total/, /monto/]) || 0);
        const a = alertasRenta(r);
        r.alerta_pago = a.pago;
        r.alerta_garantia = a.garantia;
        // Una renta que ya pasó pero sigue "Reservada" se muestra como concluida
        r.estado_vista = ([1, 2].includes(r.estado_reserva_id) && r.fecha < hoy) ? 'Concluida' : r.estado;
        return r;
    });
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

// Solo el admin o el cajero asignado HOY a la caja "Inflables" pueden usar este módulo
async function tieneAcceso(req, res) {
    if (req.user.role === 'admin') return true;
    const filas = await query(
        `SELECT c.nombre FROM asignaciones a
         JOIN cajas c ON c.id = a.caja_id
         WHERE a.user_id = ? AND a.fecha = ?`,
        [req.user.id, aFecha(new Date())]
    );
    if (filas.length > 0 && filas[0].nombre === 'Inflables') return true;
    res.status(403).send('Solo el administrador o la caja de Inflables pueden usar este módulo');
    return false;
}

async function inflablesLibres(q, fecha, excluirRentaId = 0) {
    return q(
        `SELECT ${CAMPOS_INFLABLE}, i.precio_dia
         FROM inflables i
         WHERE i.estado_id = 1
           AND NOT EXISTS (
               SELECT 1 FROM rentas_inflable ri
               WHERE ri.inflable_id = i.id AND ri.id <> ? AND ri.estado_reserva_id <> 4
                 AND ri.fecha_renta BETWEEN DATE_SUB(?, INTERVAL ? DAY) AND DATE_ADD(?, INTERVAL ? DAY))
           AND NOT EXISTS (
               SELECT 1 FROM reserva_salon_inflables x
               JOIN reservas_salon rr ON rr.id = x.reserva_salon_id
               WHERE x.inflable_id = i.id AND rr.estado_reserva_id <> 4
                 AND rr.fecha_evento BETWEEN DATE_SUB(?, INTERVAL ? DAY) AND DATE_ADD(?, INTERVAL ? DAY))
         ORDER BY i.nombre`,
        [excluirRentaId, fecha, DIAS_LIMPIEZA, fecha, DIAS_LIMPIEZA, fecha, DIAS_LIMPIEZA, fecha, DIAS_LIMPIEZA]
    );
}

function mostrarFormulario(req, res, extra = {}) {
    res.render('renta_nueva', {
        user: req.user,
        terminos: terminosRenta(CUOTA_GARANTIA_INFLABLE),
        cuota: CUOTA_GARANTIA_INFLABLE,
        minFecha: fechaMinima(),
        form: {},
        error: null,
        ...extra
    });
}

//lista de rentas
exports.listar = async (req, res) => {
    try {
        if (!(await tieneAcceso(req, res))) return;

        const hoy = aFecha(new Date());
        const limite = sumarDiasR(new Date(), DIAS_PROX_RENTAS);

        const proximas = prepararRentas(await query(
            `SELECT ${COLUMNAS_RENTA} ${ORIGEN_RENTA}
             WHERE ri.estado_reserva_id IN (1, 2) AND ri.fecha_renta >= ? AND ri.fecha_renta <= ?
             ORDER BY ri.fecha_renta, ri.id`, [hoy, limite]));
        const lejanas = prepararRentas(await query(
            `SELECT ${COLUMNAS_RENTA} ${ORIGEN_RENTA}
             WHERE ri.estado_reserva_id IN (1, 2) AND ri.fecha_renta > ?
             ORDER BY ri.fecha_renta, ri.id`, [limite]));
        const concluidas = prepararRentas(await query(
            `SELECT ${COLUMNAS_RENTA} ${ORIGEN_RENTA}
             WHERE ri.estado_reserva_id IN (3, 4) OR ri.fecha_renta < ?
             ORDER BY ri.fecha_renta DESC, ri.id DESC
             LIMIT 50`, [hoy]));

        res.render('rentas', {
            user: req.user,
            proximas, lejanas, concluidas,
            diasProximas: DIAS_PROX_RENTAS,
            ok: Number(req.query.ok) || null,
            mensaje: req.query.msg || null,
            error: req.query.error || null
        });
    } catch (error) {
        console.log(error);
        res.status(500).send('Error en el servidor');
    }
};

exports.detalle = async (req, res, next) => {
    try {
        const id = Number(req.params.id);
        if (!Number.isInteger(id)) return next();   
        if (!(await tieneAcceso(req, res))) return;

        const filas = prepararRentas(await query(`SELECT ${COLUMNAS_RENTA} ${ORIGEN_RENTA} WHERE ri.id = ?`, [id]));
        if (filas.length === 0) return res.status(404).send('Renta no encontrada');
        const r = filas[0];

        const cambios = await query(
            `SELECT ci.id, ci.inflable_nuevo_id, ia.nombre AS anterior, inn.nombre AS nuevo
             FROM cambios_inflable ci
             JOIN inflables ia ON ia.id = ci.inflable_anterior_id
             LEFT JOIN inflables inn ON inn.id = ci.inflable_nuevo_id
             WHERE ci.renta_inflable_id = ?
               AND (ci.inflable_nuevo_id IS NOT NULL OR ci.inflable_anterior_id = ?)
             ORDER BY ci.id`, [id, r.inflable_id]);

        res.render('renta_detalle', {
            user: req.user, r, cambios,
            hoy: aFecha(new Date()),
            falta: Math.max(0, redondearR(r.total - Number(r.pagado))),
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
        mostrarFormulario(req, res);
    } catch (error) {
        console.log(error);
        res.status(500).send('Error en el servidor');
    }
};

//el catálogo de los inflables libres ese día (lo usa el formulario)
exports.libres = async (req, res) => {
    try {
        if (!(await tieneAcceso(req, res))) return;
        const fecha = texto(req.query.fecha);
        if (!fechaValida(fecha)) return res.json({ inflables: [] });

        const libres = await inflablesLibres(query, fecha);
        res.json({
            inflables: libres.map(i => ({
                id: i.id, nombre: i.nombre, descripcion: i.descripcion, foto: i.foto,
                medidas: medidasTexto(i), precio: Number(i.precio_dia)
            }))
        });
    } catch (error) {
        console.log(error);
        res.status(500).json({ error: 'Error en el servidor' });
    }
};

//valida todo, guarda la renta y genera el contrato en PDF.
//el precio se lee de la base, no de lo que manda el navegador.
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
        const fecha = texto(b.fecha_renta);
        const inflableId = Number(b.inflable_id);
        const direccion = texto(b.direccion_entrega);
        const firma = texto(b.firma);

        // ----- Cliente -----
        if (!nombre || nombre.length > 100) return fallo('Escribe el nombre del cliente');
        if (!telefono || telefono.length > 20) return fallo('Escribe un teléfono de contacto');
        if (email && (email.length > 150 || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email))) {
            return fallo('El correo no es válido');
        }

        // ----- Fecha -----
        if (!fechaValida(fecha)) return fallo('La fecha no es válida');
        if (fecha < fechaMinima()) {
            return fallo('La renta se reserva con anticipación: la fecha debe ser al menos ' + DIAS_ANTICIPACION + ' día(s) después de hoy');
        }

        // ----- Inflable (el precio sale de la base) -----
        const inflables = await query(
            `SELECT id, nombre, descripcion, largo_m, ancho_m, alto_m, precio_dia
             FROM inflables WHERE id = ? AND estado_id = 1`,
            [inflableId]
        );
        if (inflables.length === 0) return fallo('Elige un inflable de la lista');
        const inflable = inflables[0];

        // ----- Domicilio y condiciones del sitio (US-25, US-26) -----
        if (direccion.length < 10 || direccion.length > 255) {
            return fallo('Escribe la dirección completa de entrega (calle, número, colonia y referencias)');
        }
        if (b.sitio_espacio !== '1' || b.sitio_luz !== '1' || b.sitio_terreno !== '1') {
            return fallo('Confirma las tres condiciones del sitio: espacio, toma de luz y terreno. Si no las cumple, no se puede instalar');
        }

        // ----- Términos y firma -----
        if (b.acepto_terminos !== '1') return fallo('El cliente debe aceptar los términos y condiciones');
        if (firma.length < 3) return fallo('Escribe la firma del cliente (su nombre completo)');

        const usuario = await query('SELECT name FROM users WHERE id = ?', [req.user.id]);

        // ----- Guardado en una transacción -----
        cn = await getConnection();
        q = promisify(cn.query).bind(cn);
        await q('START TRANSACTION');

        // Bloqueamos el inflable: si dos personas lo rentan a la vez, la segunda espera y ya ve que no está libre
        await q('SELECT id FROM inflables WHERE id = ? FOR UPDATE', [inflable.id]);
        const libres = await inflablesLibres(q, fecha);
        if (!libres.find(i => i.id === inflable.id)) {
            await q('ROLLBACK');
            return fallo('Ese inflable ya no está disponible para el ' + fecha.split('-').reverse().join('/') + '. Elige otro');
        }

        // Cliente: si ya existe con ese nombre y teléfono se reutiliza
        const existente = await q('SELECT id FROM clientes WHERE nombre = ? AND telefono = ? LIMIT 1', [nombre, telefono]);
        const clienteId = existente.length > 0
            ? existente[0].id
            : (await q('INSERT INTO clientes (nombre, telefono, email) VALUES (?, ?, ?)', [nombre, telefono, email || null])).insertId;

        const monto = Number(inflable.precio_dia);

        // estado_reserva_id queda en 1 (Reservada) por defecto
        const renta = await q(
            `INSERT INTO rentas_inflable
               (inflable_id, cliente_id, user_id, fecha_renta, direccion_entrega, monto, acepto_terminos)
             VALUES (?, ?, ?, ?, ?, ?, 1)`,
            [inflable.id, clienteId, req.user.id, fecha, direccion, monto]
        );
        const id = renta.insertId;

        // Contrato en PDF: se genera y se guarda ANTES de confirmar la renta
        const pdf = await generarContratoInflablePdf({
            id,
            cliente: nombre, telefono, email,
            inflable: inflable.nombre, medidas: medidasTexto(inflable), descripcion: inflable.descripcion,
            fecha, direccion, monto,
            cuota: CUOTA_GARANTIA_INFLABLE,
            terminos: terminosRenta(CUOTA_GARANTIA_INFLABLE),
            firma,
            firmadoEn: new Date(),
            atendio: usuario[0] ? usuario[0].name : ''
        });
        fs.mkdirSync(CARPETA_CONTRATOS, { recursive: true });
        const archivo = 'renta-' + id + '.pdf';
        rutaArchivo = path.join(CARPETA_CONTRATOS, archivo);
        fs.writeFileSync(rutaArchivo, pdf);

        await q('UPDATE rentas_inflable SET contrato_pdf = ? WHERE id = ?', [archivo, id]);
        await q('COMMIT');

        res.redirect('/rentas-inflables?ok=' + id);
    } catch (error) {
        if (q) { try { await q('ROLLBACK'); } catch (e) { /* nada */ } }
        if (rutaArchivo) { try { fs.rmSync(rutaArchivo, { force: true }); } catch (e) { /* nada */ } }
        console.log(error);
        if (!res.headersSent) res.status(500).send('Error en el servidor');
    } finally {
        if (cn) cn.release();
    }
};

// abre el PDF del contrato guardado
exports.contrato = async (req, res) => {
    try {
        if (!(await tieneAcceso(req, res))) return;

        const id = Number(req.params.id);
        if (!Number.isInteger(id)) return res.status(404).send('Renta no encontrada');
        const filas = await query('SELECT contrato_pdf FROM rentas_inflable WHERE id = ?', [id]);
        if (filas.length === 0 || !filas[0].contrato_pdf) return res.status(404).send('Contrato no encontrado');

        // La ruta se arma con el folio, nunca con texto que venga del navegador
        const ruta = path.join(CARPETA_CONTRATOS, 'renta-' + id + '.pdf');
        if (!fs.existsSync(ruta)) return res.status(404).send('El archivo del contrato no está en el servidor');

        res.setHeader('Content-Type', 'application/pdf');
        res.setHeader('Content-Disposition', 'inline; filename="renta-' + id + '.pdf"');
        fs.createReadStream(ruta).pipe(res);
    } catch (error) {
        console.log(error);
        if (!res.headersSent) res.status(500).send('Error en el servidor');
    }
};

exports.helpers = { tieneAcceso, aFecha, fechaValida, inflablesLibres };