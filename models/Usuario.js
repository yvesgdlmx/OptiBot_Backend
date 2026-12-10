import { DataTypes } from 'sequelize'
import db from '../config/db.js'
import { verificarPassword } from '../helpers/password.js'

export function definirUsuario(conexion) {
    const Usuario = conexion.define(
        'usuarios',
        {
            id: { type: DataTypes.BIGINT.UNSIGNED, primaryKey: true, autoIncrement: true },
            nombre: { type: DataTypes.STRING(120), allowNull: false },
            email: { type: DataTypes.STRING(254), allowNull: false, unique: true },
            password_hash: { type: DataTypes.STRING(255), allowNull: false },
            rol: {
                type: DataTypes.ENUM('admin', 'reclutador', 'programador'),
                allowNull: false,
                defaultValue: 'reclutador',
            },
            activo: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: true },
        },
        { timestamps: true, createdAt: 'creado_en', updatedAt: 'actualizado_en' },
    )

    Usuario.prototype.verificarPassword = function (password) {
        return verificarPassword(password, this.password_hash)
    }

    return Usuario
}

const Usuario = definirUsuario(db)
export default Usuario
