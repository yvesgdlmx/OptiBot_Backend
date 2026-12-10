import { DataTypes } from 'sequelize'
import db from '../config/db.js'

export function definirEventoAtencion(conexion) {
    return conexion.define(
        'eventos_atencion',
        {
            id: { type: DataTypes.BIGINT.UNSIGNED, primaryKey: true, autoIncrement: true },
            conversacion_id: { type: DataTypes.BIGINT.UNSIGNED, allowNull: false },
            usuario_id: { type: DataTypes.BIGINT.UNSIGNED, allowNull: true },
            mensaje_id: { type: DataTypes.BIGINT.UNSIGNED, allowNull: true, unique: true },
            accion: {
                type: DataTypes.ENUM(
                    'solicitud',
                    'tomar',
                    'liberar',
                    'resolver',
                    'bot',
                    'respuesta',
                ),
                allowNull: false,
            },
            primera_respuesta_segundos: { type: DataTypes.DECIMAL(14, 3), allowNull: true },
        },
        {
            timestamps: true,
            createdAt: 'creado_en',
            updatedAt: false,
            indexes: [
                { name: 'ix_atencion_fecha_usuario', fields: ['creado_en', 'usuario_id'] },
                { name: 'ix_atencion_conversacion', fields: ['conversacion_id', 'accion', 'id'] },
            ],
        },
    )
}

export default definirEventoAtencion(db)
