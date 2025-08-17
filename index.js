const { Client, LocalAuth, MessageMedia } = require('whatsapp-web.js');
const qrcode = require('qrcode-terminal');
const fs = require('fs');
const path = require('path');

// Configuración
const CITAS_FILE = path.join(__dirname, 'citas.json');
const ARCHIVOS_DIR = path.join(__dirname, 'archivos');
// Cambiado para Railway: OWNER_NUMBER usa variable de entorno si está definida
const OWNER_NUMBER = process.env.OWNER_NUMBER || '50254931413@c.us';

const FESTIVOS = [
    '2025-01-01', '2025-05-01', '2025-07-20', '2025-08-07', '2025-12-08', '2025-12-25'
];

if (!fs.existsSync(ARCHIVOS_DIR)) fs.mkdirSync(ARCHIVOS_DIR);
if (!fs.existsSync(CITAS_FILE)) fs.writeFileSync(CITAS_FILE, JSON.stringify([]));

const client = new Client({ authStrategy: new LocalAuth() });

client.on('qr', qr => qrcode.generate(qr, { small: true }));
client.on('ready', () => console.log('✅ Bot listo'));

let sesiones = {};
let solicitudesPendientes = {};
let archivosPendientes = {}; // Para guardar archivos temporales hasta tener los datos

function horarioValido(fechaStr, horaStr) {
    const date = new Date(`${fechaStr}T${horaStr}:00`);
    const day = date.getDay();
    const hours = date.getHours();
    const minutes = date.getMinutes();

    if (FESTIVOS.includes(fechaStr)) return false;
    if (day === 0) return false;

    if (day >= 1 && day <= 5) {
        if (
            (hours === 8 && minutes >= 30) ||
            (hours > 8 && hours < 13) ||
            (hours === 13 && minutes <= 30) ||
            (hours === 14 && minutes >= 30) ||
            (hours > 14 && hours < 17) ||
            (hours === 17 && minutes <= 30)
        ) return true;
    }
    if (day === 6) {
        if (
            (hours === 8 && minutes >= 30) ||
            (hours > 8 && hours < 13) ||
            (hours === 13 && minutes === 0)
        ) return true;
    }
    return false;
}

function fechaValida(fechaStr) {
    const date = new Date(`${fechaStr}T00:00:00`);
    const day = date.getDay();
    if (FESTIVOS.includes(fechaStr)) return false;
    if (day === 0) return false;
    return true;
}

function guardarCita(cita) {
    const citas = JSON.parse(fs.readFileSync(CITAS_FILE));
    citas.push(cita);
    fs.writeFileSync(CITAS_FILE, JSON.stringify(citas, null, 2));
}

function actualizarCita(citaOriginal, citaActualizada) {
    let citas = JSON.parse(fs.readFileSync(CITAS_FILE));
    citas = citas.map(c =>
        c.nombre === citaOriginal.nombre &&
        c.dpi === citaOriginal.dpi &&
        c.fecha === citaOriginal.fecha &&
        c.hora === citaOriginal.hora
        ? citaActualizada : c
    );
    fs.writeFileSync(CITAS_FILE, JSON.stringify(citas, null, 2));
}

// Menú principal para usuarios normales
function menuPrincipal() {
    return `
*Bienvenido a Integracenter* 👋

Por favor, elija una opción:
────────────────────────────
1️⃣ Agendar cita
2️⃣ Ver / Cancelar / Reprogramar cita
3️⃣ Ofertas y promociones
4️⃣ Información general
5️⃣ Comunicarte con un asesor
────────────────────────────
*Responda con el número de la opción que desea realizar.*
Puede enviar imágenes o documentos en cualquier momento para ser gestionados por un asesor.
`;
}

// Menú exclusivo para el owner
function menuOwner() {
    return `
*Menú de administración Integracenter* 🛠️
────────────────────────────
1️⃣ 📋 Citas por confirmar
2️⃣ 📅 Citas de hoy
3️⃣ 📖 Historial de citas
4️⃣ 📎 Documentos recibidos (gestionar)
5️⃣ 🚪 Salir
────────────────────────────
*Responda con el número de la opción que desea realizar.*
`;
}

function menuServicios() {
    return `
*Áreas de servicio:*
────────────────────────────
1️⃣ Odontología
2️⃣ Óptica
────────────────────────────
*Indique el número de la opción deseada.*
`;
}

function menuOdontologia() {
    return `
*Odontología:*
────────────────────────────
1️⃣ Consulta primera vez (30 min)
2️⃣ Limpieza oral (45 min)
3️⃣ Ortodoncia (60 min)
────────────────────────────
*Indique el número de la opción deseada.*
`;
}

function menuOptica() {
    return `
*Óptica:*
────────────────────────────
1️⃣ Examen de la vista (30 min)
2️⃣ Venta de lentes con fórmula (45 min)
3️⃣ Reparación de monturas (20 min)
────────────────────────────
*Indique el número de la opción deseada.*
`;
}

// Utilidad para obtener citas de hoy
function citasDeHoy() {
    const hoy = new Date();
    const hoyStr = hoy.toISOString().slice(0, 10);
    const citas = JSON.parse(fs.readFileSync(CITAS_FILE));
    return citas.filter(c => c.fecha === hoyStr);
}

// Utilidad para obtener citas pendientes
function citasPendientes() {
    const citas = JSON.parse(fs.readFileSync(CITAS_FILE));
    return citas.filter(c => c.estado === 'pendiente');
}

// Utilidad para obtener historial
function citasHistorial() {
    const citas = JSON.parse(fs.readFileSync(CITAS_FILE));
    return citas.filter(c => c.estado !== 'pendiente');
}

// Utilidad para listar documentos recibidos
function documentosRecibidos() {
    const files = fs.readdirSync(ARCHIVOS_DIR);
    // Buscar archivos y asociar info de usuario si existe
    let docs = [];
    files.forEach(f => {
        if (f.startsWith('documento_')) {
            // Buscar info en archivosPendientes
            let partes = f.split('_');
            let chatId = partes[1];
            let infoPath = path.join(ARCHIVOS_DIR, f.replace('.','_info.'));
            let info = null;
            if (fs.existsSync(infoPath)) {
                info = JSON.parse(fs.readFileSync(infoPath));
            }
            docs.push({ file: f, chatId, info });
        }
    });
    return docs;
}

// Normaliza hora a formato HH:MM
function normalizarHora(hora) {
    const match = hora.match(/^(\d{1,2}):(\d{2})$/);
    if (!match) return null;
    let h = match[1];
    let m = match[2];
    if (h.length === 1) h = '0' + h;
    return `${h}:${m}`;
}

// Mensaje elegante para pedir hora
function mensajePedirHora() {
    return `
🕒 *Por favor, ingrese la hora para la cita (HH:MM)*

Ejemplo: *09:30*  |  *15:00*

────────────────────────────
*Horario de atención:*
Lunes a viernes: 8:30 - 13:30 y 14:30 - 17:30
Sábados: 8:30 - 13:00
────────────────────────────
`;
}

client.on('message', async msg => {
    const chatId = msg.from;
    const texto = msg.body.trim();

    // Recibir imágenes/documentos en cualquier momento
    if (msg.hasMedia) {
        const media = await msg.downloadMedia();
        const ext = media.mimetype.split('/')[1];
        const fileName = `documento_${chatId}_${Date.now()}.${ext}`;

        // Si no hay nombre/DPI, pedirlos antes de guardar el archivo
        let datos = sesiones[chatId] || {};
        if (!datos.nombre || !datos.dpi) {
            archivosPendientes[chatId] = { media, ext, fileName };
            await msg.reply(
                '📎 Veo que nos envías una imagen o documento. Para gestionarlo correctamente, por favor indícanos tu nombre completo:'
            );
            sesiones[chatId] = { paso: 'archivo_pedir_nombre' };
            return;
        }

        // Si ya hay nombre/DPI, guardar el archivo y notificar
        const filePath = path.join(ARCHIVOS_DIR, fileName);
        fs.writeFileSync(filePath, media.data, 'base64');
        // Guardar info de usuario asociada al archivo
        const infoPath = path.join(ARCHIVOS_DIR, fileName.replace('.','_info.'));
        fs.writeFileSync(infoPath, JSON.stringify({ nombre: datos.nombre, dpi: datos.dpi, chatId }, null, 2));
        await msg.reply('📎 Hemos recibido su documento o imagen correctamente. Un asesor lo revisará y se pondrá en contacto con usted.');
        await client.sendMessage(
            OWNER_NUMBER,
            `📎 El usuario *${datos.nombre}* (DPI: ${datos.dpi}, chat: ${chatId}) ha enviado un documento o imagen.\nArchivo: ${fileName}\nRevíselo en la carpeta "archivos" del bot para dar seguimiento.`
        );
        return;
    }

    // Si el usuario está en el flujo de subir archivo y falta nombre/DPI
    if (sesiones[chatId] && sesiones[chatId].paso === 'archivo_pedir_nombre') {
        if (texto.length < 3 || !/^[a-zA-ZáéíóúÁÉÍÓÚ\s]+$/.test(texto)) {
            await msg.reply('❗ *Nombre inválido.* Por favor, ingrese su nombre completo utilizando únicamente letras.');
            return;
        }
        sesiones[chatId].nombre = texto;
        await msg.reply(`¿Su nombre es "*${texto}*"? (sí/no)`);
        sesiones[chatId].paso = 'archivo_confirmar_nombre';
        return;
    }
    if (sesiones[chatId] && sesiones[chatId].paso === 'archivo_confirmar_nombre') {
        if (['sí', 'si'].includes(texto.toLowerCase())) {
            await msg.reply('🔢 *Por favor, ingrese su número de DPI:*');
            sesiones[chatId].paso = 'archivo_pedir_dpi';
        } else {
            await msg.reply('📝 *Por favor, ingrese nuevamente su nombre completo:*');
            sesiones[chatId].paso = 'archivo_pedir_nombre';
        }
        return;
    }
    if (sesiones[chatId] && sesiones[chatId].paso === 'archivo_pedir_dpi') {
        if (!/^\d{6,}$/.test(texto)) {
            await msg.reply('❗ *DPI inválido.* Por favor, ingrese únicamente números (mínimo 6 dígitos):');
            return;
        }
        sesiones[chatId].dpi = texto;
        await msg.reply(`¿Su DPI es "*${texto}*"? (sí/no)`);
        sesiones[chatId].paso = 'archivo_confirmar_dpi';
        return;
    }
    if (sesiones[chatId] && sesiones[chatId].paso === 'archivo_confirmar_dpi') {
        if (['sí', 'si'].includes(texto.toLowerCase())) {
            // Guardar el archivo ahora que tenemos los datos
            const datos = sesiones[chatId];
            const archivo = archivosPendientes[chatId];
            if (archivo) {
                const filePath = path.join(ARCHIVOS_DIR, archivo.fileName);
                fs.writeFileSync(filePath, archivo.media.data, 'base64');
                // Guardar info de usuario asociada al archivo
                const infoPath = path.join(ARCHIVOS_DIR, archivo.fileName.replace('.','_info.'));
                fs.writeFileSync(infoPath, JSON.stringify({ nombre: datos.nombre, dpi: datos.dpi, chatId }, null, 2));
                await msg.reply('📎 Hemos recibido su documento o imagen correctamente. Un asesor lo revisará y se pondrá en contacto con usted.');
                await client.sendMessage(
                    OWNER_NUMBER,
                    `📎 El usuario *${datos.nombre}* (DPI: ${datos.dpi}, chat: ${chatId}) ha enviado un documento o imagen.\nArchivo: ${archivo.fileName}\nRevíselo en la carpeta "archivos" del bot para dar seguimiento.`
                );
                delete archivosPendientes[chatId];
            }
            // El usuario puede seguir con el flujo normal
            sesiones[chatId].paso = 'menu';
            await msg.reply(menuPrincipal());
        } else {
            await msg.reply('🔢 *Por favor, ingrese nuevamente su número de DPI:*');
            sesiones[chatId].paso = 'archivo_pedir_dpi';
        }
        return;
    }

    // Menú exclusivo para el owner
    if (chatId === OWNER_NUMBER) {
        if (!sesiones[chatId]) sesiones[chatId] = { paso: 'owner_menu' };
        let sesion = sesiones[chatId];

        if (!['owner_esperando_opcion', 'owner_gestionar_pendiente', 'owner_confirmar_cancelar', 'owner_buscar_historial', 'owner_gestionar_documentos', 'owner_documento_accion'].includes(sesion.paso)) {
            sesion.paso = 'owner_menu';
        }
        if (['menu', 'menú'].includes(texto.toLowerCase())) {
            sesion.paso = 'owner_menu';
        }

        switch (sesion.paso) {
            case 'owner_menu':
                await msg.reply(menuOwner());
                sesion.paso = 'owner_esperando_opcion';
                break;

            case 'owner_esperando_opcion':
                if (texto === '1') {
                    const pendientes = citasPendientes();
                    if (pendientes.length === 0) {
                        await msg.reply('✅ No tienes citas por confirmar en este momento. Te notificaremos las novedades.');
                        sesion.paso = 'owner_menu';
                    } else {
                        let lista = '📋 *Citas por confirmar:*\n';
                        pendientes.forEach((c, i) => {
                            lista += `${i+1}. ${c.nombre} (${c.dpi}) - ${c.area} - ${c.servicio} - ${c.fecha} ${c.hora}\n`;
                        });
                        lista += '\nSeleccione el número de la cita para gestionar o escriba "menu" para volver.';
                        sesion.pendientes = pendientes;
                        await msg.reply(lista);
                        sesion.paso = 'owner_gestionar_pendiente';
                    }
                } else if (texto === '2') {
                    const hoy = citasDeHoy();
                    if (hoy.length === 0) {
                        await msg.reply('📅 No hay citas programadas para hoy.');
                    } else {
                        let lista = '📅 *Citas de hoy:*\n';
                        hoy.forEach((c, i) => {
                            lista += `${i+1}. ${c.nombre} (${c.dpi}) - ${c.area} - ${c.servicio} - ${c.hora} [${c.estado}]\n`;
                        });
                        await msg.reply(lista);
                    }
                    sesion.paso = 'owner_menu';
                } else if (texto === '3') {
                    const historial = citasHistorial();
                    if (historial.length === 0) {
                        await msg.reply('📖 No hay historial de citas aún.');
                    } else {
                        let lista = '📖 *Historial de citas:*\n';
                        historial.forEach((c, i) => {
                            lista += `${i+1}. ${c.nombre} (${c.dpi}) - ${c.area} - ${c.servicio} - ${c.fecha} ${c.hora} [${c.estado}]\n`;
                        });
                        lista += '\n¿Desea buscar por DPI o nombre? Escriba el dato o "menu" para volver.';
                        sesion.historial = historial;
                        sesion.paso = 'owner_buscar_historial';
                        await msg.reply(lista);
                    }
                } else if (texto === '4') {
                    const docs = documentosRecibidos();
                    if (docs.length === 0) {
                        await msg.reply('📎 No hay documentos recibidos aún.');
                        sesion.paso = 'owner_menu';
                    } else {
                        let lista = '📎 *Documentos recibidos:*\n';
                        docs.forEach((doc, i) => {
                            let info = doc.info ? ` | ${doc.info.nombre} (${doc.info.dpi})` : '';
                            lista += `${i+1}. ${doc.file}${info}\n`;
                        });
                        lista += '\nSeleccione el número del documento para gestionar o escriba "menu" para volver.';
                        sesion.docs = docs;
                        sesion.paso = 'owner_gestionar_documentos';
                        await msg.reply(lista);
                    }
                } else if (texto === '5') {
                    await msg.reply('🚪 Has salido del menú de administración. Escribe "menu" para volver.');
                    sesion.paso = 'owner_menu';
                } else {
                    await msg.reply('Opción inválida. Escribe "menu" para ver las opciones.');
                }
                break;

            case 'owner_gestionar_pendiente':
                if (texto.toLowerCase() === 'menu') {
                    sesion.paso = 'owner_menu';
                    await msg.reply(menuOwner());
                    return;
                }
                const idx = parseInt(texto)-1;
                if (!sesion.pendientes || !sesion.pendientes[idx]) {
                    await msg.reply('Opción inválida. Selecciona el número de la cita o escribe "menu" para volver.');
                    return;
                }
                sesion.citaSeleccionada = sesion.pendientes[idx];
                await msg.reply(
                    `¿Deseas *confirmar* (1️⃣) o *cancelar* (2️⃣) esta cita?\n\n${sesion.citaSeleccionada.nombre} (${sesion.citaSeleccionada.dpi})\n${sesion.citaSeleccionada.area} - ${sesion.citaSeleccionada.servicio}\n${sesion.citaSeleccionada.fecha} ${sesion.citaSeleccionada.hora}`
                );
                sesion.paso = 'owner_confirmar_cancelar';
                break;

            case 'owner_confirmar_cancelar':
                if (texto === '1') {
                    let citas = JSON.parse(fs.readFileSync(CITAS_FILE));
                    citas = citas.map(c =>
                        c === sesion.citaSeleccionada ? { ...c, estado: 'confirmada' } : c
                    );
                    fs.writeFileSync(CITAS_FILE, JSON.stringify(citas, null, 2));
                    await msg.reply('✅ Cita confirmada. El cliente será notificado.');
                    await client.sendMessage(
                        sesion.citaSeleccionada.chatId || sesion.citaSeleccionada.clienteChatId || OWNER_NUMBER,
                        `Su cita ha sido confirmada para el ${sesion.citaSeleccionada.fecha} a las ${sesion.citaSeleccionada.hora}.`
                    );
                    sesion.paso = 'owner_menu';
                } else if (texto === '2') {
                    let citas = JSON.parse(fs.readFileSync(CITAS_FILE));
                    citas = citas.map(c =>
                        c === sesion.citaSeleccionada ? { ...c, estado: 'cancelada' } : c
                    );
                    fs.writeFileSync(CITAS_FILE, JSON.stringify(citas, null, 2));
                    await msg.reply('❌ Cita cancelada. El cliente será notificado.');
                    await client.sendMessage(
                        sesion.citaSeleccionada.chatId || sesion.citaSeleccionada.clienteChatId || OWNER_NUMBER,
                        `Su cita ha sido cancelada. Si desea reprogramar, comuníquese con nosotros.`
                    );
                    sesion.paso = 'owner_menu';
                } else {
                    await msg.reply('Opción inválida. Escribe 1 para confirmar o 2 para cancelar.');
                }
                break;

            case 'owner_buscar_historial':
                if (texto.toLowerCase() === 'menu') {
                    sesion.paso = 'owner_menu';
                    await msg.reply(menuOwner());
                    return;
                }
                const filtro = texto.toLowerCase();
                const resultados = sesion.historial.filter(c =>
                    c.dpi.toLowerCase().includes(filtro) ||
                    c.nombre.toLowerCase().includes(filtro)
                );
                if (resultados.length === 0) {
                    await msg.reply('No se encontraron resultados. Escriba "menu" para volver.');
                } else {
                    let lista = '📖 *Resultados de búsqueda:*\n';
                    resultados.forEach((c, i) => {
                        lista += `${i+1}. ${c.nombre} (${c.dpi}) - ${c.area} - ${c.servicio} - ${c.fecha} ${c.hora} [${c.estado}]\n`;
                    });
                    await msg.reply(lista + '\nEscriba "menu" para volver.');
                }
                break;

            case 'owner_gestionar_documentos':
                if (texto.toLowerCase() === 'menu') {
                    sesion.paso = 'owner_menu';
                    await msg.reply(menuOwner());
                    return;
                }
                const docIdx = parseInt(texto)-1;
                if (!sesion.docs || !sesion.docs[docIdx]) {
                    await msg.reply('Opción inválida. Selecciona el número del documento o escribe "menu" para volver.');
                    return;
                }
                sesion.docSeleccionado = sesion.docs[docIdx];
                let info = sesion.docSeleccionado.info;
                let infoMsg = info ? `\nUsuario: ${info.nombre}\nDPI: ${info.dpi}\nChat: ${info.chatId}` : '';
                await msg.reply(
                    `¿Deseas *marcar como gestionado* (1️⃣) o *eliminar* (2️⃣) este documento?\n\nArchivo: ${sesion.docSeleccionado.file}${infoMsg}`
                );
                sesion.paso = 'owner_documento_accion';
                break;

            case 'owner_documento_accion':
                if (texto === '1') {
                    // Marcar como gestionado (renombrar archivo)
                    const oldPath = path.join(ARCHIVOS_DIR, sesion.docSeleccionado.file);
                    const newPath = path.join(ARCHIVOS_DIR, 'gestionado_' + sesion.docSeleccionado.file);
                    fs.renameSync(oldPath, newPath);
                    // Renombrar info también si existe
                    const infoOld = path.join(ARCHIVOS_DIR, sesion.docSeleccionado.file.replace('.','_info.'));
                    const infoNew = path.join(ARCHIVOS_DIR, ('gestionado_' + sesion.docSeleccionado.file).replace('.','_info.'));
                    if (fs.existsSync(infoOld)) fs.renameSync(infoOld, infoNew);
                    await msg.reply('✅ Documento marcado como gestionado.');
                    sesion.paso = 'owner_menu';
                } else if (texto === '2') {
                    // Eliminar archivo y su info
                    const filePath = path.join(ARCHIVOS_DIR, sesion.docSeleccionado.file);
                    if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
                    const infoPath = path.join(ARCHIVOS_DIR, sesion.docSeleccionado.file.replace('.','_info.'));
                    if (fs.existsSync(infoPath)) fs.unlinkSync(infoPath);
                    await msg.reply('🗑️ Documento eliminado.');
                    sesion.paso = 'owner_menu';
                } else {
                    await msg.reply('Opción inválida. Escribe 1 para marcar como gestionado o 2 para eliminar.');
                }
                break;

            default:
                await msg.reply(menuOwner());
                sesion.paso = 'owner_esperando_opcion';
                break;
        }
        return;
    }

    // Flujo normal para usuarios
    if (!sesiones[chatId]) sesiones[chatId] = { paso: 'menu' };
    let sesion = sesiones[chatId];

    // Si está esperando confirmación de cita y escribe cualquier cosa
    if (sesion.paso === 'esperando_confirmacion') {
        await msg.reply('😊 Es un placer atenderte. Estamos confirmando tu solicitud, por favor espera la respuesta de nuestro equipo. Si tienes dudas, puedes escribir "menu" para ver las opciones.');
        return;
    }

    // Siempre inicia mostrando el menú principal si no está en un submenú
    if (!['esperando_opcion', 'pedir_nombre', 'confirmar_nombre', 'pedir_dpi', 'confirmar_dpi', 'seleccionar_area', 'tipo_servicio', 'pedir_fecha', 'pedir_hora', 'ver_citas', 'gestionar_cita', 'accion_cita', 'reprogramar_fecha', 'reprogramar_hora', 'ofertas'].includes(sesion.paso)) {
        sesion.paso = 'menu';
    }
    if (['menu', 'menú'].includes(texto.toLowerCase())) {
        sesion.paso = 'menu';
    }
    if (texto.toLowerCase() === 'ayuda') {
        await msg.reply('ℹ️ Puede escribir "menu" para ver las opciones disponibles o "menu" para volver al inicio.');
        return;
    }

    switch (sesion.paso) {
        case 'menu':
            await msg.reply(menuPrincipal());
            sesion.paso = 'esperando_opcion';
            break;

        case 'esperando_opcion':
            if (texto === '1') {
                await msg.reply('📝 *Por favor, ingrese su nombre completo:*');
                sesion.paso = 'pedir_nombre';
            } else if (texto === '2') {
                await msg.reply('🔎 *Por favor, ingrese su número de DPI para consultar sus citas:*');
                sesion.paso = 'ver_citas';
            } else if (texto === '3') {
                const promoPath = path.join(__dirname, 'bot', 'promo.png');
                if (fs.existsSync(promoPath)) {
                    const promoMedia = MessageMedia.fromFilePath(promoPath);
                    await client.sendMessage(chatId, promoMedia);
                }
                await msg.reply(
                    `🎁 *Ofertas y promociones:*\n────────────────────────────\n✨ Primera consulta gratis ✨\n────────────────────────────\n¿Desea agendar su primera consulta gratuita? (sí/no)`
                );
                sesion.paso = 'ofertas';
            } else if (texto === '4') {
                await msg.reply(
                    `ℹ️ *Información general:*\n────────────────────────────\n🕒 *Horarios de atención:*\nLunes a viernes: 8:30 - 13:30 y 14:30 - 17:30\nSábados: 8:30 - 13:00\n(No domingos ni festivos)\n\n📍 *Ubicación:*\nCra 10 # 20-30, Centro\n\n🩺 *Servicios disponibles:*\n- Odontología: Consulta, Limpieza, Ortodoncia\n- Óptica: Examen de la vista, Venta de lentes, Reparación de monturas\n────────────────────────────`
                );
                sesion.paso = 'menu';
            } else if (texto === '5') {
                await msg.reply('🤝 *Un asesor se comunicará con usted en breve.*');
                sesion.paso = 'menu';
            } else {
                await msg.reply(menuPrincipal());
                sesion.paso = 'esperando_opcion';
            }
            break;

        case 'pedir_nombre':
            if (texto.length < 3 || !/^[a-zA-ZáéíóúÁÉÍÓÚ\s]+$/.test(texto)) {
                await msg.reply('❗ *Nombre inválido.* Por favor, ingrese su nombre completo utilizando únicamente letras.');
                return;
            }
            sesion.nombre = texto;
            await msg.reply(`¿Su nombre es "*${sesion.nombre}*"? (sí/no)`);
            sesion.paso = 'confirmar_nombre';
            break;

        case 'confirmar_nombre':
            if (['sí', 'si'].includes(texto.toLowerCase())) {
                await msg.reply('🔢 *Por favor, ingrese su número de DPI:*');
                sesion.paso = 'pedir_dpi';
            } else {
                await msg.reply('📝 *Por favor, ingrese nuevamente su nombre completo:*');
                sesion.paso = 'pedir_nombre';
            }
            break;

        case 'pedir_dpi':
            if (!/^\d{6,}$/.test(texto)) {
                await msg.reply('❗ *DPI inválido.* Por favor, ingrese únicamente números (mínimo 6 dígitos):');
                return;
            }
            sesion.dpi = texto;
            await msg.reply(`¿Su DPI es "*${sesion.dpi}*"? (sí/no)`);
            sesion.paso = 'confirmar_dpi';
            break;

        case 'confirmar_dpi':
            if (['sí', 'si'].includes(texto.toLowerCase())) {
                await msg.reply(menuServicios());
                sesion.paso = 'seleccionar_area';
            } else {
                await msg.reply('🔢 *Por favor, ingrese nuevamente su número de DPI:*');
                sesion.paso = 'pedir_dpi';
            }
            break;

        case 'seleccionar_area':
            if (texto === '1') {
                sesion.area = 'Odontología';
                await msg.reply(menuOdontologia());
                sesion.paso = 'tipo_servicio';
            } else if (texto === '2') {
                sesion.area = 'Óptica';
                await msg.reply(menuOptica());
                sesion.paso = 'tipo_servicio';
            } else {
                await msg.reply(menuServicios());
            }
            break;

        case 'tipo_servicio':
            if (sesion.area === 'Odontología') {
                if (texto === '1') sesion.servicio = 'Consulta primera vez';
                else if (texto === '2') sesion.servicio = 'Limpieza oral';
                else if (texto === '3') sesion.servicio = 'Ortodoncia';
                else { await msg.reply(menuOdontologia()); return; }
            } else {
                if (texto === '1') sesion.servicio = 'Examen de la vista';
                else if (texto === '2') sesion.servicio = 'Venta de lentes con fórmula';
                else if (texto === '3') sesion.servicio = 'Reparación de monturas';
                else { await msg.reply(menuOptica()); return; }
            }
            await msg.reply('📅 *Por favor, ingrese la fecha para la cita (AAAA-MM-DD):*');
            sesion.paso = 'pedir_fecha';
            break;

        case 'pedir_fecha':
            if (!/^\d{4}-\d{2}-\d{2}$/.test(texto)) {
                await msg.reply('❗ *Formato de fecha inválido.* Por favor, utilice el formato AAAA-MM-DD:');
                return;
            }
            if (!fechaValida(texto)) {
                const date = new Date(`${texto}T00:00:00`);
                const day = date.getDay();
                if (FESTIVOS.includes(texto)) {
                    await msg.reply('⛔ *Lo sentimos, la fecha seleccionada corresponde a un día festivo.* Por favor, seleccione otra fecha.');
                } else if (day === 0) {
                    await msg.reply('⛔ *Lo sentimos, no atendemos los días domingo.* Por favor, seleccione otra fecha.');
                } else {
                    await msg.reply('⛔ *Fecha fuera de horario de atención.* Por favor, seleccione otra fecha.');
                }
                return;
            }
            sesion.fecha = texto;
            await msg.reply(mensajePedirHora());
            sesion.paso = 'pedir_hora';
            break;

        case 'pedir_hora':
            let horaNormalizada = normalizarHora(texto);
            if (!horaNormalizada) {
                await msg.reply(mensajePedirHora());
                return;
            }
            if (!horarioValido(sesion.fecha, horaNormalizada)) {
                await msg.reply('⛔ *Horario no disponible.* Por favor, revise el horario de atención y seleccione otra hora.');
                return;
            }
            sesion.hora = horaNormalizada;

            const citaSolicitada = {
                nombre: sesion.nombre,
                dpi: sesion.dpi,
                area: sesion.area,
                servicio: sesion.servicio,
                fecha: sesion.fecha,
                hora: sesion.hora,
                estado: 'pendiente'
            };
            solicitudesPendientes[OWNER_NUMBER] = { clienteChatId: chatId, cita: citaSolicitada };

            await msg.reply('🕓 *Su solicitud de cita está siendo procesada.* Un asesor revisará la información y le confirmará en breve.');
            await client.sendMessage(OWNER_NUMBER,
                `Nueva solicitud de cita:\n\nNombre: ${citaSolicitada.nombre}\nDPI: ${citaSolicitada.dpi}\nServicio: ${citaSolicitada.area} - ${citaSolicitada.servicio}\nFecha: ${citaSolicitada.fecha}\nHora: ${citaSolicitada.hora}\n\n¿Agendar esta cita? (Responda "sí" o "no")`
            );
            sesion.paso = 'menu';
            break;

        case 'ver_citas':
            const citas = JSON.parse(fs.readFileSync(CITAS_FILE));
            const misCitas = citas.filter(c => c.dpi === texto);
            if (!misCitas.length) {
                await msg.reply('🔎 *No se encontraron citas registradas con ese número de DPI.*');
                sesion.paso = 'menu';
            } else {
                let lista = '*Sus citas registradas:*\n';
                misCitas.forEach((c, i) => lista += `${i+1}. ${c.area} - ${c.servicio} - ${c.fecha} ${c.hora} (${c.estado})\n`);
                lista += '\n¿Desea cancelar o reprogramar alguna? Indique el número de la cita o escriba "no".';
                await msg.reply(lista);
                sesion.misCitas = misCitas;
                sesion.paso = 'gestionar_cita';
            }
            break;

        case 'gestionar_cita':
            if (texto.toLowerCase() === 'no') {
                await msg.reply(menuPrincipal());
                sesion.paso = 'esperando_opcion';
                return;
            }
            const idx = parseInt(texto)-1;
            if (!sesion.misCitas || !sesion.misCitas[idx]) {
                await msg.reply('❗ *Opción inválida.* Indique el número de la cita que desea gestionar o escriba "no" para cancelar.');
                return;
            }
            sesion.citaSeleccionada = sesion.misCitas[idx];
            await msg.reply('¿Desea cancelar (1️⃣) o reprogramar (2️⃣) la cita?');
            sesion.paso = 'accion_cita';
            break;

        case 'accion_cita':
            if (texto === '1') {
                let citasActualizadas = JSON.parse(fs.readFileSync(CITAS_FILE));
                citasActualizadas = citasActualizadas.map(c => c === sesion.citaSeleccionada ? { ...c, estado: 'cancelada' } : c);
                fs.writeFileSync(CITAS_FILE, JSON.stringify(citasActualizadas, null, 2));
                await msg.reply('❌ *Su cita ha sido cancelada exitosamente.*');
                await msg.reply(menuPrincipal());
                sesion.paso = 'esperando_opcion';
            } else if (texto === '2') {
                await msg.reply('📅 *Por favor, ingrese la nueva fecha para la cita (AAAA-MM-DD):*');
                sesion.paso = 'reprogramar_fecha';
            } else {
                await msg.reply('❗ *Opción inválida.* Indique 1 para cancelar o 2 para reprogramar.');
            }
            break;

        case 'reprogramar_fecha':
            if (!/^\d{4}-\d{2}-\d{2}$/.test(texto)) {
                await msg.reply('❗ *Formato de fecha inválido.* Por favor, utilice el formato AAAA-MM-DD:');
                return;
            }
            if (!fechaValida(texto)) {
                const date = new Date(`${texto}T00:00:00`);
                const day = date.getDay();
                if (FESTIVOS.includes(texto)) {
                    await msg.reply('⛔ *Lo sentimos, la fecha seleccionada corresponde a un día festivo.* Por favor, seleccione otra fecha.');
                } else if (day === 0) {
                    await msg.reply('⛔ *Lo sentimos, no atendemos los días domingo.* Por favor, seleccione otra fecha.');
                } else {
                    await msg.reply('⛔ *Fecha fuera de horario de atención.* Por favor, seleccione otra fecha.');
                }
                return;
            }
            sesion.citaSeleccionada.fecha = texto;
            await msg.reply(mensajePedirHora());
            sesion.paso = 'reprogramar_hora';
            break;

        case 'reprogramar_hora':
            let horaReprogramada = normalizarHora(texto);
            if (!horaReprogramada) {
                await msg.reply(mensajePedirHora());
                return;
            }
            if (!horarioValido(sesion.citaSeleccionada.fecha, horaReprogramada)) {
                await msg.reply('⛔ *Horario no disponible.* Por favor, revise el horario de atención y seleccione otra hora.');
                return;
            }
            sesion.citaSeleccionada.hora = horaReprogramada;
            sesion.citaSeleccionada.estado = 'reprogramada';
            let citasActualizadas = JSON.parse(fs.readFileSync(CITAS_FILE));
            citasActualizadas = citasActualizadas.map(c => c === sesion.citaSeleccionada ? sesion.citaSeleccionada : c);
            fs.writeFileSync(CITAS_FILE, JSON.stringify(citasActualizadas, null, 2));
            await msg.reply('🔄 *Su cita ha sido reprogramada exitosamente.*');
            await msg.reply(menuPrincipal());
            sesion.paso = 'esperando_opcion';
            break;

        case 'ofertas':
            if (['sí', 'si'].includes(texto.toLowerCase())) {
                await msg.reply('Perfecto, procederemos a agendar su primera consulta gratuita. Por favor, ingrese su nombre completo:');
                sesion.paso = 'pedir_nombre';
            } else {
                await msg.reply('¡Gracias por consultar nuestras promociones! Si desea realizar otra gestión, aquí está el menú principal:');
                await msg.reply(menuPrincipal());
                sesion.paso = 'esperando_opcion';
            }
            break;

        default:
            await msg.reply(menuPrincipal());
            sesion.paso = 'esperando_opcion';
            break;
    }
});

client.initialize();