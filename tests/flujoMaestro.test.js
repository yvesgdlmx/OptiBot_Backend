import test from 'node:test'
import assert from 'node:assert/strict'
import ReclutamientoService from '../services/ReclutamientoService.js'
import { AREAS_MAESTRO, NODOS_MAESTRO, TURNOS_MAESTRO } from '../config/flujoMaestro.js'

const fecha = new Date('2026-12-07T18:00:00Z')

function preparar({
    paso = 'M00',
    areas = AREAS_MAESTRO,
    turnos = TURNOS_MAESTRO,
    mostrarTramitesPendientes = true,
} = {}) {
    const vacantes = AREAS_MAESTRO.map((area, indice) => ({
        id: indice + 1,
        clave: area.clave,
        activa: true,
    }))
    const sesion = {
        paso,
        datos: {},
        async update(cambios) {
            Object.assign(this, structuredClone(cambios))
            return this
        },
    }
    const modelos = {
        SesionReclutamiento: {
            async findByPk() {
                return sesion
            },
        },
        Vacante: {
            async findAll() {
                return vacantes
            },
        },
    }
    const crear = () =>
        new ReclutamientoService({ modelos, areas, turnos, mostrarTramitesPendientes })
    let servicio = crear()
    return {
        sesion,
        vacantes,
        reiniciar() {
            servicio = crear()
        },
        async enviar(texto) {
            const salida = await servicio.resolver({
                conversacion: { id: 1 },
                texto,
                fecha,
                transaccion: { LOCK: { UPDATE: 'UPDATE' } },
            })
            return salida.texto
        },
    }
}

test('maestro conserva todas las transiciones informativas de la especificacion v3', async () => {
    const rutas = {
        M00: { 1: 'V00', 2: 'P20', 5: 'H00' },
        V00: { 1: 'P00', 2: 'T00', 3: 'L00', 0: 'M00' },
        P00: { 1: 'P01', 2: 'P02', 3: 'P04', 4: 'P05', 0: 'M00' },
        P01: { 1: 'P10', 2: 'P20', 3: 'P00', 4: 'M00' },
        P02: { 1: 'P10', 2: 'P20', 3: 'P00', 4: 'M00' },
        P04: { 1: 'P10', 2: 'P20', 3: 'P00', 4: 'M00' },
        P05: { 1: 'P10', 2: 'P20', 3: 'P00', 4: 'M00' },
        P10: { 1: 'P20', 2: 'P00', 3: 'M00' },
        P20: { 1: 'V00', 2: 'M00' },
        T00: { 1: 'T01', 2: 'T02', 0: 'M00' },
        T01: { 1: 'T10', 2: 'T20', 3: 'T00', 4: 'M00' },
        T02: { 1: 'T10', 2: 'T20', 3: 'T00', 4: 'M00' },
        T10: { 1: 'T20', 2: 'T00', 3: 'M00' },
        T20: { 1: 'V00', 2: 'M00' },
        L00: { 1: 'L01', 2: 'L02', 3: 'L04', 4: 'L05', 0: 'M00' },
        L01: { 1: 'L10', 2: 'P20', 3: 'L00', 4: 'M00' },
        L02: { 1: 'L10', 2: 'P20', 3: 'L00', 4: 'M00' },
        L04: { 1: 'L10', 2: 'P20', 3: 'L00', 4: 'M00' },
        L05: { 1: 'L10', 2: 'P20', 3: 'L00', 4: 'M00' },
        L10: { 1: 'P20', 2: 'L00', 3: 'M00' },
    }
    for (const [paso, opciones] of Object.entries(rutas)) {
        for (const [opcion, destino] of Object.entries(opciones)) {
            const chat = preparar({ paso })
            const texto = await chat.enviar(`${opcion}.`)
            assert.equal(chat.sesion.paso, destino, `${paso} con ${opcion}`)
            assert.ok(texto.length < 4096)
            assert.doesNotMatch(texto, /IT:|247 hrs|Vo\.Bo\.|Nodo anterior/)
        }
    }
})

test('los mensajes conservan importes, horarios particulares y modalidades de postulacion', async () => {
    const produccion = await preparar({ paso: 'V00' }).enviar('Producción')
    assert.match(produccion, /\$2,226\.00 \+ \$222\.60/)
    assert.match(produccion, /\$2,310\.00 \+ \$231\.00/)
    assert.match(
        await preparar({ paso: 'P00' }).enviar('4'),
        /Viernes, sábado y lunes: 22:00 a 06:00 h\. Domingo: 20:00 a 06:00 h/,
    )
    assert.match(
        await preparar({ paso: 'T10' }).enviar('1'),
        /Envía tu CV al correo Leticia\.flores@laboptimex\.com/,
    )
    assert.match(
        await preparar({ paso: 'L10' }).enviar('1'),
        /lunes a viernes de 10:00 a 14:00 y de 16:00 a 17:00/,
    )
    assert.match(
        await preparar({ paso: 'L10' }).enviar('1'),
        /Capulín #1986, Col\. Los Robles, Zapopan, Jalisco/,
    )
})

test('opcion invalida repite el nodo, ATRAS persiste y MENU reinicia solo la navegacion', async () => {
    const chat = preparar()
    const menu = await chat.enviar('hola')
    assert.equal(await chat.enviar('99'), menu)
    await chat.enviar('1')
    await chat.enviar('1')
    const turno = await chat.enviar('1')
    assert.equal(await chat.enviar('1..'), turno)
    await chat.enviar('1')
    chat.reiniciar()
    assert.equal(await chat.enviar('ATRÁS'), turno)
    assert.equal(await chat.enviar('MENÚ'), menu)
    assert.deepEqual(chat.sesion.datos.flujoMaestro.anteriores, [])
    assert.equal(await chat.enviar('ATRAS'), menu)
})

test('P03 y L03 retirados se redirigen sin consumir la opcion entrante', async () => {
    for (const [retirado, destino] of [
        ['P03', 'P00'],
        ['L03', 'L00'],
    ]) {
        const chat = preparar({ paso: retirado })
        await chat.enviar('1')
        assert.equal(chat.sesion.paso, destino)
    }
})

test('areas y turnos desactivados conservan su numeracion y se revalidan en sesiones anteriores', async () => {
    const turnos = structuredClone(TURNOS_MAESTRO)
    turnos.P01.activo = false
    turnos.P04.vigenteHasta = fecha.toISOString()
    const chat = preparar({ paso: 'P00', turnos })
    const salida = await chat.enviar('99')
    assert.doesNotMatch(salida, /1\. Matutino|3\. Nocturno lunes a viernes/)
    assert.match(salida, /2\. Vespertino/)
    assert.match(salida, /4\. Nocturno fin de semana/)
    await chat.enviar('1')
    assert.equal(chat.sesion.paso, 'P00')
    chat.sesion.paso = 'P01'
    chat.sesion.datos = { flujoMaestro: { area: 'produccion', turno: 'P01' } }
    await chat.enviar('2')
    assert.equal(chat.sesion.paso, 'P00')
    chat.vacantes[0].activa = false
    const vacantes = await chat.enviar('2')
    assert.equal(chat.sesion.paso, 'V00')
    assert.doesNotMatch(vacantes, /1\. Producción/)
    assert.match(vacantes, /2\. Mantenimiento/)
    assert.match(vacantes, /3\. Intendencia/)
})

test('vigencias y disponibilidad sin turnos no publican puestos vencidos', async () => {
    const turnos = structuredClone(TURNOS_MAESTRO)
    turnos.T01.vigenteDesde = '2026-12-08T00:00:00Z'
    turnos.T02.vigenteHasta = 'fecha invalida'
    const areas = structuredClone(AREAS_MAESTRO)
    areas[0].vigenteHasta = '2026-12-07T18:00:00Z'
    const chat = preparar({ paso: 'V00', turnos, areas })
    const salida = await chat.enviar('99')
    assert.doesNotMatch(salida, /1\. Producción|2\. Mantenimiento/)
    assert.match(salida, /3\. Intendencia/)
    for (const vacante of chat.vacantes) {
        vacante.activa = false
    }
    assert.match(await chat.enviar('1'), /0\. Menú principal/)
})

test('tramites pendientes no capturan datos y el contacto RH confirma la atencion humana', async () => {
    const chat = preparar({ mostrarTramitesPendientes: false })
    const menu = await chat.enviar('Hola')
    assert.doesNotMatch(menu, /3\. Notificar|4\. Solicitar/)
    assert.match(menu, /5\. Contactar/)
    assert.equal(await chat.enviar('3'), menu)
    const vistaCompleta = preparar({ mostrarTramitesPendientes: true })
    assert.match(await vistaCompleta.enviar('hola'), /3\. Notificar una incapacidad/)
    assert.match(await vistaCompleta.enviar('3'), /todavía no está habilitado/)
    assert.equal(vistaCompleta.sesion.paso, 'M00')
    assert.match(await chat.enviar('asesor'), /lunes a viernes de 09:00 a 17:00/)
    assert.match(await chat.enviar('99'), /pendiente de atención/)
})

test('sesiones anteriores mantienen datos sin reanudar la captura descartada por el nuevo flujo', async () => {
    const chat = preparar({ paso: 'nombre' })
    chat.sesion.datos = { nombre: 'Nombre anterior', ciudad: 'Guadalajara' }
    await chat.enviar('MENÚ')
    await chat.enviar('1')
    assert.equal(chat.sesion.paso, 'V00')
    assert.equal(chat.sesion.datos.nombre, 'Nombre anterior')
    assert.equal(chat.sesion.datos.ciudad, 'Guadalajara')
})
