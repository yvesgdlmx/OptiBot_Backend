import test from 'node:test'
import assert from 'node:assert/strict'
import {
    crearFlujoInicial,
    validarEstructuraFlujo,
    revisarConexionesFlujo,
    compilarFlujo,
    quitarNodosRetirados,
} from '../helpers/configuracionFlujo.js'
import { NODOS_MAESTRO } from '../config/flujoMaestro.js'
import ReclutamientoService from '../services/ReclutamientoService.js'

test('editor conserva los 28 pasos utiles y los mensajes del bloque aprobado', () => {
    const configuracion = crearFlujoInicial()
    assert.equal(configuracion.nodos.length, 28)
    assert.ok(configuracion.nodos.every((nodo) => !['P03', 'L03'].includes(nodo.codigo)))
    assert.equal(configuracion.nodos.filter((nodo) => nodo.estado === 'pendiente').length, 6)
    assert.deepEqual(validarEstructuraFlujo(configuracion), [])
    assert.deepEqual(revisarConexionesFlujo(configuracion).errores, [])
    const compilado = new ReclutamientoService({
        ...compilarFlujo(configuracion),
        cargarConfiguracion: false,
    })
    const original = new ReclutamientoService({ cargarConfiguracion: false })
    const vacantes = configuracion.areas.map((area) => ({ clave: area.clave, activa: true }))
    for (const codigo of Object.keys(NODOS_MAESTRO)) {
        assert.equal(
            compilado.presentar(codigo, vacantes, new Date()),
            original.presentar(codigo, vacantes, new Date()),
            codigo,
        )
    }
})

test('validacion rechaza entradas malformadas y tramites activados sin lanzar excepciones', () => {
    for (const mutar of [
        (flujo) => {
            flujo.nodos.push(null)
        },
        (flujo) => {
            flujo.nodos[0].opciones.push(null)
        },
        (flujo) => {
            flujo.areas[0] = null
        },
        (flujo) => {
            flujo.turnos = []
        },
        (flujo) => {
            flujo.nodos[0].texto = 12
        },
        (flujo) => {
            flujo.nodos.find((nodo) => nodo.codigo === 'I01').estado = 'activo'
        },
        (flujo) => {
            flujo.nodos.find((nodo) => nodo.codigo === 'M00').texto = ''
        },
        (flujo) => {
            flujo.turnos.P01.vigenteDesde = '2026-01-01'
        },
    ]) {
        const flujo = crearFlujoInicial()
        mutar(flujo)
        assert.ok(validarEstructuraFlujo(flujo).length > 0)
    }
})

test('grafo detecta destinos borrados y ciclos de redireccion', () => {
    const flujo = crearFlujoInicial()
    flujo.nodos.find((nodo) => nodo.codigo === 'M00').opciones[0].destino = 'X99'
    assert.match(revisarConexionesFlujo(flujo).errores.join(' '), /X99/)
    flujo.nodos.push({ ...flujo.nodos[0], codigo: 'X01', estado: 'retirado', redireccion: 'X02' })
    flujo.nodos.push({ ...flujo.nodos[0], codigo: 'X02', estado: 'retirado', redireccion: 'X01' })
    assert.match(revisarConexionesFlujo(flujo).errores.join(' '), /ciclo/)
})

test('retirados desaparecen de borradores anteriores sin perder conexiones ni compatibilidad', () => {
    const anterior = crearFlujoInicial()
    anterior.nodos.push({
        ...anterior.nodos[0],
        codigo: 'P03',
        estado: 'retirado',
        redireccion: 'P00',
    })
    anterior.nodos.push({
        ...anterior.nodos[0],
        codigo: 'L03',
        estado: 'retirado',
        redireccion: 'L00',
    })
    anterior.nodos[0].opciones[0].destino = 'P03'
    const limpio = quitarNodosRetirados(anterior)
    assert.equal(limpio.nodos.length, 28)
    assert.equal(limpio.nodos[0].opciones[0].destino, 'P00')
    assert.equal(anterior.nodos.length, 30)
    assert.equal(compilarFlujo(limpio).redirecciones.P03, 'P00')
    assert.equal(compilarFlujo(limpio).redirecciones.L03, 'L00')
})

test('publicacion se consulta en cada mensaje y un borrador no modifica el motor', async () => {
    const flujo = crearFlujoInicial()
    const sesion = {
        paso: 'M00',
        datos: {},
        async update(cambios) {
            Object.assign(this, cambios)
        },
    }
    let publicado = null
    const modelos = {
        ConfiguracionFlujo: {
            async findByPk() {
                return { publicado, borrador: flujo }
            },
        },
        SesionReclutamiento: {
            async findByPk() {
                return sesion
            },
        },
        Vacante: {
            async findAll() {
                return flujo.areas.map((area) => ({ clave: area.clave, activa: true }))
            },
        },
    }
    const servicio = new ReclutamientoService({ modelos })
    const enviar = (texto) =>
        servicio.resolver({
            conversacion: { id: 1 },
            texto,
            transaccion: { LOCK: { UPDATE: 'UPDATE' } },
        })
    flujo.nodos.find((nodo) => nodo.codigo === 'M00').texto = 'Bienvenido al flujo editado'
    assert.doesNotMatch((await enviar('MENÚ')).texto, /flujo editado/)
    publicado = flujo
    assert.match((await enviar('MENÚ')).texto, /flujo editado/)
    flujo.nodos.find((nodo) => nodo.codigo === 'I00').avisoNoDisponible =
        'Muy pronto estará disponible'
    assert.match((await enviar('3.')).texto, /Muy pronto/)
    assert.equal(sesion.paso, 'M00')
    const contacto = await enviar('5.')
    assert.equal(contacto.derivarHumano, true)
    assert.equal(contacto.esAcuseDerivacion, true)
    assert.equal(sesion.paso, 'H00')
})

test('RH actualiza el texto anterior de fabrica y conserva los mensajes personalizados', () => {
    const flujo = crearFlujoInicial()
    const rh = flujo.nodos.find((nodo) => nodo.codigo === 'H00')
    rh.texto =
        'El horario de atención de Recursos Humanos es de lunes a viernes de 09:00 a 17:00 h.\nEscribe MENÚ para regresar.'
    assert.match(compilarFlujo(flujo).nodos.H00.texto, /pendiente de atención/)
    rh.texto = 'Texto definido por el administrador'
    assert.equal(compilarFlujo(flujo).nodos.H00.texto, rh.texto)
})
