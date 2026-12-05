const PDFDocument = require('pdfkit');

// Términos que siempre aplican
const TERMINOS_GENERALES = [
    'El cliente renta el salón únicamente en la fecha y el horario indicados en este contrato.',
    'No se puede exceder el aforo máximo del salón. No se aceptan más personas que las permitidas.',
    'No se permiten vendedores externos de alimentos ni bebidas dentro del salón.',
    'No se permiten grupos musicales. La renta incluye bocina.',
    'La renta incluye un brincolín (en el salón grande, hasta dos), que el cliente elige del catálogo disponible en la fecha del evento.',
    'El cliente deja una cuota de garantía, cuyo monto se registra al momento del pago. Si el lugar se entrega limpio y en buenas condiciones, la cuota se devuelve; si se entrega en mal estado, el salón se queda con la cuota.',
    'Si hay un reembolso, el dinero se devuelve por el mismo método de pago con el que se pagó la renta.'
];

// Solo si la renta incluye alimentos
const TERMINOS_ALIMENTOS = [
    'Los alimentos son los del menú vigente del restaurante. No se incluyen menús especiales ni modificaciones por pieza en cantidades grandes.',
    'Los alimentos se venden enteros (por ejemplo, pizzas completas, no rebanadas).',
    'Con alimentos, el servicio incluye desechables y el lugar se entrega sin basura.',
    'Los alimentos se piden con anticipación al evento y se pueden cancelar solo antes de que inicie su preparación.'
];

// Solo si es fiesta de menores
const TERMINOS_MENORES = [
    'En fiestas de menores debe haber un adulto responsable de ellos durante todo el evento.'
];

// Devuelve la lista de términos que aplican según las opciones de la reserva
function terminosPara(conAlimentos, esMenores) {
    return [].concat(
        TERMINOS_GENERALES,
        conAlimentos ? TERMINOS_ALIMENTOS : [],
        esMenores ? TERMINOS_MENORES : []
    );
}

// Genera el contrato en PDF y lo devuelve como Buffer (para guardarlo en un archivo).
function generarContratoPdf(d) {
    return new Promise((resolve, reject) => {
        const doc = new PDFDocument({ size: 'LETTER', margin: 50 });
        const trozos = [];
        doc.on('data', t => trozos.push(t));
        doc.on('end', () => resolve(Buffer.concat(trozos)));
        doc.on('error', reject);

        const money = n => '$' + Number(n).toFixed(2);
        const fechaLarga = new Date(d.fecha + 'T00:00:00').toLocaleDateString('es-MX', {
            weekday: 'long', day: 'numeric', month: 'long', year: 'numeric'
        });
        const firmadoEl = d.firmadoEn.toLocaleString('es-MX', {
            day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit'
        });

        // Título de cada sección
        function seccion(titulo) {
            doc.moveDown(0.9);
            doc.font('Helvetica-Bold').fontSize(11).fillColor('#1B1538').text(titulo.toUpperCase());
            doc.moveDown(0.3);
            doc.fillColor('#000000');
        }
        // Línea "Etiqueta: valor"
        function campo(etiqueta, valor) {
            doc.font('Helvetica-Bold').fontSize(10).text(etiqueta + ': ', { continued: true });
            doc.font('Helvetica').text(String(valor));
        }

        // Encabezado
        doc.font('Helvetica-Bold').fontSize(18).text('SALÓN DE EVENTOS', { align: 'center' });
        doc.font('Helvetica').fontSize(11).text('Contrato de renta de salón · Folio #' + d.id, { align: 'center' });
        doc.moveDown(0.5);
        doc.moveTo(50, doc.y).lineTo(562, doc.y).lineWidth(0.8).stroke();

        seccion('Datos del cliente');
        campo('Nombre', d.cliente);
        campo('Teléfono', d.telefono);
        if (d.email) campo('Correo', d.email);

        seccion('Datos del evento');
        campo('Salón', d.salon + ' (' + d.tamano + ') · capacidad máxima ' + d.capacidad + ' personas');
        campo('Fecha', fechaLarga);
        campo('Horario', d.inicio + ' a ' + d.fin);
        campo('Personas esperadas', d.personas);
        campo('Incluye alimentos', d.conAlimentos ? 'Sí' : 'No');
                if (d.brincolines && d.brincolines.length > 0) campo('Brincolín incluido', d.brincolines.join(', '));
        campo('Fiesta de menores', d.esMenores ? 'Sí · Adulto responsable: ' + d.adulto : 'No');

        seccion('Costo');
        campo('Renta del salón', money(d.monto));
        if (d.conAlimentos) {
            doc.font('Helvetica').fontSize(9)
               .text('Los alimentos se cobran aparte, según el menú vigente, y se piden con anticipación.');
        }

        seccion('Términos y condiciones');
        doc.font('Helvetica').fontSize(9.5);
        d.terminos.forEach((t, i) => {
            doc.text((i + 1) + '. ' + t, { align: 'justify' });
            doc.moveDown(0.3);
        });

        // Firma (si queda muy abajo, pasa a una hoja nueva)
        if (doc.y > 600) doc.addPage();
        seccion('Firma');
        doc.font('Helvetica').fontSize(10)
           .text('El cliente declara haber leído y aceptado los términos y condiciones de este contrato.');
        doc.moveDown(1.5);
        const y = doc.y;
        doc.font('Helvetica-Oblique').fontSize(14).text(d.firma, 50, y, { width: 250 });
        doc.moveTo(50, y + 22).lineTo(300, y + 22).lineWidth(0.6).stroke();
        doc.font('Helvetica').fontSize(9)
           .text('Firma del cliente (firmado electrónicamente el ' + firmadoEl + ')', 50, y + 26, { width: 330 });
        doc.moveDown(1.5);
        doc.fontSize(9).text('Atendió: ' + d.atendio, 50);

        doc.end();
    });
}

module.exports = { terminosPara, generarContratoPdf };