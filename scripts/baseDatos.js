import { leerConfiguracion } from '../config/entorno.js'
import { crearGrupoConexiones, verificarBaseDatos } from '../config/mysql.js'
import { aplicarMigraciones } from './migrar.js'

try {
    const configuracion = leerConfiguracion({ ...process.env, BD_MODO: 'mysql' }).baseDatos
    const comando = process.argv[2]

    if (comando === 'migrar') {
        await aplicarMigraciones(configuracion)
        console.info('Migraciones aplicadas correctamente.')
    } else if (comando === 'comprobar') {
        const grupo = crearGrupoConexiones(configuracion)

        try {
            await verificarBaseDatos(grupo)
            console.info('Conexion MySQL y tablas verificadas.')
        } finally {
            await grupo.end()
        }
    } else {
        throw new Error('Comando de base de datos no reconocido')
    }
} catch (error) {
    // No imprimir mensajes de MySQL: pueden incluir consultas y datos personales.
    const codigo =
        typeof error.code === 'string' && /^[A-Z0-9_]+$/.test(error.code)
            ? error.code
            : 'CONFIGURACION_O_ESQUEMA'

    console.error(
        `No se completo la operacion de base de datos (${codigo}). Revisa la configuracion y la guia de MySQL.`,
    )
    process.exitCode = 1
}
