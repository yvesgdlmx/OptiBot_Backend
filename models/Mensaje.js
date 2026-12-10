import { DataTypes } from 'sequelize'
import db from '../config/db.js'

export function definirMensaje(conexion) {
    return conexion.define(
        'mensajes',
        {
            id: { type: DataTypes.BIGINT.UNSIGNED, primaryKey: true, autoIncrement: true },
            conversacion_id: { type: DataTypes.BIGINT.UNSIGNED, allowNull: false },
            id_meta: { type: DataTypes.STRING(255), allowNull: true, unique: true },
            mensaje_origen_id: { type: DataTypes.BIGINT.UNSIGNED, allowNull: true, unique: true },
            direccion: { type: DataTypes.ENUM('entrante', 'saliente'), allowNull: false },
            tipo: { type: DataTypes.STRING(32), allowNull: false, defaultValue: 'text' },
            contenido: { type: DataTypes.TEXT, allowNull: false },
            procesamiento: {
                type: DataTypes.ENUM(
                    'recibido',
                    'pendiente',
                    'enviando',
                    'aceptado',
                    'fallido',
                    'incierto',
                    'simulado',
                    'cancelado',
                ),
                allowNull: false,
            },
            estado_entrega: {
                type: DataTypes.ENUM('enviado', 'fallido', 'entregado', 'leido'),
                allowNull: true,
            },
            codigo_error: { type: DataTypes.INTEGER, allowNull: true },
            intentos: { type: DataTypes.INTEGER.UNSIGNED, allowNull: false, defaultValue: 0 },
            es_acuse_derivacion: { type: DataTypes.BOOLEAN, allowNull: false, defaultValue: false },
            fecha_meta: { type: DataTypes.DATE(3), allowNull: true },
            usuario_id: { type: DataTypes.BIGINT.UNSIGNED, allowNull: true },
            solicitud_id: { type: DataTypes.CHAR(36), allowNull: true, unique: true },
        },
        {
            timestamps: true,
            createdAt: 'creado_en',
            updatedAt: 'actualizado_en',
        },
    )
}

const Mensaje = definirMensaje(db)

export default Mensaje
