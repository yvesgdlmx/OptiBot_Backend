import { DataTypes } from 'sequelize'
import db from '../config/db.js'

export function definirConversacion(conexion) {
    return conexion.define(
        'conversaciones',
        {
            id: { type: DataTypes.BIGINT.UNSIGNED, primaryKey: true, autoIncrement: true },
            contacto_id: { type: DataTypes.BIGINT.UNSIGNED, allowNull: false },
            numero_empresa_id: { type: DataTypes.STRING(64), allowNull: false },
            estado: {
                type: DataTypes.ENUM('bot', 'humano', 'cerrada'),
                allowNull: false,
                defaultValue: 'bot',
            },
            ultimo_mensaje_en: { type: DataTypes.DATE(3), allowNull: false },
            usuario_id: { type: DataTypes.BIGINT.UNSIGNED, allowNull: true },
            nota: { type: DataTypes.TEXT, allowNull: true },
            eliminado_en: { type: DataTypes.DATE(3), allowNull: true },
        },
        {
            timestamps: true,
            createdAt: 'creado_en',
            updatedAt: 'actualizado_en',
            indexes: [{ unique: true, fields: ['contacto_id', 'numero_empresa_id'] }],
        },
    )
}

const Conversacion = definirConversacion(db)

export default Conversacion
