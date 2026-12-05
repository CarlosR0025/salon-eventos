const PDFDocument = require('pdfkit');

// Cuota de garantía de la renta de un inflable. Para cambiarla, cambia este número.
const CUOTA_GARANTIA_INFLABLE = 500;

const money = n => '$' + Number(n).toFixed(2);

// Términos y condiciones de la renta de inflables (según los requisitos del profesor)
function terminosRenta(cuota) {
    return [
        'La renta del inflable es por un día, en la fecha indicada en este contrato. El inflable se entrega y se recoge el mismo día en el domicilio registrado.',
        'El cliente es responsable de que el sitio de instalación sea apto: espacio libre y plano que cubra las medidas del inflable, una toma de corriente cercana y un terreno hábil (firme, sin piedras, vidrios ni objetos punzocortantes, sin charcos ni pendientes).',
        'Si el sitio no cumple las condiciones, el inflable no se instala y no hay reembolso.',
        'Las rentas no tienen devolución: una vez reservada la fecha, si el cliente cancela no se reembolsa el pago.',
        'Se deja una garantía de ' + money(cuota) + '. Si el inflable se entrega en buenas condiciones, la garantía se devuelve; si se entrega en mal estado, el salón se queda con ella.',
        'Si el inflable se daña antes de la fecha, se sugiere otro modelo al cliente. El cliente puede aceptarlo, pedir el reembolso o reagendar su renta.',
        'Mientras haya disponibilidad, el cliente puede cambiar de inflable. Si el nuevo es más barato, se le devuelve la diferencia.',
        'Debe haber un adulto responsable supervisando el inflable durante todo el uso. No se debe usar con lluvia ni viento fuerte.',
        'El cliente se hace responsable de los daños que sufra el inflable mientras esté en su domicilio.'
    ];
}

// Genera el contrato en PDF y lo devuelve como Buffer.
function generarContratoInflablePdf(d) {
    return new Promise((resolve, reject) => {
        const doc = new PDFDocument({ size: 'LETTER', margin: 50 });
        const trozos = [];
        doc.on('data', t => trozos.push(t));
        doc.on('end', () => resolve(Buffer.concat(trozos)));
        doc.on('error', reject);

        const fechaLarga = new Date(d.fecha + 'T00:00:00').toLocaleDateString('es-MX', {
            weekday: 'long', day: 'numeric', month: 'long', year: 'numeric'
        });
        const firmadoEl = d.firmadoEn.toLocaleString('es-MX', {
            day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit'
        });

        function seccion(titulo) {
            doc.moveDown(0.9);
            doc.font('Helvetica-Bold').fontSize(11).fillColor('#1B1538').text(titulo.toUpperCase());
            doc.moveDown(0.3);
            doc.fillColor('#000000');
        }
        function campo(etiqueta, valor) {
            doc.font('Helvetica-Bold').fontSize(10).text(etiqueta + ': ', { continued: true });
            doc.font('Helvetica').text(String(valor));
        }

        doc.font('Helvetica-Bold').fontSize(18).text('SALÓN DE EVENTOS', { align: 'center' });
        doc.font('Helvetica').fontSize(11).text('Contrato de renta de inflable · Folio #' + d.id, { align: 'center' });
        doc.moveDown(0.5);
        doc.moveTo(50, doc.y).lineTo(562, doc.y).lineWidth(0.8).stroke();

        seccion('Datos del cliente');
        campo('Nombre', d.cliente);
        campo('Teléfono', d.telefono);
        if (d.email) campo('Correo', d.email);

        seccion('Inflable rentado');
        campo('Modelo', d.inflable);
        campo('Medidas (largo × ancho × alto)', d.medidas);
        if (d.descripcion) campo('Descripción', d.descripcion);

        seccion('Entrega y recolección');
        campo('Fecha de la renta', fechaLarga);
        campo('Domicilio', d.direccion);
        doc.font('Helvetica').fontSize(9).text('El inflable se entrega y se recoge el mismo día en este domicilio.');

        seccion('Costo');
        campo('Renta por día', money(d.monto));
        campo('Garantía', money(d.cuota) + ' (se devuelve si el inflable se entrega en buenas condiciones)');

        seccion('Condiciones del sitio declaradas por el cliente');
        doc.font('Helvetica').fontSize(9.5);
        [
            'El espacio es suficiente para las medidas del inflable.',
            'Hay una toma de corriente cercana al lugar de instalación.',
            'El terreno es plano, firme y está limpio de objetos peligrosos.'
        ].forEach(t => doc.text('•  ' + t));

        seccion('Términos y condiciones');
        doc.font('Helvetica').fontSize(9.5);
        d.terminos.forEach((t, i) => {
            doc.text((i + 1) + '. ' + t, { align: 'justify' });
            doc.moveDown(0.3);
        });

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

module.exports = { CUOTA_GARANTIA_INFLABLE, terminosRenta, generarContratoInflablePdf };