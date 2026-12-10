import { DataTypes } from 'sequelize'
import db from '../config/db.js'

export function definirConfiguracionFlujo(conexion) {
    return conexion.define(
        'configuraciones_flujo',
        {
            id: { type: DataTypes.INTEGER.UNSIGNED, primaryKey: true },
            revision: { type: DataTypes.INTEGER.UNSIGNED, allowNull: false, defaultValue: 0 },
            version: { type: DataTypes.INTEGER.UNSIGNED, allowNull: false, defaultValue: 0 },
            borrador: { type: DataTypes.JSON, allowNull: false },
            publicado: { type: DataTypes.JSON, allowNull: true },
            actualizado_por: { type: DataTypes.BIGINT.UNSIGNED, allowNull: true },
            publicado_por: { type: DataTypes.BIGINT.UNSIGNED, allowNull: true },
            publicado_en: { type: DataTypes.DATE(3), allowNull: true },
        },
        { timestamps: true, createdAt: 'creado_en', updatedAt: 'actualizado_en' },
    )
}

export default definirConfiguracionFlujo(db)
