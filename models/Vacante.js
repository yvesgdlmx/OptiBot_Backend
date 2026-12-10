import { DataTypes } from 'sequelize'
import db from '../config/db.js'

export function definirVacante(conexion) {
    return conexion.define(
        'vacantes',
        {
            id: { type: DataTypes.BIGINT.UNSIGNED, primaryKey: true, autoIncrement: true },
            clave: { type: DataTypes.STRING(40), allowNull: false, unique: true },
            nombre: { type: DataTypes.STRING(120), allowNull: false },
            activa: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
        },
        { timestamps: true, createdAt: 'creado_en', updatedAt: 'actualizado_en' },
    )
}

const Vacante = definirVacante(db)
export default Vacante
