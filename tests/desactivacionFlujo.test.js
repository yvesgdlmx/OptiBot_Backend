import test from 'node:test'
import assert from 'node:assert/strict'
import ReclutamientoService from '../services/ReclutamientoService.js'
import {
    crearFlujoInicial,
    compilarFlujo,
    quitarNodosRetirados,
    validarEstructuraFlujo,
    revisarConexionesFlujo,
} from '../helpers/configuracionFlujo.js'

function preparar() {
    const configuracion = crearFlujoInicial()
    const sesion = {
        paso: 'M00',
        datos: {},
        async update(cambios) {
            Object.assign(this, structuredClone(cambios))
        },
    }
    const modelos = {
        ConfiguracionFlujo: {
            async findByPk() {
                return { publicado: configuracion }
            },
        },
        SesionReclutamiento: {
            async findByPk() {
                return sesion
            },
        },
        Vacante: {
            async findAll() {
                return configuracion.areas.map((area, indice) => ({
                    id: indice + 1,
                    clave: area.clave,
                    activa: true,
                }))
            },
        },
    }
    const servicio = new ReclutamientoService({ modelos })
    return {
        configuracion,
        sesion,
        nodo(codigo) {
            return configuracion.nodos.find((nodo) => nodo.codigo === codigo)
        },
        async enviar(texto) {
            return servicio.resolver({
                conversacion: { id: 1 },
                texto,
                fecha: new Date('2026-12-11T18:00:00Z'),
                transaccion: { LOCK: { UPDATE: 'UPDATE' } },
            })
        },
    }
}

test('apagar y reactivar un turno conserva opciones, numeros y contenido sin rehacer conexiones', async () => {
    const chat = preparar()
    await chat.enviar('MENU')
    await chat.enviar('1')
    await chat.enviar('1')
    const antes = structuredClone(chat.nodo('P00').opciones)
    chat.nodo('P01').habilitado = false
    const menu = await chat.enviar('99')
    assert.doesNotMatch(menu.texto, /1\. Matutino/)
    assert.match(menu.texto, /2\. Vespertino/)
    assert.match(menu.texto, /4\. Nocturno fin de semana/)
    const numeroViejo = await chat.enviar('1')
    assert.equal(chat.sesion.paso, 'P00')
    assert.match(numeroViejo.texto, /ya no está disponible/)
    assert.deepEqual(revisarConexionesFlujo(chat.configuracion).errores, [])
    chat.nodo('P01').habilitado = true
    await chat.enviar('1')
    assert.equal(chat.sesion.paso, 'P01')
    assert.deepEqual(chat.nodo('P00').opciones, antes)
})

test('un paso general desactivado devuelve la sesion al ultimo menu sin consumir su respuesta', async () => {
    const chat = preparar()
    for (const opcion of ['MENU', '1', '1', '1', '1']) {
        await chat.enviar(opcion)
    }
    assert.equal(chat.sesion.paso, 'P10')
    chat.nodo('P10').habilitado = false
    const salida = await chat.enviar('1')
    assert.equal(chat.sesion.paso, 'P01')
    assert.match(salida.texto, /ya no está disponible/)
    assert.doesNotMatch(salida.texto, /1\. Requisitos/)
    assert.match(salida.texto, /2\. ¿Cómo postularme\?/)
    await chat.enviar('ATRAS')
    assert.equal(chat.sesion.paso, 'P00')
})

test('cerrar la entrada de una vacante bloquea el recorrido y limpia el contexto anterior', async () => {
    const chat = preparar()
    for (const opcion of ['MENU', '1', '1', '1']) {
        await chat.enviar(opcion)
    }
    chat.nodo('P00').habilitado = false
    const salida = await chat.enviar('2')
    assert.equal(chat.sesion.paso, 'V00')
    assert.match(salida.texto, /ya no está disponible/)
    assert.doesNotMatch(salida.texto, /1\. Producción/)
    assert.match(salida.texto, /2\. Mantenimiento/)
    assert.equal(chat.sesion.datos.flujoMaestro.area, null)
    assert.equal(chat.sesion.datos.flujoMaestro.turno, null)
    await chat.enviar('2')
    assert.equal(chat.sesion.paso, 'T00')
})

test('cerrar una rama personalizada bloquea hijos y ATRAS, incluso si el hijo tiene otra entrada', async () => {
    const chat = preparar()
    const plantilla = chat.nodo('P20')
    chat.configuracion.nodos.push(
        {
            ...structuredClone(plantilla),
            codigo: 'X00',
            area: '',
            opciones: [
                { numero: '1', etiqueta: 'Continuar', destino: 'X01' },
                { numero: '0', etiqueta: 'Menú', destino: 'M00' },
            ],
        },
        {
            ...structuredClone(plantilla),
            codigo: 'X01',
            area: '',
            opciones: [
                { numero: '1', etiqueta: 'Final', destino: 'X02' },
                { numero: '0', etiqueta: 'Menú', destino: 'M00' },
            ],
        },
        {
            ...structuredClone(plantilla),
            codigo: 'X02',
            area: '',
            opciones: [{ numero: '0', etiqueta: 'Menú', destino: 'M00' }],
        },
    )
    chat.nodo('M00').opciones.push({ numero: '6', etiqueta: 'Recorrido', destino: 'X00' })
    for (const opcion of ['MENU', '6', '1', '1']) {
        await chat.enviar(opcion)
    }
    chat.nodo('X01').habilitado = false
    chat.nodo('M00').opciones.push({ numero: '7', etiqueta: 'Acceso alternativo', destino: 'X02' })
    const salida = await chat.enviar('1')
    assert.equal(chat.sesion.paso, 'X00')
    assert.match(salida.texto, /ya no está disponible/)
    assert.doesNotMatch(salida.texto, /1\. Continuar/)
    await chat.enviar('ATRAS')
    assert.equal(chat.sesion.paso, 'M00')
    await chat.enviar('7')
    assert.equal(chat.sesion.paso, 'X02')
    assert.deepEqual(revisarConexionesFlujo(chat.configuracion).errores, [])
})

test('MENU y ASESOR conservan prioridad desde una sesion desactivada; pendientes conservan su aviso', async () => {
    const chat = preparar()
    chat.nodo('P10').habilitado = false
    chat.sesion.paso = 'P10'
    await chat.enviar('MENU')
    assert.equal(chat.sesion.paso, 'M00')
    const pendiente = await chat.enviar('3')
    assert.match(pendiente.texto, /todavía no está habilitado/)
    chat.sesion.paso = 'P10'
    const humano = await chat.enviar('ASESOR')
    assert.equal(chat.sesion.paso, 'H00')
    assert.equal(humano.derivarHumano, true)
    assert.equal(humano.esAcuseDerivacion, true)
})

test('convierte disponibilidad antigua y permite reactivarla con el unico interruptor', () => {
    const legado = crearFlujoInicial()
    legado.nodos.forEach((nodo) => {
        delete nodo.habilitado
    })
    legado.turnos.P01.activo = false
    legado.areas[0].activo = false
    const flujo = quitarNodosRetirados(legado)
    assert.equal(flujo.nodos.find((nodo) => nodo.codigo === 'P01').habilitado, false)
    assert.equal(flujo.nodos.find((nodo) => nodo.codigo === 'P00').habilitado, false)
    flujo.nodos.find((nodo) => nodo.codigo === 'P01').habilitado = true
    flujo.nodos.find((nodo) => nodo.codigo === 'P00').habilitado = true
    assert.equal(compilarFlujo(flujo).turnos.P01.activo, true)
    assert.equal(compilarFlujo(flujo).areas[0].activo, true)
    assert.equal(legado.turnos.P01.activo, false)
    assert.deepEqual(validarEstructuraFlujo(flujo), [])
})

test('un paso marcado Retirado en un borrador anterior se convierte en desactivado sin perder sus conexiones', () => {
    const legado = crearFlujoInicial()
    const nodo = legado.nodos.find((fila) => fila.codigo === 'P10')
    delete nodo.habilitado
    nodo.estado = 'retirado'
    nodo.redireccion = 'P00'
    const normalizado = quitarNodosRetirados(legado)
    const convertido = normalizado.nodos.find((fila) => fila.codigo === 'P10')
    assert.equal(convertido.habilitado, false)
    assert.equal(convertido.estado, 'activo')
    assert.deepEqual(convertido.opciones, nodo.opciones)
    assert.equal(convertido.redireccion, 'P00')
    assert.equal(compilarFlujo(normalizado).nodos.P10.habilitado, false)
    assert.deepEqual(revisarConexionesFlujo(normalizado).errores, [])
    assert.equal(compilarFlujo(normalizado).redirecciones.P03, 'P00')
})

test('no permite desactivar pasos protegidos ni activar tramites pendientes', () => {
    for (const codigo of ['M00', 'V00', 'H00', 'I00', 'C00']) {
        const flujo = crearFlujoInicial()
        flujo.nodos.find((nodo) => nodo.codigo === codigo).habilitado = false
        assert.match(validarEstructuraFlujo(flujo).join(' '), /protegido/)
    }
    for (const habilitado of [null, 'false', 0]) {
        const flujo = crearFlujoInicial()
        flujo.nodos.find((nodo) => nodo.codigo === 'P10').habilitado = habilitado
        assert.match(validarEstructuraFlujo(quitarNodosRetirados(flujo)).join(' '), /habilitado/)
    }
})
