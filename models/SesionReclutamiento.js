import { DataTypes } from 'sequelize'
import db from '../config/db.js'

export function definirSesionReclutamiento(conexion) {
    return conexion.define(
        'sesiones_reclutamiento',
        {
            conversacion_id: { type: DataTypes.BIGINT.UNSIGNED, primaryKey: true },
            paso: { type: DataTypes.STRING(40), allowNull: false, defaultValue: 'M00' },
            vacante_id: { type: DataTypes.BIGINT.UNSIGNED, allowNull: true },
            datos: { type: DataTypes.JSON, allowNull: true },
            consentimiento_en: { type: DataTypes.DATE(3), allowNull: true },
        },
        { timestamps: true, createdAt: 'creado_en', updatedAt: 'actualizado_en' },
    )
}

const SesionReclutamiento = definirSesionReclutamiento(db)
export default SesionReclutamiento
