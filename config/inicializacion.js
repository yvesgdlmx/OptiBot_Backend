import modelos from '../models/Index.js'
import HistorialService from '../services/HistorialService.js'
import ConversacionService from '../services/ConversacionService.js'
import WhatsAppService from '../services/WhatsAppService.js'
import ReclutamientoService from '../services/ReclutamientoService.js'

export const crearServiciosWhatsApp = (configuracion) => {
    const cliente = new WhatsAppService(configuracion)
    const conversaciones =
        configuracion.baseDatos.modo === 'mysql'
            ? new ConversacionService({
                  historial: new HistorialService(),
                  cliente,
                  reclutamiento: new ReclutamientoService(),
              })
            : null

    return { cliente, conversaciones }
}

export const prepararCatalogo = async (modelosBase = modelos) => {
    // Completar solo vacantes ausentes, sin cambiar nombres ni reactivar las existentes.
    for (const [clave, nombre] of [
        ['produccion', 'Producción'],
        ['limpieza', 'Limpieza'],
        ['mantenimiento', 'Mantenimiento'],
    ]) {
        await modelosBase.Vacante.findOrCreate({ where: { clave }, defaults: { nombre } })
    }
}

export const comprobarTablas = async (modelosBase = modelos) => {
    // Despues de sync, comprobar las tablas antes de abrir el servidor.
    for (const modelo of Object.values(modelosBase)) {
        await modelo.findAll({ attributes: [modelo.primaryKeyAttribute], limit: 0 })
    }
}

export const configurarCierre = (servidor, db) => {
    servidor.on('error', async () => {
        console.error('No se pudo iniciar el servidor; revisa el puerto y los procesos activos.')
        await db.close()
        process.exitCode = 1
    })

    let cerrando = false
    const cerrarServidor = () => {
        if (cerrando) {
            return
        }
        cerrando = true
        servidor.close(async () => {
            await db.close()
        })
    }

    process.once('SIGINT', cerrarServidor)
    process.once('SIGTERM', cerrarServidor)
}

export const informarFalloInicio = async (error, db) => {
    await db.close().catch(() => {})
    const codigoOriginal = error.original?.code || error.code
    const codigo =
        typeof codigoOriginal === 'string' && /^[A-Z0-9_]+$/.test(codigoOriginal)
            ? codigoOriginal
            : 'CONFIGURACION'

    console.error(
        `No se pudo iniciar el backend (${codigo}). Revisa .env, los permisos y el esquema de MySQL.`,
    )
    process.exitCode = 1
}
