import db from '../config/db.js'
import Conversacion from '../models/Conversacion.js'
import Contacto from '../models/Contacto.js'
import Mensaje from '../models/Mensaje.js'
import Usuario from '../models/Usuario.js'
import SolicitudEliminacion from '../models/SolicitudEliminacion.js'
import EventoEliminacion from '../models/EventoEliminacion.js'
import EliminacionService from '../services/EliminacionService.js'
import { leerConfiguracion } from '../config/entorno.js'
import { errorHttp, validarId } from '../helpers/erroresHttp.js'

const responderError = (res, error) => {
    if (error.publico && [400, 403, 404, 409].includes(error.status)) {
        return res.status(error.status).json({ msg: error.message })
    }
    console.error('No se pudo gestionar la solicitud de eliminación.')
    return res
        .status(500)
        .json({ msg: 'No se pudo gestionar la solicitud. Actualiza antes de reintentar' })
}

export const listarSolicitudes = async (req, res) => {
    try {
        const { estado = 'pendiente' } = req.query
        const pagina = Number(req.query.pagina || 1)
        if (
            !['todas', 'pendiente', 'ejecutada', 'rechazada', 'restaurada'].includes(estado) ||
            !Number.isInteger(pagina) ||
            pagina < 1 ||
            pagina > 10000
        ) {
            return res.status(400).json({ msg: 'Filtro de solicitudes inválido' })
        }
        const configuracion = leerConfiguracion()
        const resultado = await SolicitudEliminacion.findAndCountAll({
            where: {
                numero_empresa_id: configuracion.idNumeroTelefono || '',
                ...(estado === 'todas' ? {} : { estado }),
            },
            include: [
                { model: Usuario, as: 'solicitante', attributes: ['id', 'nombre'] },
                {
                    model: Conversacion,
                    as: 'conversacion',
                    required: false,
                    attributes: ['id', 'eliminado_en'],
                    include: [
                        { model: Contacto, as: 'contacto', attributes: ['nombre', 'telefono'] },
                    ],
                },
                {
                    model: EventoEliminacion,
                    as: 'eventos',
                    separate: true,
                    order: [['id', 'ASC']],
                    include: [{ model: Usuario, as: 'actor', attributes: ['id', 'nombre'] }],
                },
            ],
            order: [['id', 'DESC']],
            limit: 20,
            offset: (pagina - 1) * 20,
            distinct: true,
        })
        return res.json({
            solicitudes: resultado.rows.map((solicitud) => ({
                id: String(solicitud.id),
                motivo: solicitud.motivo,
                estado: solicitud.estado,
                tipo: solicitud.tipo,
                fecha: solicitud.creado_en,
                solicitante: solicitud.solicitante.nombre,
                conversacion: {
                    id: solicitud.conversacion_id ? String(solicitud.conversacion_id) : null,
                    nombre:
                        solicitud.conversacion?.contacto?.nombre ||
                        solicitud.conversacion?.contacto?.telefono ||
                        'Conversacion eliminada',
                    telefono: solicitud.conversacion?.contacto?.telefono || '',
                    eliminada:
                        !solicitud.conversacion || Boolean(solicitud.conversacion.eliminado_en),
                },
                eventos: solicitud.eventos.map((evento) => ({
                    id: String(evento.id),
                    accion: evento.accion,
                    motivo: evento.motivo,
                    actor: evento.actor?.nombre || 'Sistema',
                    fecha: evento.creado_en,
                })),
            })),
            total: resultado.count,
            hayMas: pagina * 20 < resultado.count,
        })
    } catch (error) {
        return responderError(res, error)
    }
}

export const solicitarEliminacion = async (req, res) => {
    try {
        if (req.usuario.rol !== 'admin') {
            return res
                .status(403)
                .json({ msg: 'Solo un administrador puede autorizar una solicitud' })
        }
        const { conversacionId, motivo, tipo } = req.body || {}
        if (tipo !== 'definitiva') {
            return res.status(400).json({
                msg: 'Actualiza el panel y autoriza expresamente la eliminacion definitiva',
            })
        }
        validarId(conversacionId)
        if (typeof motivo !== 'string' || motivo.trim().length < 5 || motivo.trim().length > 1000) {
            return res.status(400).json({ msg: 'Indica un motivo de entre 5 y 1000 caracteres' })
        }
        const configuracion = leerConfiguracion()
        const solicitud = await db.transaction(async (transaccion) => {
            const conversacion = await Conversacion.findOne({
                where: {
                    id: conversacionId,
                    numero_empresa_id: configuracion.idNumeroTelefono || '',
                },
                transaction: transaccion,
                lock: transaccion.LOCK.UPDATE,
            })
            if (!conversacion) {
                throw errorHttp(404, 'Conversación no encontrada')
            }
            const pendiente = await SolicitudEliminacion.findOne({
                where: { conversacion_id: conversacionId, estado: 'pendiente', tipo: 'definitiva' },
                transaction: transaccion,
            })
            if (pendiente) {
                throw errorHttp(409, 'Esta conversación ya tiene una solicitud pendiente')
            }
            const nueva = await SolicitudEliminacion.create(
                {
                    conversacion_id: conversacionId,
                    numero_empresa_id: configuracion.idNumeroTelefono || '',
                    tipo: 'definitiva',
                    solicitante_id: req.usuario.id,
                    motivo: motivo.trim(),
                },
                { transaction: transaccion },
            )
            await EventoEliminacion.create(
                {
                    solicitud_id: nueva.id,
                    usuario_id: req.usuario.id,
                    accion: 'solicitada',
                    motivo: motivo.trim(),
                },
                { transaction: transaccion },
            )
            return nueva
        })
        return res.status(201).json({
            id: String(solicitud.id),
            msg: 'Solicitud autorizada y enviada al programador',
        })
    } catch (error) {
        return responderError(res, error)
    }
}

export const resolverSolicitud = async (req, res) => {
    try {
        if (req.usuario.rol !== 'programador') {
            return res.status(403).json({ msg: 'Solo el programador puede ejecutar o rechazar' })
        }
        const { id } = req.params
        const { accion, motivo, confirmacion } = req.body || {}
        validarId(id)
        if (
            !['eliminar', 'rechazar'].includes(accion) ||
            typeof motivo !== 'string' ||
            motivo.trim().length < 5 ||
            motivo.trim().length > 1000
        ) {
            return res.status(400).json({
                msg: 'Selecciona una acción e indica un motivo de entre 5 y 1000 caracteres',
            })
        }
        if (accion === 'eliminar' && confirmacion !== 'ELIMINAR') {
            return res
                .status(400)
                .json({ msg: 'Escribe ELIMINAR para confirmar el borrado definitivo' })
        }
        const configuracion = leerConfiguracion()
        const referencia = await SolicitudEliminacion.findByPk(id)
        if (
            !referencia ||
            referencia.numero_empresa_id !== (configuracion.idNumeroTelefono || '')
        ) {
            return res.status(404).json({ msg: 'Solicitud no encontrada' })
        }
        const datosConversacion = referencia.conversacion_id
            ? await Conversacion.findByPk(referencia.conversacion_id)
            : null
        if (!datosConversacion) {
            return res
                .status(409)
                .json({ msg: 'Esta conversación ya fue eliminada definitivamente' })
        }
        await db.transaction(async (transaccion) => {
            // El webhook bloquea contacto -> conversacion. Conservar el mismo orden.
            await Contacto.findByPk(datosConversacion.contacto_id, {
                transaction: transaccion,
                lock: transaccion.LOCK.UPDATE,
            })
            const conversacion = await Conversacion.findOne({
                where: {
                    id: referencia.conversacion_id,
                    numero_empresa_id: configuracion.idNumeroTelefono || '',
                },
                transaction: transaccion,
                lock: transaccion.LOCK.UPDATE,
            })
            if (!conversacion) {
                throw errorHttp(409, 'La conversación ya no está disponible')
            }
            const solicitud = await SolicitudEliminacion.findByPk(id, {
                transaction: transaccion,
                lock: transaccion.LOCK.UPDATE,
            })
            if (solicitud.estado !== 'pendiente') {
                throw errorHttp(409, 'La solicitud ya cambió de estado. Actualiza la lista')
            }
            if (accion === 'eliminar' && solicitud.tipo !== 'definitiva') {
                throw errorHttp(
                    409,
                    'La autorización anterior era recuperable. Solicita una nueva autorización definitiva al administrador',
                )
            }
            if (accion === 'eliminar') {
                const enviando = await Mensaje.findOne({
                    where: { conversacion_id: conversacion.id, procesamiento: 'enviando' },
                    transaction: transaccion,
                })
                if (enviando) {
                    throw errorHttp(
                        409,
                        'Hay un envío en curso. Espera a que termine antes de eliminar',
                    )
                }
            }
            await solicitud.update(
                { estado: accion === 'eliminar' ? 'ejecutada' : 'rechazada' },
                { transaction: transaccion },
            )
            await EventoEliminacion.create(
                {
                    solicitud_id: id,
                    usuario_id: req.usuario.id,
                    accion: accion === 'eliminar' ? 'eliminada' : 'rechazada',
                    motivo: motivo.trim(),
                },
                { transaction: transaccion },
            )
            if (accion === 'eliminar') {
                await new EliminacionService().eliminar(
                    conversacion,
                    transaccion,
                    req.usuario.id,
                    id,
                )
            }
        })
        return res.json({
            msg:
                accion === 'eliminar'
                    ? 'Conversación y datos asociados eliminados definitivamente'
                    : 'Solicitud rechazada',
        })
    } catch (error) {
        return responderError(res, error)
    }
}
