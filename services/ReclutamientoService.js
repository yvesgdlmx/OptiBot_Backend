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

    opciones(nodo, vacantes, fecha) {
        if (nodo === 'V00') {
            const disponibles = [
                ...this.areas
                    .filter((area) => {
                        const vacante = vacantes.find(
                            (fila) => fila.clave === area.clave && fila.activa,
                        )
                        const hayTurnos = (this.nodos[area.nodo]?.opciones || []).some(
                            ([, , destino]) =>
                                destino !== 'M00' && this.vigente(this.turnos[destino], fecha),
                        )
                        return (
                            vacante &&
                            area.activo !== false &&
                            hayTurnos &&
                            this.vigente({ ...area, activo: true }, fecha)
                        )
                    })
                    .map((area) => [area.opcion, area.nombre, area.nodo]),
                ['0', 'Menú principal', 'M00'],
            ]
            if (this.nodos.V00.opciones) {
                return this.nodos.V00.opciones.filter(([, , destino]) => {
                    const area = this.areas.find((fila) => fila.nodo === destino)
                    return area
                        ? disponibles.some(([, , nodo]) => nodo === destino)
                        : !!this.nodos[destino]
                })
            }
            return disponibles
        }
        return (this.nodos[nodo]?.opciones || []).filter(([, , destino]) => {
            if (['I00', 'C00'].includes(destino)) {
                return this.mostrarTramitesPendientes
            }
            return (
                !!this.nodos[destino] &&
                (!Object.hasOwn(this.turnos, destino) || this.vigente(this.turnos[destino], fecha))
            )
        })
    }

    presentar(nodo, vacantes, fecha) {
        const datosNodo = this.nodos[nodo]
        const opciones = this.opciones(nodo, vacantes, fecha)
        const menu = opciones.map(([numero, nombre]) => `${numero}. ${nombre}`).join('\n')
        if (nodo === 'M00') {
            return `${datosNodo.texto}\n${menu}\n${datosNodo.pie ?? 'Escribe el número de tu elección.'}`
        }
        return menu ? `${datosNodo.texto}\n${menu}` : datosNodo.texto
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
            ? anterior.anteriores.filter((nodo) => Object.hasOwn(this.nodos, nodo)).slice(-30)
            : []
        let retirado = this.redirecciones[sesion.paso]
        const visitados = new Set()
        while (retirado && this.redirecciones[retirado] && !visitados.has(retirado)) {
            visitados.add(retirado)
            retirado = this.redirecciones[retirado]
        }
        const actual = retirado || (Object.hasOwn(this.nodos, sesion.paso) ? sesion.paso : 'M00')
        let destino = actual
        let pendiente = null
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
        } else if (['atras', 'volver'].includes(opcion)) {
            destino = historial.pop() || 'M00'
        } else if (!retirado) {
            const opciones = this.opciones(actual, vacantes, fecha)
            const elegida = opciones.find(
                ([numero, nombre]) => opcion === numero || opcion === normalizarOpcion(nombre),
            )
            destino = elegida?.[2] || this.nodos[actual].rutas?.[opcion] || actual
            if (['I00', 'C00'].includes(destino)) {
                pendiente = destino
                destino = 'M00'
            }
        }
        // Revalidar disponibilidad tambien al volver con ATRAS o continuar una sesion anterior.
        const disponibles = this.opciones('V00', vacantes, fecha).map(([, , nodo]) => nodo)
        const areaClave = this.nodos[destino]?.area
        const area = this.areas.find((fila) => fila.clave === areaClave)
        const claveAnterior = this.nodos[actual]?.area || (actual === 'P20' ? anterior.area : null)
        const areaAnterior = this.areas.find((fila) => fila.clave === claveAnterior)
        const rutaGeneral = ['M00', 'V00', 'H00'].includes(destino)
        if (!rutaGeneral && areaAnterior && !disponibles.includes(areaAnterior.nodo)) {
            destino = 'V00'
        } else if (
            !rutaGeneral &&
            areaAnterior &&
            anterior.turno &&
            !this.vigente(this.turnos[anterior.turno], fecha) &&
            ![areaAnterior.nodo, 'P00', 'T00', 'L00'].includes(destino)
        ) {
            destino = areaAnterior.nodo
        }
        if (area && !disponibles.includes(area.nodo)) {
            destino = 'V00'
        } else if (
            Object.hasOwn(this.turnos, destino) &&
            !this.vigente(this.turnos[destino], fecha)
        ) {
            destino = area?.nodo || 'V00'
        }
        if (destino === 'M00') {
            historial = []
        } else if (destino !== actual && !['atras', 'volver'].includes(opcion)) {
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
                    : areaDestino?.clave || anterior.area || null,
                turno: ['M00', 'V00', 'P00', 'T00', 'L00'].includes(destino)
                    ? null
                    : Object.hasOwn(this.turnos, destino)
                      ? destino
                      : anterior.turno || null,
            },
        }
        await sesion.update(
            { paso: destino, datos, ...(vacante ? { vacante_id: vacante.id } : {}) },
            { transaction: transaccion },
        )
        const textoRespuesta = this.presentar(destino, vacantes, fecha)
        return {
            derivarHumano: destino === 'H00',
            esAcuseDerivacion: destino === 'H00',
            texto: pendiente
                ? `${this.avisosPendientes[pendiente] || 'Este trámite todavía no está habilitado en este canal.'}\n\n${textoRespuesta}`
                : textoRespuesta,
        }
    }
}

export default ReclutamientoService
