import { DataTypes } from 'sequelize'
import db from '../config/db.js'

export function definirPostulacion(conexion) {
    return conexion.define(
        'postulaciones',
        {
            id: { type: DataTypes.BIGINT.UNSIGNED, primaryKey: true, autoIncrement: true },
            registro_id: { type: DataTypes.CHAR(36), allowNull: false, unique: true },
            contacto_id: { type: DataTypes.BIGINT.UNSIGNED, allowNull: false },
            conversacion_id: { type: DataTypes.BIGINT.UNSIGNED, allowNull: false },
            vacante_id: { type: DataTypes.BIGINT.UNSIGNED, allowNull: false },
            nombre: { type: DataTypes.STRING(150), allowNull: false },
            ciudad: { type: DataTypes.STRING(120), allowNull: false },
            experiencia: { type: DataTypes.TEXT, allowNull: false },
            disponibilidad: { type: DataTypes.STRING(500), allowNull: false },
            consentimiento_en: { type: DataTypes.DATE(3), allowNull: false },
            estado: {
                type: DataTypes.STRING(40),
                allowNull: false,
                defaultValue: 'pendiente_revision',
            },
        },
        { timestamps: true, createdAt: 'creado_en', updatedAt: 'actualizado_en' },
    )
}

const Postulacion = definirPostulacion(db)
export default Postulacion
