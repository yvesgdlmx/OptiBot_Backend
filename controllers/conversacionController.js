import db from '../config/db.js'
import Conversacion from '../models/Conversacion.js'
import Mensaje from '../models/Mensaje.js'
import LecturaConversacion from '../models/LecturaConversacion.js'
import PanelService from '../services/PanelService.js'
import WhatsAppService from '../services/WhatsAppService.js'
import { leerConfiguracion } from '../config/entorno.js'
import { errorHttp, validarId } from '../helpers/erroresHttp.js'
import { condicionVisibilidadConversaciones } from '../helpers/accesoConversaciones.js'

// El servicio coordina las transacciones de atencion y el transporte de WhatsApp.
const obtenerServicioPanel = () => {
    const configuracion = leerConfiguracion()
    const cliente = new WhatsAppService(configuracion)

    return new PanelService({ configuracion, cliente })
}

const responderError = (res, error, mensaje) => {
    if (error.publico && [400, 403, 404, 409].includes(error.status)) {
        return res.status(error.status).json({ msg: error.message })
    }

    console.error(mensaje)
    return res.status(500).json({ msg: mensaje })
}

export const listarConversaciones = async (req, res) => {
    try {
        const { pagina, busqueda, estado } = req.query
        const { usuario } = req
        const servicio = obtenerServicioPanel()
        const conversaciones = await servicio.listar(usuario, { pagina, busqueda, estado })

        return res.json(conversaciones)
    } catch (error) {
        return responderError(res, error, 'No se pudieron obtener las conversaciones')
    }
}

export const obtenerConversacion = async (req, res) => {
    try {
        const { id } = req.params
        const { antes } = req.query
        validarId(id)

        const servicio = obtenerServicioPanel()
        const conversacion = await servicio.obtener(id, req.usuario, antes)

        return res.json(conversacion)
    } catch (error) {
        return responderError(res, error, 'No se pudo obtener la conversación')
    }
}

export const cambiarEstado = async (req, res) => {
    try {
        const { id } = req.params
        const { accion } = req.body || {}
        validarId(id)

        if (!['tomar', 'liberar', 'resolver', 'bot'].includes(accion)) {
            return res.status(400).json({ msg: 'Acción invalida' })
        }

        const servicio = obtenerServicioPanel()
        const conversacion = await servicio.cambiarEstado(id, req.usuario, accion)

        return res.json(conversacion)
    } catch (error) {
        return responderError(res, error, 'No se pudo cambiar la atención del chat')
    }
}

export const marcarLectura = async (req, res) => {
    try {
        const { id } = req.params
        const { hastaMensajeId } = req.body || {}
        const { usuario } = req
        const configuracion = leerConfiguracion()
        validarId(id)
        validarId(hastaMensajeId)

        const ultimoMensajeId = await db.transaction(async (transaccion) => {
            const conversacion = await Conversacion.findOne({
                where: {
                    id,
                    numero_empresa_id: configuracion.idNumeroTelefono || '',
                    eliminado_en: null,
                    ...condicionVisibilidadConversaciones(usuario),
                },
                transaction: transaccion,
                lock: transaccion.LOCK.UPDATE,
            })
            if (!conversacion) {
                throw errorHttp(404, 'Conversación no encontrada')
            }

            const mensaje = await Mensaje.findOne({
                where: { id: hastaMensajeId, conversacion_id: id },
                transaction: transaccion,
            })
            if (!mensaje) {
                throw errorHttp(400, 'El mensaje no pertenece a esta conversación')
            }

            const [lectura] = await LecturaConversacion.findOrCreate({
                where: { usuario_id: usuario.id, conversacion_id: id },
                defaults: { ultimo_mensaje_id: hastaMensajeId },
                transaction: transaccion,
            })
            // Una pestaña atrasada nunca puede retroceder la lectura de otra.
            if (BigInt(hastaMensajeId) > BigInt(lectura.ultimo_mensaje_id)) {
                await lectura.update(
                    { ultimo_mensaje_id: hastaMensajeId },
                    { transaction: transaccion },
                )
            }
            return String(lectura.ultimo_mensaje_id)
        })

        return res.json({ conversacionId: id, ultimoMensajeId })
    } catch (error) {
        return responderError(res, error, 'No se pudo guardar la lectura del chat')
    }
}

export const guardarNota = async (req, res) => {
    try {
        const { id } = req.params
        const { nota } = req.body || {}
        const { usuario } = req
        const configuracion = leerConfiguracion()
        validarId(id)

        if (typeof nota !== 'string' || nota.length > 2000) {
            return res.status(400).json({ msg: 'La nota debe tener como máximo 2000 caracteres' })
        }

        // Bloquear el chat para no guardar una nota sobre una asignacion que ya cambio.
        await db.transaction(async (transaccion) => {
            const conversacion = await Conversacion.findOne({
                where: {
                    id,
                    numero_empresa_id: configuracion.idNumeroTelefono || '',
                    eliminado_en: null,
                    ...condicionVisibilidadConversaciones(usuario),
                },
                transaction: transaccion,
                lock: transaccion.LOCK.UPDATE,
            })

            if (!conversacion) {
                throw errorHttp(404, 'Conversación no encontrada')
            }

            if (
                conversacion.usuario_id &&
                String(conversacion.usuario_id) !== usuario.id &&
                usuario.rol !== 'admin'
            ) {
                throw errorHttp(409, 'Otro reclutador está atendiendo esta conversación')
            }

            await conversacion.update({ nota }, { transaction: transaccion })
        })

        const servicio = obtenerServicioPanel()
        const conversacion = await servicio.obtener(id, usuario)

        return res.json(conversacion)
    } catch (error) {
        return responderError(res, error, 'No se pudo guardar la nota')
    }
}

export const enviarMensaje = async (req, res) => {
    try {
        const { id } = req.params
        const { texto, solicitudId } = req.body || {}
        validarId(id)

        if (typeof texto !== 'string' || !texto.trim() || texto.length > 4096) {
            return res.status(400).json({ msg: 'Escribe un mensaje de hasta 4096 caracteres' })
        }

        const servicio = obtenerServicioPanel()
        const resultado = await servicio.enviar(id, req.usuario, { texto, solicitudId })

        return res.json(resultado)
    } catch (error) {
        return responderError(res, error, 'No se pudo procesar el envío del mensaje')
    }
}
