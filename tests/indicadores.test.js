import test from 'node:test'
import assert from 'node:assert/strict'
import {
    obtenerPeriodoIndicadores,
    presentarIndicadores,
    completarActividadDiaria,
} from '../helpers/indicadores.js'

test('la grafica completa todos los dias sin inventar actividad y distingue dias futuros de Mexico', () => {
    const ahora = new Date('2026-11-15T03:00:00Z')
    const periodo = obtenerPeriodoIndicadores({ mes: '2026-11' }, ahora)
    const dias = completarActividadDiaria(periodo, [{ fecha: '2026-11-02', cantidad: '3' }], ahora)
    assert.equal(dias.length, 30)
    assert.deepEqual(dias[0], { fecha: '2026-11-01', atendidas: 0, futuro: false })
    assert.deepEqual(dias[1], { fecha: '2026-11-02', atendidas: 3, futuro: false })
    assert.equal(dias[13].futuro, false)
    assert.equal(dias[14].futuro, true)
    assert.equal(dias[29].fecha, '2026-11-30')
    assert.equal(
        completarActividadDiaria(obtenerPeriodoIndicadores({ mes: '2024-02' }, ahora), [], ahora)
            .length,
        29,
    )
})

test('el periodo predeterminado es el mes actual en Mexico con fin exclusivo en UTC', () => {
    const periodo = obtenerPeriodoIndicadores({}, new Date('2026-11-15T03:00:00Z'))
    assert.equal(periodo.mes, '2026-11')
    assert.equal(periodo.desde, '2026-11-01')
    assert.equal(periodo.hasta, '2026-11-30')
    assert.equal(periodo.inicio.toISOString(), '2026-11-01T06:00:00.000Z')
    assert.equal(periodo.fin.toISOString(), '2026-12-01T06:00:00.000Z')
})

test('el mes contempla febrero bisiesto, cambio de ano y medianoche de Mexico', () => {
    const ahora = new Date('2026-12-01T03:00:00Z')
    assert.equal(obtenerPeriodoIndicadores({}, ahora).mes, '2026-11')
    assert.equal(obtenerPeriodoIndicadores({ mes: '2024-02' }, ahora).hasta, '2024-02-29')
    const diciembre = obtenerPeriodoIndicadores({ mes: '2025-12' }, ahora)
    assert.equal(diciembre.fin.toISOString(), '2026-01-01T06:00:00.000Z')
    assert.equal(obtenerPeriodoIndicadores({ mes: '2025-02' }, ahora).hasta, '2025-02-28')
})

test('rechaza meses incorrectos, futuros, multiples o combinados con rangos', () => {
    for (const mes of [
        '',
        '2026-00',
        '2026-13',
        '2026-1',
        '2026-11-15',
        '2999-01',
        ['2026-11'],
        null,
    ]) {
        assert.throws(() => obtenerPeriodoIndicadores({ mes }, new Date('2026-11-15T18:00:00Z')), {
            status: 400,
        })
    }
    assert.throws(() => obtenerPeriodoIndicadores({ mes: '2026-11', desde: '2026-11-01' }), {
        status: 400,
    })
})

test('rechaza fechas imposibles, rangos excesivos, parametros multiples y fechas futuras', () => {
    for (const consulta of [
        { desde: '2026-02-30' },
        { desde: 'invalida' },
        { desde: ['2026-01-01'] },
        { desde: '2024-01-01' },
        { desde: '2026-11-15', hasta: '2026-11-14' },
        { hasta: '2026-11-16' },
    ]) {
        assert.throws(() => obtenerPeriodoIndicadores(consulta, new Date('2026-11-15T18:00:00Z')), {
            status: 400,
        })
    }
})

test('sin muestras no inventa un tiempo cero y conserva las cifras agregadas', () => {
    assert.equal(presentarIndicadores().primeraRespuestaSegundos, null)
    const resumen = presentarIndicadores(
        { atendidas: '3', mensajes_enviados: '8', cierres: '2', segundos: '120', muestras: '2' },
        4,
    )
    assert.deepEqual(resumen, {
        atendidas: 3,
        mensajesEnviados: 8,
        cierres: 2,
        pendientes: 4,
        muestras: 2,
        primeraRespuestaSegundos: 60,
    })
})
