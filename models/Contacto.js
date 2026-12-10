import { DataTypes } from 'sequelize'
import db from '../config/db.js'

export function definirContacto(conexion) {
    return conexion.define(
        'contactos',
        {
            id: { type: DataTypes.BIGINT.UNSIGNED, primaryKey: true, autoIncrement: true },
            telefono: { type: DataTypes.STRING(15), allowNull: false, unique: true },
            nombre: { type: DataTypes.STRING(255), allowNull: true },
        },
        {
            timestamps: true,
            createdAt: 'creado_en',
            updatedAt: 'actualizado_en',
        },
    )
}

const Contacto = definirContacto(db)

export default Contacto
