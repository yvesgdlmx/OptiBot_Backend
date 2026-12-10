import { Op } from 'sequelize'
import modelos from '../models/Index.js'
import { crearHuellaMensaje } from '../helpers/huellaMensaje.js'

class EliminacionService {
    async eliminar(conversacion, transaccion, usuarioId, solicitudId) {
        const {
            Mensaje,
            EventoEntrega,
            HuellaMensajeEliminado,
            LecturaConversacion,
            SesionReclutamiento,
            Postulacion,
            Conversacion,
            Contacto,
            SolicitudEliminacion,
            EventoEliminacion,
        } = modelos
        const opciones = { transaction: transaccion }
        const mensajes = await Mensaje.findAll({
            where: { conversacion_id: conversacion.id },
            attributes: ['id_meta'],
            ...opciones,
        })
        const idsMeta = mensajes.map((mensaje) => mensaje.id_meta).filter(Boolean)
        if (idsMeta.length) {
            await HuellaMensajeEliminado.bulkCreate(
                idsMeta
                    .map((idMeta) => ({
                        huella: crearHuellaMensaje(conversacion.numero_empresa_id, idMeta),
                    }))
                    .sort((a, b) => a.huella.localeCompare(b.huella)),
                { ...opciones, ignoreDuplicates: true },
            )
            await EventoEntrega.destroy({
                where: {
                    numero_empresa_id: conversacion.numero_empresa_id,
                    id_meta: { [Op.in]: idsMeta },
                },
                ...opciones,
            })
        }
        const condicion = { conversacion_id: conversacion.id }
        await LecturaConversacion.destroy({ where: condicion, ...opciones })
        await SesionReclutamiento.destroy({ where: condicion, ...opciones })
        await Postulacion.destroy({ where: condicion, ...opciones })
        // Quitar las referencias entre mensajes antes del DELETE fisico.
        await Mensaje.update({ mensaje_origen_id: null }, { where: condicion, ...opciones })
        await Mensaje.destroy({ where: condicion, ...opciones })

        const solicitudes = await SolicitudEliminacion.findAll({ where: condicion, ...opciones })
        const idsSolicitudes = solicitudes.map((solicitud) => solicitud.id)
        const textoAuditoria = 'Contenido retirado con la eliminacion definitiva de la conversacion'
        await SolicitudEliminacion.update(
            { motivo: textoAuditoria },
            { where: condicion, ...opciones },
        )
        await EventoEliminacion.update(
            { motivo: textoAuditoria },
            {
                where: { solicitud_id: { [Op.in]: idsSolicitudes } },
                ...opciones,
            },
        )
        for (const solicitud of solicitudes) {
            if (solicitud.estado === 'pendiente' && String(solicitud.id) !== solicitudId) {
                await solicitud.update({ estado: 'rechazada' }, opciones)
                await EventoEliminacion.create(
                    {
                        solicitud_id: solicitud.id,
                        usuario_id: usuarioId,
                        accion: 'rechazada',
                        motivo: 'Solicitud cerrada por eliminacion definitiva autorizada',
                    },
                    opciones,
                )
            }
        }
        await conversacion.destroy(opciones)
        const restantes = await Conversacion.count({
            where: { contacto_id: conversacion.contacto_id },
            ...opciones,
        })
        if (!restantes) {
            await Contacto.destroy({ where: { id: conversacion.contacto_id }, ...opciones })
        }
    }
}

export default EliminacionService
