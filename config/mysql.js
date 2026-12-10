import mysql from 'mysql2/promise'

export function crearGrupoConexiones(configuracion) {
    const grupo = mysql.createPool({
        host: configuracion.host,
        port: configuracion.puerto,
        user: configuracion.usuario,
        password: configuracion.contrasena,
        database: configuracion.nombre,
        charset: 'utf8mb4',
        timezone: 'Z',
        supportBigNumbers: true,
        bigNumberStrings: true,
        waitForConnections: true,
        connectionLimit: 5,
        queueLimit: 25,
        connectTimeout: 10000,
        multipleStatements: false,
    })

    grupo.on('connection', (conexion) => {
        // timezone configura la conversion del controlador; la sesion SQL tambien
        // debe usar UTC para CURRENT_TIMESTAMP y las fechas generadas por MySQL.
        conexion.query("SET time_zone = '+00:00'", (error) => {
            if (error) {
                conexion.destroy()
            }
        })
    })

    return grupo
}

export async function verificarBaseDatos(grupo) {
    await grupo.execute('SELECT 1')
    await grupo.execute('SELECT id FROM conversaciones LIMIT 0')
    await grupo.execute('SELECT id FROM mensajes LIMIT 0')
    await grupo.execute('SELECT id FROM eventos_entrega LIMIT 0')
}
