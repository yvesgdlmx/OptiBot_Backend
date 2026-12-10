import { errorHttp } from './erroresHttp.js'

export function obtenerPeriodoIndicadores(consulta, ahora = new Date()) {
    if (
        consulta.mes !== undefined ||
        (consulta.desde === undefined && consulta.hasta === undefined)
    ) {
        if (consulta.desde !== undefined || consulta.hasta !== undefined) {
            throw errorHttp(400, 'Selecciona un mes sin combinarlo con un rango de fechas')
        }
        const mesActual = new Date(ahora.getTime() - 6 * 3600000).toISOString().slice(0, 7)
        const mes = consulta.mes === undefined ? mesActual : consulta.mes
        if (
            typeof mes !== 'string' ||
            !/^[1-9]\d{3}-(0[1-9]|1[0-2])$/.test(mes) ||
            mes > mesActual
        ) {
            throw errorHttp(400, 'Selecciona un mes valido que no sea futuro')
        }
        const inicio = new Date(`${mes}-01T06:00:00.000Z`)
        const fin = new Date(inicio)
        fin.setUTCMonth(fin.getUTCMonth() + 1)
        return {
            mes,
            desde: `${mes}-01`,
            hasta: new Date(fin.getTime() - 86400000).toISOString().slice(0, 10),
            inicio,
            fin,
        }
    }
    // Compatibilidad con consultas anteriores: el panel actual solo envia mes.
    const hoy = new Date(ahora.getTime() - 6 * 60 * 60 * 1000).toISOString().slice(0, 10)
    const inicioPredeterminado = new Date(`${hoy}T06:00:00.000Z`)
    inicioPredeterminado.setUTCDate(inicioPredeterminado.getUTCDate() - 29)
    const desde = consulta.desde || inicioPredeterminado.toISOString().slice(0, 10)
    const hasta = consulta.hasta || hoy
    const convertir = (valor) => {
        if (typeof valor !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(valor)) {
            throw errorHttp(400, 'Selecciona fechas validas')
        }
        const fecha = new Date(`${valor}T06:00:00.000Z`)
        if (!Number.isFinite(fecha.getTime()) || fecha.toISOString().slice(0, 10) !== valor) {
            throw errorHttp(400, 'Selecciona fechas validas')
        }
        return fecha
    }
    const inicio = convertir(desde)
    const fin = convertir(hasta)
    if (desde > hasta || hasta > hoy || fin - inicio > 365 * 86400000) {
        throw errorHttp(400, 'El periodo debe ser de hasta 366 dias y no incluir fechas futuras')
    }
    fin.setUTCDate(fin.getUTCDate() + 1)
    return { desde, hasta, inicio, fin }
}

export function presentarIndicadores(fila = {}, pendientes = 0) {
    const muestras = Number(fila.muestras || 0)
    return {
        atendidas: Number(fila.atendidas || 0),
        mensajesEnviados: Number(fila.mensajes_enviados || 0),
        cierres: Number(fila.cierres || 0),
        pendientes: Number(pendientes),
        muestras,
        primeraRespuestaSegundos: muestras ? Number(fila.segundos) / muestras : null,
    }
}

export function completarActividadDiaria(periodo, filas, ahora = new Date()) {
    const cantidades = new Map(filas.map((fila) => [fila.fecha, Number(fila.cantidad)]))
    const hoy = new Date(ahora.getTime() - 6 * 3600000).toISOString().slice(0, 10)
    const actividad = []
    const dia = new Date(periodo.inicio)
    while (dia < periodo.fin) {
        const fecha = dia.toISOString().slice(0, 10)
        actividad.push({ fecha, atendidas: cantidades.get(fecha) || 0, futuro: fecha > hoy })
        dia.setUTCDate(dia.getUTCDate() + 1)
    }
    return actividad
}
