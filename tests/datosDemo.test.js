import test from 'node:test'
import assert from 'node:assert/strict'
import { validarEntornoDemo, NOMBRES_CANDIDATOS } from '../helpers/datosDemo.js'
import WhatsAppService from '../services/WhatsAppService.js'

test('los 200 candidatos tienen nombres distintos y conservan los primeros 40', () => {
    assert.equal(NOMBRES_CANDIDATOS.length, 200)
    assert.equal(new Set(NOMBRES_CANDIDATOS).size, 200)
    assert.equal(NOMBRES_CANDIDATOS[0], 'María Fernanda García')
    assert.equal(NOMBRES_CANDIDATOS[39], 'Enrique Ponce')
    assert.ok(NOMBRES_CANDIDATOS.every((nombre) => !nombre.includes('Demo') && !/\d/.test(nombre)))
})

test('la carga demo exige MySQL local, desarrollo y numero empresarial configurado', () => {
    const configuracion = {
        baseDatos: { host: 'localhost', modo: 'mysql' },
        idNumeroTelefono: '12345',
    }
    assert.doesNotThrow(() => validarEntornoDemo(configuracion, 'development'))
    assert.throws(() => validarEntornoDemo(configuracion, 'production'))
    assert.throws(() =>
        validarEntornoDemo(
            { ...configuracion, baseDatos: { host: 'remoto.example.test', modo: 'mysql' } },
            'development',
        ),
    )
    assert.throws(() =>
        validarEntornoDemo({ ...configuracion, idNumeroTelefono: '' }, 'development'),
    )
})

test('responder a un contacto demo en modo live no hace solicitudes a Meta', async () => {
    let peticiones = 0
    const cliente = new WhatsAppService({ modo: 'live', destinatarios: [] }, async () => {
        peticiones++
        throw new Error('No debe contactar la red')
    })
    assert.deepEqual(await cliente.enviarTexto('DEMO-000001', 'Respuesta de prueba'), {
        simulado: true,
    })
    assert.equal(peticiones, 0)
    await assert.rejects(() => cliente.enviarTexto('525555555599', 'No autorizado'))
    assert.equal(peticiones, 0)
})
