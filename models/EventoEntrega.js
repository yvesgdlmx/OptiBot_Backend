import { DataTypes } from 'sequelize'
import db from '../config/db.js'

export function definirEventoEntrega(conexion) {
    return conexion.define(
        'eventos_entrega',
        {
            id: { type: DataTypes.BIGINT.UNSIGNED, primaryKey: true, autoIncrement: true },
            numero_empresa_id: { type: DataTypes.STRING(64), allowNull: false },
            id_meta: { type: DataTypes.STRING(255), allowNull: false },
            estado: {
                type: DataTypes.ENUM('enviado', 'fallido', 'entregado', 'leido'),
                allowNull: false,
            },
            fecha_meta: { type: DataTypes.DATE(3), allowNull: false },
            codigo_error: { type: DataTypes.INTEGER, allowNull: true },
        },
        {
            timestamps: true,
            createdAt: 'creado_en',
            updatedAt: false,
            indexes: [
                { unique: true, fields: ['numero_empresa_id', 'id_meta', 'estado', 'fecha_meta'] },
            ],
        },
    )
}

const EventoEntrega = definirEventoEntrega(db)

export default EventoEntrega
