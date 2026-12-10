import { DataTypes } from 'sequelize'
import db from '../config/db.js'

export function definirHuellaMensajeEliminado(conexion) {
    return conexion.define(
        'huellas_mensajes_eliminados',
        {
            huella: { type: DataTypes.CHAR(64), primaryKey: true },
        },
        { timestamps: true, createdAt: 'creado_en', updatedAt: false },
    )
}

const HuellaMensajeEliminado = definirHuellaMensajeEliminado(db)
export default HuellaMensajeEliminado
