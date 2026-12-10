export function leerConfiguracion(entorno = process.env) {
    const modo = entorno.WHATSAPP_MODE || 'mock'
    const modoBaseDatos = entorno.BD_MODO || 'memoria'

    if (!['memoria', 'mysql'].includes(modoBaseDatos)) {
        throw new Error('BD_MODO debe ser memoria o mysql')
    }

    if (!['mock', 'live'].includes(modo)) {
        throw new Error('WHATSAPP_MODE debe ser mock o live')
    }

    const variablesObligatorias = ['WHATSAPP_VERIFY_TOKEN', 'META_APP_SECRET']

    if (modo === 'live') {
        variablesObligatorias.push(
            'WHATSAPP_ACCESS_TOKEN',
            'WHATSAPP_PHONE_NUMBER_ID',
            'WHATSAPP_GRAPH_VERSION',
            'WHATSAPP_TEST_RECIPIENTS',
        )
    }

    for (const clave of variablesObligatorias) {
        if (!entorno[clave]?.trim()) {
            throw new Error(`Falta configurar ${clave} en backend/.env`)
        }
    }

    const puertoBaseDatos = Number(entorno.DB_PORT || entorno.BD_PUERTO || 3306)
    const nombreBaseDatos = entorno.BD_NOMBRE || 'whatsapp_empresa'

    if (modoBaseDatos === 'mysql') {
        if (!(entorno.BD_USER || entorno.BD_USUARIO)?.trim()) {
            throw new Error('Falta configurar BD_USER (o BD_USUARIO) en backend/.env')
        }

        if (!Number.isInteger(puertoBaseDatos) || puertoBaseDatos < 1 || puertoBaseDatos > 65535) {
            throw new Error('DB_PORT (o BD_PUERTO) invalido')
        }

        if (!/^[a-zA-Z][a-zA-Z0-9_]{0,63}$/.test(nombreBaseDatos)) {
            throw new Error('BD_NOMBRE debe contener solo letras, numeros y guion bajo')
        }
    }

    const puerto = Number(entorno.PORT || 3000)

    if (!Number.isInteger(puerto) || puerto < 1 || puerto > 65535) {
        throw new Error('PORT inválido')
    }

    const destinatarios = (entorno.WHATSAPP_TEST_RECIPIENTS || '')
        .split(',')
        .map((valor) => valor.trim())
        .filter(Boolean)

    if (
        modo === 'live' &&
        (!/^v\d+\.\d+$/.test(entorno.WHATSAPP_GRAPH_VERSION) ||
            !/^\d+$/.test(entorno.WHATSAPP_PHONE_NUMBER_ID) ||
            !destinatarios.length ||
            destinatarios.some((valor) => !/^\d{7,15}$/.test(valor)))
    ) {
        throw new Error('Revisar versión Graph, identificador del número y destinatarios de prueba')
    }

    return {
        modo,
        puerto,
        frontendUrl: entorno.FRONTEND_URL || 'http://localhost:5173',
        avisoPrivacidadUrl: entorno.AVISO_PRIVACIDAD_URL || '',
        tokenVerificacion: entorno.WHATSAPP_VERIFY_TOKEN,
        secretoAplicacion: entorno.META_APP_SECRET,
        tokenAcceso: entorno.WHATSAPP_ACCESS_TOKEN,
        idNumeroTelefono: entorno.WHATSAPP_PHONE_NUMBER_ID,
        versionGraph: entorno.WHATSAPP_GRAPH_VERSION,
        destinatarios,
        baseDatos: {
            modo: modoBaseDatos,
            host: entorno.BD_HOST || '127.0.0.1',
            puerto: puertoBaseDatos,
            usuario: entorno.BD_USER || entorno.BD_USUARIO,
            contrasena: entorno.BD_PASS ?? entorno.BD_CONTRASENA ?? '',
            nombre: nombreBaseDatos,
        },
    }
}
