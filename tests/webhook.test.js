import test from 'node:test'
import assert from 'node:assert/strict'
import { createHmac } from 'node:crypto'
import { crearAplicacion } from '../index.js'
import { leerConfiguracion } from '../config/entorno.js'
import WhatsAppService from '../services/WhatsAppService.js'
import { obtenerDestinatarioAutorizado } from '../helpers/destinatarios.js'

const configuracion = {
    modo: 'mock',
    tokenVerificacion: 'local-verify',
    secretoAplicacion: 'local-secret',
    destinatarios: [],
}
const registrador = { info() {}, error() {} }
function crearEvento(id = 'wamid.test') {
    return {
        object: 'whatsapp_business_account',
        entry: [
            {
                changes: [
                    {
                        field: 'messages',
                        value: {
                            metadata: { phone_number_id: '12345' },
                            messages: [
                                {
                                    id,
                                    from: '5215555555555',
                                    type: 'text',
                                    text: { body: 'Hola' },
                                    timestamp: String(Math.floor(Date.now() / 1000)),
                                },
                            ],
                        },
                    },
                ],
            },
        ],
    }
}
async function iniciarServidorPrueba(contexto, opciones = {}, configuracionPrueba = configuracion) {
    const servidor = crearAplicacion(configuracionPrueba, { registrador, ...opciones }).listen(
        0,
        '127.0.0.1',
    )
    await new Promise((resolver) => servidor.once('listening', resolver))
    contexto.after(() => new Promise((resolver) => servidor.close(resolver)))
    const url = `http://127.0.0.1:${servidor.address().port}`
    return {
        url,
        enviarEvento(evento, firma) {
            const cuerpo = typeof evento === 'string' ? evento : JSON.stringify(evento)
            return fetch(`${url}/webhooks/whatsapp`, {
                method: 'POST',
                body: cuerpo,
                headers: {
                    'Content-Type': 'application/json',
                    'x-hub-signature-256':
                        firma ??
                        `sha256=${createHmac('sha256', configuracion.secretoAplicacion).update(cuerpo).digest('hex')}`,
                },
            })
        },
    }
}

test('health y verificación del webhook', async (contexto) => {
    const { url } = await iniciarServidorPrueba(contexto)
    assert.equal((await fetch(`${url}/health`)).status, 200)
    const rutaVerificacion = `${url}/webhooks/whatsapp?hub.mode=subscribe&hub.challenge=123&hub.verify_token=`
    assert.equal(await (await fetch(`${rutaVerificacion}local-verify`)).text(), '123')
    assert.equal((await fetch(`${rutaVerificacion}incorrecto`)).status, 403)
})

test('CORS permite el frontend configurado y solicitudes sin Origin', async (contexto) => {
    const { url } = await iniciarServidorPrueba(
        contexto,
        {},
        {
            ...configuracion,
            frontendUrl: 'http://localhost:5174',
        },
    )
    const navegador = await fetch(`${url}/health`, {
        headers: { Origin: 'http://localhost:5174' },
    })
    assert.equal(navegador.status, 200)
    assert.equal(navegador.headers.get('access-control-allow-origin'), 'http://localhost:5174')

    const sinOrigen = await fetch(`${url}/health`)
    assert.equal(sinOrigen.status, 200)
})

test('CORS rechaza otros origenes y atiende la comprobacion previa del navegador', async (contexto) => {
    const { url } = await iniciarServidorPrueba(contexto)
    const rechazado = await fetch(`${url}/health`, {
        headers: { Origin: 'https://otro-origen.example' },
    })
    assert.equal(rechazado.status, 403)
    assert.equal(rechazado.headers.get('access-control-allow-origin'), null)

    const opciones = await fetch(`${url}/health`, {
        method: 'OPTIONS',
        headers: {
            Origin: 'http://localhost:5173',
            'Access-Control-Request-Method': 'GET',
            'Access-Control-Request-Headers': 'Authorization',
        },
    })
    assert.equal(opciones.status, 200)
    assert.match(opciones.headers.get('access-control-allow-headers'), /Authorization/)
})

test('rechaza firma inválida y JSON inválido sin responder al candidato', async (contexto) => {
    let envios = 0
    const { enviarEvento } = await iniciarServidorPrueba(contexto, {
        cliente: {
            async enviarTexto() {
                envios++
            },
        },
    })
    assert.equal((await enviarEvento(crearEvento(), 'sha256=' + '0'.repeat(64))).status, 401)
    assert.equal((await enviarEvento('{')).status, 400)
    assert.equal((await enviarEvento('null')).status, 400)
    assert.equal(envios, 0)
})

test('responde una sola vez a entregas concurrentes o repetidas', async (contexto) => {
    const envios = []
    const { enviarEvento } = await iniciarServidorPrueba(contexto, {
        cliente: {
            async enviarTexto(...argumentos) {
                envios.push(argumentos)
                await new Promise((resolver) => setTimeout(resolver, 20))
            },
        },
    })
    const respuestas = await Promise.all([enviarEvento(crearEvento()), enviarEvento(crearEvento())])
    assert.ok(respuestas.every((respuesta) => respuesta.status === 200))
    assert.equal((await enviarEvento(crearEvento())).status, 200)
    assert.equal(envios.length, 1)
    assert.equal(envios[0][0], '5215555555555')
})

test('permite reintentar un envío fallido', async (contexto) => {
    let intentos = 0
    const { enviarEvento } = await iniciarServidorPrueba(contexto, {
        cliente: {
            async enviarTexto() {
                intentos++

                if (intentos === 1) {
                    throw new Error('fallo simulado')
                }
            },
        },
    })
    assert.equal((await enviarEvento(crearEvento())).status, 503)
    assert.equal((await enviarEvento(crearEvento())).status, 200)
    assert.equal((await enviarEvento(crearEvento())).status, 200)
    assert.equal(intentos, 2)
})

test('ignora estados de entrega, medios y mensajes antiguos', async (contexto) => {
    let envios = 0
    const { enviarEvento } = await iniciarServidorPrueba(contexto, {
        cliente: {
            async enviarTexto() {
                envios++
            },
        },
    })
    const evento = crearEvento()
    const datos = evento.entry[0].changes[0].value
    datos.messages[0].type = 'image'
    assert.equal((await enviarEvento(evento)).status, 200)
    datos.messages[0].type = 'text'
    datos.messages[0].timestamp = '1'
    assert.equal((await enviarEvento(evento)).status, 200)
    delete datos.messages
    datos.statuses = [{ status: 'delivered' }]
    assert.equal((await enviarEvento(evento)).status, 200)
    assert.equal(envios, 0)
})

test('live filtra el número empresarial y los destinatarios', async (contexto) => {
    let envios = 0
    const configuracionPrueba = {
        ...configuracion,
        modo: 'live',
        idNumeroTelefono: '12345',
        destinatarios: ['5215555555555'],
    }
    const { enviarEvento } = await iniciarServidorPrueba(
        contexto,
        {
            cliente: {
                async enviarTexto() {
                    envios++
                },
            },
        },
        configuracionPrueba,
    )
    const evento = crearEvento()
    evento.entry[0].changes[0].value.metadata.phone_number_id = '999'
    assert.equal((await enviarEvento(evento)).status, 200)
    evento.entry[0].changes[0].value.metadata.phone_number_id = '12345'
    evento.entry[0].changes[0].value.messages[0].from = '5215555555556'
    assert.equal((await enviarEvento(evento)).status, 200)
    assert.equal(envios, 0)
    assert.equal((await enviarEvento(crearEvento())).status, 200)
    assert.equal(envios, 1)
})

test('cliente mock no usa la red y live construye la petición correcta', async () => {
    const clienteSimulado = new WhatsAppService(configuracion, () => {
        throw new Error('No debe llamar a la red')
    })
    assert.deepEqual(await clienteSimulado.enviarTexto('5215555555555', 'Hola'), { simulado: true })
    const configuracionPrueba = {
        ...configuracion,
        modo: 'live',
        versionGraph: 'v99.0',
        idNumeroTelefono: '12345',
        tokenAcceso: 'test-token',
        destinatarios: ['5215555555555'],
    }
    let llamadas = 0
    const clienteReal = new WhatsAppService(configuracionPrueba, async (url, opciones) => {
        llamadas++
        assert.equal(url, 'https://graph.facebook.com/v99.0/12345/messages')
        assert.equal(opciones.headers.Authorization, 'Bearer test-token')
        assert.equal(JSON.parse(opciones.body).text.body, 'Hola')
        assert.equal(JSON.parse(opciones.body).to, '525555555555')
        return {
            ok: true,
            async json() {
                return { messages: [{ id: 'wamid.sent' }] }
            },
        }
    })
    assert.deepEqual(await clienteReal.enviarTexto('5215555555555', 'Hola'), { id: 'wamid.sent' })
    await assert.rejects(() => clienteReal.enviarTexto('5215555555556', 'Hola'))
    assert.equal(llamadas, 1)
    const clienteConFallo = new WhatsAppService(configuracionPrueba, async () => ({
        ok: false,
        status: 401,
        async json() {
            return { error: { code: 190, error_subcode: 463 } }
        },
    }))
    await assert.rejects(
        () => clienteConFallo.enviarTexto('5215555555555', 'Hola'),
        (error) => {
            assert.match(error.message, /HTTP 401/)
            assert.equal(error.estadoHttp, 401)
            assert.equal(error.codigoMeta, 190)
            assert.equal(error.subcodigoMeta, 463)
            return true
        },
    )
})

test('diagnostica filtros sin registrar telefonos ni contenido del mensaje', async (contexto) => {
    const registros = []
    const { enviarEvento } = await iniciarServidorPrueba(
        contexto,
        {
            registrador: {
                info(texto) {
                    registros.push(texto)
                },
                error(texto) {
                    registros.push(texto)
                },
            },
            cliente: {
                async enviarTexto() {
                    assert.fail('El remitente no autorizado no debe recibir respuesta')
                },
            },
        },
        {
            ...configuracion,
            modo: 'live',
            idNumeroTelefono: '12345',
            destinatarios: ['525555555556'],
        },
    )

    assert.equal((await enviarEvento(crearEvento())).status, 200)
    assert.ok(registros.some((texto) => texto.includes('remitente fuera de la lista de pruebas')))
    assert.ok(registros.every((texto) => !texto.includes('5215555555555')))
    assert.ok(registros.every((texto) => !texto.includes('Hola')))
})

test('reconoce variantes del mismo telefono mexicano sin autorizar otros numeros', () => {
    assert.equal(obtenerDestinatarioAutorizado('5215555555555', ['525555555555']), '525555555555')
    assert.equal(obtenerDestinatarioAutorizado('525555555555', ['5215555555555']), '525555555555')
    assert.equal(obtenerDestinatarioAutorizado('5215555555556', ['525555555555']), undefined)
    assert.equal(obtenerDestinatarioAutorizado('14155552671', ['14155552671']), '14155552671')
    assert.equal(obtenerDestinatarioAutorizado('14155552672', ['14155552671']), undefined)
})

test('responde al remitente 521 usando el destinatario 52 autorizado por Meta', async (contexto) => {
    const configuracionPrueba = {
        ...configuracion,
        modo: 'live',
        idNumeroTelefono: '12345',
        versionGraph: 'v99.0',
        tokenAcceso: 'token-de-prueba',
        destinatarios: ['525555555555'],
    }
    const envios = []
    const cliente = new WhatsAppService(configuracionPrueba, async (_url, opciones) => {
        envios.push(JSON.parse(opciones.body))
        return {
            ok: true,
            async json() {
                return { messages: [{ id: 'wamid.respuesta' }] }
            },
        }
    })
    const { enviarEvento } = await iniciarServidorPrueba(contexto, { cliente }, configuracionPrueba)

    assert.equal((await enviarEvento(crearEvento())).status, 200)
    assert.equal((await enviarEvento(crearEvento())).status, 200)
    assert.equal(envios.length, 1)
    assert.equal(envios[0].to, '525555555555')
})

test('configuración exige secretos y configuración completa para live', () => {
    assert.throws(() => leerConfiguracion({}), /WHATSAPP_VERIFY_TOKEN/)
    assert.throws(() => leerConfiguracion({ WHATSAPP_MODE: 'otro' }), /mock o live/)
    const entorno = { WHATSAPP_VERIFY_TOKEN: 'verify', META_APP_SECRET: 'secret' }
    assert.equal(leerConfiguracion(entorno).modo, 'mock')
    assert.throws(
        () => leerConfiguracion({ ...entorno, WHATSAPP_MODE: 'live' }),
        /WHATSAPP_ACCESS_TOKEN/,
    )
    assert.throws(() => leerConfiguracion({ ...entorno, PORT: 'abc' }), /PORT/)
    assert.throws(() => leerConfiguracion({ ...entorno, BD_MODO: 'otro' }), /BD_MODO/)
    assert.throws(() => leerConfiguracion({ ...entorno, BD_MODO: 'mysql' }), /BD_USUARIO/)
    assert.throws(
        () =>
            leerConfiguracion({
                ...entorno,
                BD_MODO: 'mysql',
                BD_USUARIO: 'pruebas',
                BD_NOMBRE: 'nombre;invalido',
            }),
        /BD_NOMBRE/,
    )
})

test('salud devuelve 503 si MySQL deja de responder y no expone el error interno', async (contexto) => {
    const { url } = await iniciarServidorPrueba(contexto, {
        comprobarBaseDatos: async () => {
            throw new Error('Detalle interno que no debe exponerse')
        },
    })
    const respuesta = await fetch(`${url}/health`)
    assert.equal(respuesta.status, 503)
    assert.deepEqual(await respuesta.json(), { status: 'error', persistencia: 'no_disponible' })
})
