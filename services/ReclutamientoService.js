import modelosPredeterminados from '../models/Index.js'
import { AREAS_MAESTRO, NODOS_MAESTRO, TURNOS_MAESTRO } from '../config/flujoMaestro.js'
import { compilarFlujo } from '../helpers/configuracionFlujo.js'

export const EMPRESA = 'Laboratorio Optimex'

export function normalizarOpcion(texto) {
    return texto
        .trim()
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/^(\d+)\s*\.$/, '$1')
}

class ReclutamientoService {
    constructor({
        modelos = modelosPredeterminados,
        nodos = NODOS_MAESTRO,
        areas = AREAS_MAESTRO,
        turnos = TURNOS_MAESTRO,
        mostrarTramitesPendientes = true,
        redirecciones = { P03: 'P00', L03: 'L00' },
        cargarConfiguracion = true,
        avisosPendientes = {},
    } = {}) {
        this.modelos = modelos
        this.nodos = nodos
        this.areas = areas
        this.turnos = turnos
        this.mostrarTramitesPendientes = mostrarTramitesPendientes
        this.redirecciones = redirecciones
        this.cargarConfiguracion = cargarConfiguracion
        this.avisosPendientes = avisosPendientes
    }

    vigente(control, fecha) {
        if (!control || control.activo === false) {
            return false
        }
        const desde = control.vigenteDesde ? new Date(control.vigenteDesde).getTime() : -Infinity
        const hasta = control.vigenteHasta ? new Date(control.vigenteHasta).getTime() : Infinity
        return desde <= fecha.getTime() && fecha.getTime() < hasta
    }

    resolverRedireccion(codigo) {
        const visitados = new Set()
        while (this.redirecciones[codigo] && !visitados.has(codigo)) {
            visitados.add(codigo)
            codigo = this.redirecciones[codigo]
        }
        return codigo
    }

    pasoDisponible(codigo, vacantes, fecha) {
        codigo = this.resolverRedireccion(codigo)
        if (['I00', 'C00'].includes(codigo)) {
            return this.mostrarTramitesPendientes
        }
        const nodo = this.nodos[codigo]
        if (!nodo || nodo.habilitado === false) {
            return false
        }
        const area = this.areas.find((fila) => fila.clave === nodo.area || fila.nodo === codigo)
        if (area) {
            const hayTurnos = this.opcionesConfiguradas(area.nodo).some(([, , destino]) => {
                return (
                    this.turnos[destino] &&
                    this.nodos[destino] &&
                    this.nodos[destino].habilitado !== false &&
                    this.vigente(this.turnos[destino], fecha)
                )
            })
            if (
                !this.vigente({ ...area, activo: area.activo !== false }, fecha) ||
                !this.nodos[area.nodo] ||
                this.nodos[area.nodo].habilitado === false ||
                !hayTurnos ||
                !vacantes.some((vacante) => vacante.clave === area.clave && vacante.activa)
            ) {
                return false
            }
        }
        return !Object.hasOwn(this.turnos, codigo) || this.vigente(this.turnos[codigo], fecha)
    }

    opcionesConfiguradas(codigo) {
        const nodo = this.nodos[codigo]
        if (nodo?.opciones) {
            return nodo.opciones
        }
        if (codigo === 'V00' && nodo) {
            return [
                ...this.areas.map((area) => [area.opcion, area.nombre, area.nodo]),
                ['0', 'Menú principal', 'M00'],
            ]
        }
        if (nodo?.rutas) {
            return nodo.texto.split('\n').flatMap((linea) => {
                const opcion = linea.match(/^(\d+)\.\s*(.+)$/)
                return opcion && nodo.rutas[opcion[1]]
                    ? [[opcion[1], opcion[2], nodo.rutas[opcion[1]]]]
                    : []
            })
        }
        return []
    }

    obtenerAlcanzables(vacantes, fecha) {
        const alcanzables = new Set()
        const pendientes = ['M00', 'H00']
        while (pendientes.length) {
            const codigo = this.resolverRedireccion(pendientes.shift())
            if (alcanzables.has(codigo) || !this.pasoDisponible(codigo, vacantes, fecha)) {
                continue
            }
            alcanzables.add(codigo)
            for (const [, , destino] of this.opciones(codigo, vacantes, fecha)) {
                pendientes.push(destino)
            }
        }
        return alcanzables
    }

    opciones(nodo, vacantes, fecha) {
        return this.opcionesConfiguradas(nodo).filter(([, , destino]) => {
            return this.pasoDisponible(destino, vacantes, fecha)
        })
    }

    presentar(nodo, vacantes, fecha) {
        const datosNodo = this.nodos[nodo]
        const opciones = this.opciones(nodo, vacantes, fecha)
        const menu = opciones.map(([numero, nombre]) => `${numero}. ${nombre}`).join('\n')
        if (nodo === 'M00') {
            return `${datosNodo.texto}\n${menu}\n${datosNodo.pie ?? 'Escribe el número de tu elección.'}`
        }
        const texto = datosNodo.rutas
            ? datosNodo.texto
                  .split('\n')
                  .filter((linea) => !/^\d+\./.test(linea))
                  .join('\n')
            : datosNodo.texto
        return menu ? `${texto}\n${menu}` : texto
    }

    async resolver({ conversacion, texto, fecha = new Date(), transaccion }) {
        if (this.cargarConfiguracion && this.modelos.ConfiguracionFlujo) {
            const guardado = await this.modelos.ConfiguracionFlujo.findByPk(1, {
                transaction: transaccion,
            })
            if (guardado?.publicado) {
                const servicio = new ReclutamientoService({
                    modelos: this.modelos,
                    ...compilarFlujo(guardado.publicado),
                    cargarConfiguracion: false,
                })
                return servicio.resolver({ conversacion, texto, fecha, transaccion })
            }
        }
        const { SesionReclutamiento, Vacante } = this.modelos
        let sesion = await SesionReclutamiento.findByPk(conversacion.id, {
            transaction: transaccion,
            lock: transaccion.LOCK.UPDATE,
        })
        if (!sesion) {
            sesion = await SesionReclutamiento.create(
                { conversacion_id: conversacion.id, paso: 'M00', datos: {} },
                { transaction: transaccion },
            )
        }
        const vacantes = await Vacante.findAll({ order: [['id', 'ASC']], transaction: transaccion })
        const opcion = normalizarOpcion(texto)
        const anterior = sesion.datos?.flujoMaestro || {}
        let historial = Array.isArray(anterior.anteriores)
            ? anterior.anteriores.filter((nodo) => typeof nodo === 'string').slice(-30)
            : []
        let retirado = this.redirecciones[sesion.paso]
        const visitados = new Set()
        while (retirado && this.redirecciones[retirado] && !visitados.has(retirado)) {
            visitados.add(retirado)
            retirado = this.redirecciones[retirado]
        }
        const actual = retirado || (Object.hasOwn(this.nodos, sesion.paso) ? sesion.paso : 'M00')
        const alcanzables = this.obtenerAlcanzables(vacantes, fecha)
        const disponible = (codigo) =>
            this.pasoDisponible(codigo, vacantes, fecha) &&
            alcanzables.has(this.resolverRedireccion(codigo))
        const indiceBloqueado = historial.findIndex((codigo) => !disponible(codigo))
        const areaAnteriorSesion = this.areas.find((area) => area.clave === anterior.area)
        const areaCerrada = areaAnteriorSesion && !disponible(areaAnteriorSesion.nodo)
        const turnoCerrado = anterior.turno && !disponible(anterior.turno)
        const recuperar =
            !disponible(actual) ||
            indiceBloqueado >= 0 ||
            areaCerrada ||
            turnoCerrado ||
            (!retirado && !Object.hasOwn(this.nodos, sesion.paso))
        const elegirRegreso = () => {
            if (indiceBloqueado >= 0) {
                historial = historial.slice(0, indiceBloqueado)
            }
            while (historial.length) {
                const codigo = this.resolverRedireccion(historial.pop())
                if (
                    codigo !== 'H00' &&
                    disponible(codigo) &&
                    this.opciones(codigo, vacantes, fecha).length
                ) {
                    return codigo
                }
            }
            if (areaAnteriorSesion && disponible(areaAnteriorSesion.nodo)) {
                return areaAnteriorSesion.nodo
            }
            return areaAnteriorSesion && disponible('V00') ? 'V00' : 'M00'
        }
        let destino = actual
        let pendiente = null
        let avisoDesactivado = false
        const volverMenu = ['menu', 'inicio', 'reiniciar', 'cancelar', 'salir'].includes(opcion)
        if (volverMenu) {
            destino = 'M00'
            historial = []
        } else if (
            [
                'asesor',
                'humano',
                'reclutador',
                'hablar con una persona',
                'hablar con un reclutador',
            ].includes(opcion)
        ) {
            destino = 'H00'
        } else if (recuperar) {
            destino = elegirRegreso()
            avisoDesactivado = true
        } else if (['atras', 'volver'].includes(opcion)) {
            destino = historial.pop() || 'M00'
        } else if (!retirado) {
            const opciones = this.opciones(actual, vacantes, fecha)
            const elegida = opciones.find(
                ([numero, nombre]) => opcion === numero || opcion === normalizarOpcion(nombre),
            )
            destino = this.resolverRedireccion(elegida?.[2] || actual)
            const anteriorElegida = this.opcionesConfiguradas(actual).find(
                ([numero, nombre]) => opcion === numero || opcion === normalizarOpcion(nombre),
            )
            avisoDesactivado =
                !elegida &&
                anteriorElegida &&
                !['I00', 'C00'].includes(anteriorElegida[2]) &&
                !this.pasoDisponible(anteriorElegida[2], vacantes, fecha)
            if (['I00', 'C00'].includes(destino)) {
                pendiente = destino
                destino = 'M00'
            }
        }
        destino = this.resolverRedireccion(destino)
        if (!disponible(destino)) {
            destino = elegirRegreso()
            avisoDesactivado = true
        }
        if (destino === 'M00') {
            historial = []
        } else if (destino !== actual && !recuperar && !['atras', 'volver'].includes(opcion)) {
            historial = [...historial, actual].slice(-30)
        }
        const areaDestino = this.areas.find((fila) => fila.clave === this.nodos[destino]?.area)
        const vacante = areaDestino
            ? vacantes.find((fila) => fila.clave === areaDestino.clave)
            : null
        const datos = {
            ...(sesion.datos || {}),
            ...(areaDestino ? { vacanteNombre: areaDestino.nombre } : {}),
            flujoMaestro: {
                version: '3.0',
                anteriores: historial,
                area: ['M00', 'V00'].includes(destino)
                    ? null
                    : areaDestino?.clave || (recuperar ? null : anterior.area) || null,
                turno: ['M00', 'V00', 'P00', 'T00', 'L00'].includes(destino)
                    ? null
                    : Object.hasOwn(this.turnos, destino)
                      ? destino
                      : (recuperar ? null : anterior.turno) || null,
            },
        }
        await sesion.update(
            { paso: destino, datos, ...(vacante ? { vacante_id: vacante.id } : {}) },
            { transaction: transaccion },
        )
        const textoRespuesta = this.presentar(destino, vacantes, fecha)
        const aviso = pendiente
            ? this.avisosPendientes[pendiente] ||
              'Este trámite todavía no está habilitado en este canal.'
            : avisoDesactivado
              ? 'Esta opción ya no está disponible. Te mostramos el menú disponible para continuar.'
              : ''
        return {
            derivarHumano: destino === 'H00',
            esAcuseDerivacion: destino === 'H00',
            texto:
                aviso && aviso.length + 2 + textoRespuesta.length <= 4096
                    ? `${aviso}\n\n${textoRespuesta}`
                    : textoRespuesta,
        }
    }
}

export default ReclutamientoService
