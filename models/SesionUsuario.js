import { DataTypes } from 'sequelize'
import db from '../config/db.js'

export function definirSesionUsuario(conexion) {
    return conexion.define(
        'sesiones_usuario',
        {
            token_hash: { type: DataTypes.CHAR(64), primaryKey: true },
            usuario_id: { type: DataTypes.BIGINT.UNSIGNED, allowNull: false },
            expira_en: { type: DataTypes.DATE(3), allowNull: false },
        },
        { timestamps: true, createdAt: 'creado_en', updatedAt: false },
    )
}

const SesionUsuario = definirSesionUsuario(db)
export default SesionUsuario
