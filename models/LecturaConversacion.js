import { DataTypes } from 'sequelize'
import db from '../config/db.js'

export function definirLecturaConversacion(conexion) {
    return conexion.define(
        'lecturas_conversacion',
        {
            usuario_id: { type: DataTypes.BIGINT.UNSIGNED, primaryKey: true },
            conversacion_id: { type: DataTypes.BIGINT.UNSIGNED, primaryKey: true },
            ultimo_mensaje_id: {
                type: DataTypes.BIGINT.UNSIGNED,
                allowNull: false,
                defaultValue: 0,
            },
        },
        { timestamps: true, createdAt: false, updatedAt: 'actualizado_en' },
    )
}

const LecturaConversacion = definirLecturaConversacion(db)
export default LecturaConversacion
