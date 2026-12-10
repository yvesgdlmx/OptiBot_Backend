import db from '../config/db.js'
import Contacto, { definirContacto } from './Contacto.js'
import Conversacion, { definirConversacion } from './Conversacion.js'
import Mensaje, { definirMensaje } from './Mensaje.js'
import EventoEntrega, { definirEventoEntrega } from './EventoEntrega.js'
import Vacante, { definirVacante } from './Vacante.js'
import SesionReclutamiento, { definirSesionReclutamiento } from './SesionReclutamiento.js'
import Postulacion, { definirPostulacion } from './Postulacion.js'
import Usuario, { definirUsuario } from './Usuario.js'
import SesionUsuario, { definirSesionUsuario } from './SesionUsuario.js'
import LecturaConversacion, { definirLecturaConversacion } from './LecturaConversacion.js'
import SolicitudEliminacion, { definirSolicitudEliminacion } from './SolicitudEliminacion.js'
import EventoEliminacion, { definirEventoEliminacion } from './EventoEliminacion.js'
import HuellaMensajeEliminado, { definirHuellaMensajeEliminado } from './HuellaMensajeEliminado.js'
import EventoAtencion, { definirEventoAtencion } from './EventoAtencion.js'
import ConfiguracionFlujo, { definirConfiguracionFlujo } from './ConfiguracionFlujo.js'

function asociarModelos(modelos) {
    const { Contacto, Conversacion, Mensaje, Vacante, SesionReclutamiento, Postulacion } = modelos
    const { Usuario, SesionUsuario } = modelos
    const { SolicitudEliminacion, EventoEliminacion } = modelos
    modelos.EventoAtencion.belongsTo(Conversacion, {
        foreignKey: 'conversacion_id',
        as: 'conversacion',
        onDelete: 'CASCADE',
    })
    modelos.EventoAtencion.belongsTo(Mensaje, {
        foreignKey: 'mensaje_id',
        as: 'mensaje',
        onDelete: 'CASCADE',
    })
    modelos.EventoAtencion.belongsTo(Usuario, { foreignKey: 'usuario_id', as: 'actor' })
    SolicitudEliminacion.belongsTo(Conversacion, {
        foreignKey: 'conversacion_id',
        as: 'conversacion',
    })
    SolicitudEliminacion.belongsTo(Usuario, { foreignKey: 'solicitante_id', as: 'solicitante' })
    SolicitudEliminacion.hasMany(EventoEliminacion, { foreignKey: 'solicitud_id', as: 'eventos' })
    EventoEliminacion.belongsTo(Usuario, { foreignKey: 'usuario_id', as: 'actor' })
    SesionUsuario.belongsTo(Usuario, { foreignKey: 'usuario_id', as: 'usuario' })
    Conversacion.belongsTo(Usuario, { foreignKey: 'usuario_id', as: 'responsable' })
    Mensaje.belongsTo(Usuario, { foreignKey: 'usuario_id', as: 'autor' })

    Contacto.hasMany(Conversacion, { foreignKey: 'contacto_id', as: 'conversaciones' })
    Conversacion.belongsTo(Contacto, { foreignKey: 'contacto_id', as: 'contacto' })
    Conversacion.hasMany(Mensaje, { foreignKey: 'conversacion_id', as: 'mensajes' })
    Mensaje.belongsTo(Conversacion, { foreignKey: 'conversacion_id', as: 'conversacion' })
    Mensaje.hasOne(Mensaje, { foreignKey: 'mensaje_origen_id', as: 'respuesta' })
    Mensaje.belongsTo(Mensaje, { foreignKey: 'mensaje_origen_id', as: 'origen' })
    Conversacion.hasOne(SesionReclutamiento, { foreignKey: 'conversacion_id', as: 'sesion' })
    SesionReclutamiento.belongsTo(Conversacion, {
        foreignKey: 'conversacion_id',
        as: 'conversacion',
    })
    SesionReclutamiento.belongsTo(Vacante, { foreignKey: 'vacante_id', as: 'vacante' })
    Contacto.hasMany(Postulacion, { foreignKey: 'contacto_id', as: 'postulaciones' })
    Postulacion.belongsTo(Contacto, { foreignKey: 'contacto_id', as: 'contacto' })
    Conversacion.hasMany(Postulacion, { foreignKey: 'conversacion_id', as: 'postulaciones' })
    Postulacion.belongsTo(Conversacion, { foreignKey: 'conversacion_id', as: 'conversacion' })
    Vacante.hasMany(Postulacion, { foreignKey: 'vacante_id', as: 'postulaciones' })
    Postulacion.belongsTo(Vacante, { foreignKey: 'vacante_id', as: 'vacante' })

    return modelos
}

export function crearModelos(conexion) {
    return asociarModelos({
        Contacto: definirContacto(conexion),
        Conversacion: definirConversacion(conexion),
        Mensaje: definirMensaje(conexion),
        EventoEntrega: definirEventoEntrega(conexion),
        Vacante: definirVacante(conexion),
        SesionReclutamiento: definirSesionReclutamiento(conexion),
        Postulacion: definirPostulacion(conexion),
        Usuario: definirUsuario(conexion),
        SesionUsuario: definirSesionUsuario(conexion),
        LecturaConversacion: definirLecturaConversacion(conexion),
        SolicitudEliminacion: definirSolicitudEliminacion(conexion),
        EventoEliminacion: definirEventoEliminacion(conexion),
        HuellaMensajeEliminado: definirHuellaMensajeEliminado(conexion),
        EventoAtencion: definirEventoAtencion(conexion),
        ConfiguracionFlujo: definirConfiguracionFlujo(conexion),
    })
}

const modelos = asociarModelos({
    Contacto,
    Conversacion,
    Mensaje,
    EventoEntrega,
    Vacante,
    SesionReclutamiento,
    Postulacion,
    Usuario,
    SesionUsuario,
    LecturaConversacion,
    SolicitudEliminacion,
    EventoEliminacion,
    HuellaMensajeEliminado,
    EventoAtencion,
    ConfiguracionFlujo,
})

export {
    db,
    Contacto,
    Conversacion,
    Mensaje,
    EventoEntrega,
    Vacante,
    SesionReclutamiento,
    Postulacion,
}
export default modelos
