import { DataTypes } from 'sequelize'
import db from '../config/db.js'

export function definirEventoEliminacion(conexion) {
    return conexion.define(
        'eventos_eliminacion',
        {
            id: { type: DataTypes.BIGINT.UNSIGNED, primaryKey: true, autoIncrement: true },
            solicitud_id: { type: DataTypes.BIGINT.UNSIGNED, allowNull: false },
            usuario_id: { type: DataTypes.BIGINT.UNSIGNED, allowNull: true },
            accion: {
                type: DataTypes.ENUM(
                    'solicitada',
                    'eliminada',
                    'rechazada',
                    'restaurada',
                    'reactivada',
                ),
                allowNull: false,
            },
            motivo: { type: DataTypes.STRING(1000), allowNull: false },
        },
        { timestamps: true, createdAt: 'creado_en', updatedAt: false },
    )
}

const EventoEliminacion = definirEventoEliminacion(db)
export default EventoEliminacion
