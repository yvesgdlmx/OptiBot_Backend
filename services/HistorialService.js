import { literal } from 'sequelize'
import { Op } from 'sequelize'
import { esTelefonoDemo } from '../helpers/demostracion.js'
import { crearHuellaMensaje } from '../helpers/huellaMensaje.js'
import db from '../config/db.js'
import modelosPredeterminados from '../models/Index.js'

const PRIORIDAD_ESTADO = ['enviado', 'fallido', 'entregado', 'leido']

class HistorialService {
    constructor({ conexion = db, modelos = modelosPredeterminados } = {}) {
        this.conexion = conexion
        this.modelos = modelos
    }

    async guardarEntrada({
        telefono,
        nombre,
        idNumeroEmpresa,
        idMeta,
        texto,
        fecha,
        respuesta,
        resolverRespuesta = null,
    }) {
        const { Contacto, Conversacion, Mensaje, HuellaMensajeEliminado } = this.modelos

        return this.conexion
            .transaction(async (transaccion) => {
                const datosContacto = { telefono }

                if (nombre !== null && nombre !== undefined) {
                    datosContacto.nombre = nombre
                }

                // El upsert y el bloqueo del contacto serializan las entradas del mismo telefono.
                await Contacto.upsert(datosContacto, { transaction: transaccion })
                const contacto = await Contacto.findOne({
                    where: { telefono },
                    transaction: transaccion,
                    lock: transaccion.LOCK.UPDATE,
                })
                const eliminada = await HuellaMensajeEliminado.findByPk(
                    crearHuellaMensaje(idNumeroEmpresa, idMeta),
                    {
                        transaction: transaccion,
                        lock: transaccion.LOCK.UPDATE,
                    },
                )
                if (eliminada) {
                    throw Object.assign(new Error('Entrada eliminada'), { entradaEliminada: true })
                }
                let conversacion = await Conversacion.findOne({
                    where: { contacto_id: contacto.id, numero_empresa_id: idNumeroEmpresa },
                    transaction: transaccion,
                    lock: transaccion.LOCK.UPDATE,
                })

                if (!conversacion) {
                    conversacion = await Conversacion.create(
                        {
                            contacto_id: contacto.id,
                            numero_empresa_id: idNumeroEmpresa,
                            ultimo_mensaje_en: fecha,
                        },
                        { transaction: transaccion },
                    )
                } else if (fecha > conversacion.ultimo_mensaje_en) {
                    await conversacion.update(
                        { ultimo_mensaje_en: fecha },
                        { transaction: transaccion },
                    )
                }

                let entrada = await Mensaje.findOne({
                    where: { id_meta: idMeta },
                    transaction: transaccion,
                    lock: transaccion.LOCK.UPDATE,
                })

                if (
                    entrada &&
                    (String(entrada.conversacion_id) !== String(conversacion.id) ||
                        entrada.direccion !== 'entrante')
                ) {
                    throw new Error('Identificador de mensaje asociado a otra conversacion')
                }

                const esEntradaNueva = !entrada

                if (esEntradaNueva) {
                    if (conversacion.eliminado_en) {
                        const { SolicitudEliminacion, EventoEliminacion } = this.modelos
                        const solicitud = await SolicitudEliminacion.findOne({
                            where: { conversacion_id: conversacion.id, estado: 'ejecutada' },
                            order: [['id', 'DESC']],
                            transaction: transaccion,
                        })
                        await conversacion.update(
                            { eliminado_en: null, estado: 'humano', usuario_id: null },
                            { transaction: transaccion },
                        )
                        if (solicitud) {
                            await solicitud.update(
                                { estado: 'restaurada' },
                                { transaction: transaccion },
                            )
                            await EventoEliminacion.create(
                                {
                                    solicitud_id: solicitud.id,
                                    usuario_id: null,
                                    accion: 'reactivada',
                                    motivo: 'El candidato envio un mensaje nuevo. Se reactiva para atencion humana.',
                                },
                                { transaction: transaccion },
                            )
                        }
                    }
                    entrada = await Mensaje.create(
                        {
                            conversacion_id: conversacion.id,
                            id_meta: idMeta,
                            direccion: 'entrante',
                            contenido: texto,
                            procesamiento: 'recibido',
                            fecha_meta: fecha,
                        },
                        { transaction: transaccion },
                    )
                }

                let salida = await Mensaje.findOne({
                    where: { mensaje_origen_id: entrada.id },
                    transaction: transaccion,
                })

                // Un reintento no debe consumir otra vez la respuesta del candidato
                // ni adelantar el paso del flujo. Recuperar el texto ya preparado.
                if (!esEntradaNueva) {
                    return {
                        idRespuesta: salida ? String(salida.id) : null,
                        textoRespuesta: salida?.contenido,
                    }
                }

                if (conversacion.estado !== 'bot') {
                    return { idRespuesta: null }
                }

                const resultado = resolverRespuesta
                    ? await resolverRespuesta({ conversacion, contacto, transaccion })
                    : { texto: respuesta }

                if (resultado?.derivarHumano) {
                    await conversacion.update(
                        { estado: 'humano', usuario_id: null },
                        { transaction: transaccion },
                    )
                }

                if (conversacion.estado === 'humano') {
                    await this.modelos.EventoAtencion.create(
                        { conversacion_id: conversacion.id, accion: 'solicitud' },
                        { transaction: transaccion },
                    )
                }

                if (!resultado?.texto) {
                    return { idRespuesta: null }
                }

                if (!salida) {
                    salida = await Mensaje.create(
                        {
                            conversacion_id: conversacion.id,
                            mensaje_origen_id: entrada.id,
                            direccion: 'saliente',
                            contenido: resultado.texto,
                            es_acuse_derivacion: Boolean(resultado.esAcuseDerivacion),
                            procesamiento: 'pendiente',
                        },
                        { transaction: transaccion },
                    )
                }

                return { idRespuesta: String(salida.id), textoRespuesta: salida.contenido }
            })
            .catch((error) => {
                if (error.entradaEliminada) {
                    return { idRespuesta: null }
                }
                throw error
            })
    }

    async reservarRespuesta(idRespuesta) {
        const { Conversacion, Mensaje } = this.modelos
        const referencia = await Mensaje.findByPk(idRespuesta)

        if (!referencia) {
            return false
        }

        return this.conexion.transaction(async (transaccion) => {
            // Mantener el orden conversacion -> mensaje para evitar bloqueos cruzados.
            const conversacion = await Conversacion.findByPk(referencia.conversacion_id, {
                transaction: transaccion,
                lock: transaccion.LOCK.UPDATE,
            })
            const mensaje = await Mensaje.findByPk(idRespuesta, {
                transaction: transaccion,
                lock: transaccion.LOCK.UPDATE,
            })

            if (
                !mensaje ||
                !(
                    conversacion?.estado === 'bot' ||
                    (conversacion?.estado === 'humano' && mensaje?.es_acuse_derivacion)
                ) ||
                mensaje.direccion !== 'saliente' ||
                mensaje.id_meta ||
                !['pendiente', 'fallido'].includes(mensaje.procesamiento)
            ) {
                return false
            }

            await mensaje.update(
                {
                    procesamiento: 'enviando',
                    intentos: mensaje.intentos + 1,
                },
                { transaction: transaccion },
            )

            return true
        })
    }

    async aplicarEstado(mensaje, estado, codigoError, transaccion) {
        if (PRIORIDAD_ESTADO.indexOf(estado) >= PRIORIDAD_ESTADO.indexOf(mensaje.estado_entrega)) {
            await mensaje.update(
                { estado_entrega: estado, codigo_error: codigoError },
                {
                    transaction: transaccion,
                },
            )
        }
    }

    async confirmarEnvio(idRespuesta, resultado) {
        const { Conversacion, Mensaje, EventoEntrega } = this.modelos

        await this.conexion.transaction(async (transaccion) => {
            const mensaje = await Mensaje.findByPk(idRespuesta, {
                transaction: transaccion,
                lock: transaccion.LOCK.UPDATE,
            })

            if (!mensaje || mensaje.procesamiento !== 'enviando') {
                return
            }

            await mensaje.update(
                {
                    id_meta: resultado.id || null,
                    procesamiento: resultado.simulado ? 'simulado' : 'aceptado',
                    codigo_error: null,
                },
                { transaction: transaccion },
            )

            let demostracion = false
            if (mensaje.usuario_id && resultado.simulado) {
                const conversacion = await Conversacion.findByPk(mensaje.conversacion_id, {
                    transaction: transaccion,
                })
                const contacto = await this.modelos.Contacto.findByPk(conversacion.contacto_id, {
                    transaction: transaccion,
                })
                demostracion = esTelefonoDemo(contacto.telefono)
            }
            // La unica excepcion a la aceptacion real son los contactos ficticios DEMO, identificados en el panel.
            if (mensaje.usuario_id && ((resultado.id && !resultado.simulado) || demostracion)) {
                const solicitud = await this.modelos.EventoAtencion.findOne({
                    where: { conversacion_id: mensaje.conversacion_id, accion: 'solicitud' },
                    order: [['id', 'DESC']],
                    transaction: transaccion,
                })
                const primera = solicitud
                    ? await this.modelos.EventoAtencion.findOne({
                          where: {
                              conversacion_id: mensaje.conversacion_id,
                              primera_respuesta_segundos: { [Op.ne]: null },
                              id: { [Op.gt]: solicitud.id },
                          },
                          transaction: transaccion,
                      })
                    : null
                await this.modelos.EventoAtencion.create(
                    {
                        conversacion_id: mensaje.conversacion_id,
                        usuario_id: mensaje.usuario_id,
                        mensaje_id: mensaje.id,
                        accion: 'respuesta',
                        primera_respuesta_segundos:
                            solicitud && !primera
                                ? Math.max(0, (Date.now() - solicitud.creado_en.getTime()) / 1000)
                                : null,
                    },
                    { transaction: transaccion },
                )
            }

            if (resultado.id) {
                const conversacion = await Conversacion.findByPk(mensaje.conversacion_id, {
                    transaction: transaccion,
                })
                const evento = await EventoEntrega.findOne({
                    where: {
                        id_meta: resultado.id,
                        numero_empresa_id: conversacion.numero_empresa_id,
                    },
                    order: [
                        [
                            literal("FIELD(estado, 'enviado', 'fallido', 'entregado', 'leido')"),
                            'DESC',
                        ],
                        ['fecha_meta', 'DESC'],
                    ],
                    transaction: transaccion,
                })

                if (evento) {
                    await this.aplicarEstado(
                        mensaje,
                        evento.estado,
                        evento.codigo_error,
                        transaccion,
                    )
                }
            }
        })
    }

    async registrarFallo(idRespuesta, error) {
        const rechazoConfirmado = Number.isInteger(error.estadoHttp) && error.estadoHttp < 500

        await this.modelos.Mensaje.update(
            {
                procesamiento: rechazoConfirmado ? 'fallido' : 'incierto',
                codigo_error: error.codigoMeta ?? null,
            },
            { where: { id: idRespuesta, procesamiento: 'enviando' } },
        )
    }

    async guardarEstado({ idNumeroEmpresa, idMeta, estado, fecha, codigoError = null }) {
        if (!PRIORIDAD_ESTADO.includes(estado)) {
            return
        }

        const { Conversacion, Mensaje, EventoEntrega, HuellaMensajeEliminado } = this.modelos

        await this.conexion.transaction(async (transaccion) => {
            const eliminada = await HuellaMensajeEliminado.findByPk(
                crearHuellaMensaje(idNumeroEmpresa, idMeta),
                {
                    transaction: transaccion,
                    lock: transaccion.LOCK.UPDATE,
                },
            )
            if (eliminada) {
                return
            }
            await EventoEntrega.upsert(
                {
                    numero_empresa_id: idNumeroEmpresa,
                    id_meta: idMeta,
                    estado,
                    fecha_meta: fecha,
                    codigo_error: codigoError,
                },
                { transaction: transaccion },
            )
            const mensaje = await Mensaje.findOne({
                where: { id_meta: idMeta, direccion: 'saliente' },
                transaction: transaccion,
                lock: transaccion.LOCK.UPDATE,
            })

            if (!mensaje) {
                return
            }

            const conversacion = await Conversacion.findByPk(mensaje.conversacion_id, {
                transaction: transaccion,
            })

            if (conversacion.numero_empresa_id === idNumeroEmpresa) {
                await this.aplicarEstado(mensaje, estado, codigoError, transaccion)
            }
        })
    }
}

export default HistorialService
