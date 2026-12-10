import test from 'node:test'
import assert from 'node:assert/strict'
import ConversacionService from '../services/ConversacionService.js'

const registrador = { info() {} }
const entrada = {
    mensaje: {
        from: '5215555555555',
        id: 'wamid.entrada',
        text: { body: 'Me interesa la vacante' },
        timestamp: '1794000000',
    },
    idNumeroEmpresa: '12345',
    nombre: 'Persona de prueba',
    respuesta: 'Recibimos tu mensaje',
}

test('guarda antes de enviar y confirma la respuesta aceptada por Meta', async () => {
    const operaciones = []
    const servicio = new ConversacionService({
        registrador,
        historial: {
            async guardarEntrada(datos) {
                assert.equal(datos.telefono, '525555555555')
                assert.equal(datos.texto, entrada.mensaje.text.body)
                operaciones.push('guardar')
                return { idRespuesta: '2' }
            },
            async reservarRespuesta() {
                operaciones.push('reservar')
                return true
            },
            async confirmarEnvio(id, resultado) {
                assert.equal(id, '2')
                assert.equal(resultado.id, 'wamid.salida')
                operaciones.push('confirmar')
            },
        },
        cliente: {
            async enviarTexto() {
                operaciones.push('enviar')
                return { id: 'wamid.salida' }
            },
        },
    })

    await servicio.atenderMensaje(entrada)
    assert.deepEqual(operaciones, ['guardar', 'reservar', 'enviar', 'confirmar'])
})

test('si falla guardar la entrada no envia ninguna respuesta', async () => {
    let envios = 0
    const servicio = new ConversacionService({
        registrador,
        historial: {
            async guardarEntrada() {
                throw new Error('Base no disponible')
            },
        },
        cliente: {
            async enviarTexto() {
                envios++
            },
        },
    })

    await assert.rejects(() => servicio.atenderMensaje(entrada), /Base no disponible/)
    assert.equal(envios, 0)
})

test('no envia si la conversacion no tiene respuesta o si otro proceso la reservo', async () => {
    for (const idRespuesta of [null, '2']) {
        const servicio = new ConversacionService({
            registrador,
            historial: {
                async guardarEntrada() {
                    return { idRespuesta }
                },
                async reservarRespuesta() {
                    return false
                },
            },
            cliente: {
                async enviarTexto() {
                    assert.fail('No debe enviar')
                },
            },
        })

        await servicio.atenderMensaje(entrada)
    }
})

test('un fallo de confirmacion en MySQL despues del envio no marca la respuesta como reintentable', async () => {
    let fallosRegistrados = 0
    const servicio = new ConversacionService({
        registrador,
        historial: {
            async guardarEntrada() {
                return { idRespuesta: '2' }
            },
            async reservarRespuesta() {
                return true
            },
            async confirmarEnvio() {
                throw new Error('Fallo despues de enviar')
            },
            async registrarFallo() {
                fallosRegistrados++
            },
        },
        cliente: {
            async enviarTexto() {
                return { id: 'wamid.salida' }
            },
        },
    })

    await assert.rejects(() => servicio.atenderMensaje(entrada), /Fallo despues de enviar/)
    assert.equal(fallosRegistrados, 0)
})

test('registra el rechazo de Meta y propaga el error para permitir el reintento', async () => {
    const rechazo = Object.assign(new Error('Rechazado'), { estadoHttp: 400, codigoMeta: 131030 })
    let errorGuardado
    const servicio = new ConversacionService({
        registrador,
        historial: {
            async guardarEntrada() {
                return { idRespuesta: '2' }
            },
            async reservarRespuesta() {
                return true
            },
            async registrarFallo(_id, error) {
                errorGuardado = error
            },
        },
        cliente: {
            async enviarTexto() {
                throw rechazo
            },
        },
    })

    await assert.rejects(
        () => servicio.atenderMensaje(entrada),
        (error) => error === rechazo,
    )
    assert.equal(errorGuardado, rechazo)
})

test('traduce estados validos y descarta estados o fechas no admitidos', async () => {
    const guardados = []
    const servicio = new ConversacionService({
        registrador,
        cliente: {},
        historial: {
            async guardarEstado(datos) {
                guardados.push(datos)
            },
        },
    })

    await servicio.registrarEstado({
        idNumeroEmpresa: '12345',
        estado: { id: 'wamid.salida', status: 'read', timestamp: '1794000001' },
    })
    await servicio.registrarEstado({
        idNumeroEmpresa: '12345',
        estado: { id: 'wamid.salida', status: 'inventado', timestamp: '1794000001' },
    })
    await servicio.registrarEstado({
        idNumeroEmpresa: '12345',
        estado: { id: 'wamid.salida', status: 'read', timestamp: 'no-es-fecha' },
    })
    assert.equal(guardados.length, 1)
    assert.equal(guardados[0].estado, 'leido')
})
