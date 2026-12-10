import { Op, literal, where } from 'sequelize'

export function condicionResueltasPropias(usuario, alias = 'conversaciones') {
    return {
        estado: 'cerrada',
        [Op.and]: where(
            literal(`(SELECT evento.usuario_id FROM eventos_atencion AS evento
                WHERE evento.conversacion_id = ${alias}.id AND evento.accion = 'resolver'
                ORDER BY evento.id DESC LIMIT 1)`),
            usuario.id,
        ),
    }
}

export function condicionVisibilidadConversaciones(usuario, alias = 'conversaciones') {
    if (usuario.rol === 'admin') {
        return {}
    }
    return {
        [Op.or]: [
            { estado: 'humano', usuario_id: null },
            { estado: 'humano', usuario_id: usuario.id },
            { estado: 'bot' },
            condicionResueltasPropias(usuario, alias),
        ],
    }
}
