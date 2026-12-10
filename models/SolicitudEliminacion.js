import { DataTypes } from 'sequelize'
import db from '../config/db.js'

export function definirSolicitudEliminacion(conexion) {
    return conexion.define(
        'solicitudes_eliminacion',
        {
            id: { type: DataTypes.BIGINT.UNSIGNED, primaryKey: true, autoIncrement: true },
            conversacion_id: { type: DataTypes.BIGINT.UNSIGNED, allowNull: true },
            numero_empresa_id: { type: DataTypes.STRING(64), allowNull: false },
            tipo: {
                type: DataTypes.ENUM('recuperable', 'definitiva'),
                allowNull: false,
                defaultValue: 'definitiva',
            },
            solicitante_id: { type: DataTypes.BIGINT.UNSIGNED, allowNull: false },
            motivo: { type: DataTypes.STRING(1000), allowNull: false },
            estado: {
                type: DataTypes.ENUM('pendiente', 'ejecutada', 'rechazada', 'restaurada'),
                allowNull: false,
                defaultValue: 'pendiente',
            },
        },
        { timestamps: true, createdAt: 'creado_en', updatedAt: 'actualizado_en' },
    )
}

const SolicitudEliminacion = definirSolicitudEliminacion(db)
export default SolicitudEliminacion
