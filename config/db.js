import { Sequelize } from 'sequelize'
import dotenv from 'dotenv'

dotenv.config({ quiet: true })

export function crearConexion(configuracion) {
    return new Sequelize(configuracion.nombre, configuracion.usuario, configuracion.contrasena, {
        host: configuracion.host,
        port: configuracion.puerto,
        dialect: 'mysql',
        timezone: '+00:00',
        logging: false,
        define: { freezeTableName: true },
        pool: { max: 5, min: 0, acquire: 10000, idle: 10000 },
        dialectOptions: {
            charset: 'utf8mb4',
            supportBigNumbers: true,
            bigNumberStrings: true,
            connectTimeout: 10000,
        },
        retry: { max: 0 },
    })
}

const db = crearConexion({
    nombre: process.env.BD_NOMBRE || 'whatsapp_empresa',
    usuario: process.env.BD_USER || process.env.BD_USUARIO,
    contrasena: process.env.BD_PASS ?? process.env.BD_CONTRASENA ?? '',
    host: process.env.BD_HOST || '127.0.0.1',
    puerto: Number(process.env.DB_PORT || process.env.BD_PUERTO || 3306),
})

export default db
