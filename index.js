import express from 'express'
import dotenv from 'dotenv'
import cors from 'cors'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import db from './config/db.js'
import { leerConfiguracion } from './config/entorno.js'
import crearWebhookRoutes from './routes/webhookRoutes.js'
import manejarErrores from './middleware/manejarErrores.js'
import habilitarPanel from './middleware/habilitarPanel.js'
import crearHealthRoutes from './routes/healthRoutes.js'
import {
    crearServiciosWhatsApp,
    comprobarTablas,
    prepararCatalogo,
    configurarCierre,
    informarFalloInicio,
} from './config/inicializacion.js'
import usuarioRoutes from './routes/usuarioRoutes.js'
import conversacionRoutes from './routes/conversacionRoutes.js'
import eliminacionRoutes from './routes/eliminacionRoutes.js'
import indicadorRoutes from './routes/indicadorRoutes.js'
import flujoBotRoutes from './routes/flujoBotRoutes.js'

dotenv.config({ quiet: true })

// La misma configuracion se usa al arrancar y al ejecutar las pruebas.
export function crearAplicacion(
    configuracion,
    { comprobarBaseDatos = null, registrador = console, ...servicios } = {},
) {
    const app = express()
    app.disable('x-powered-by')

    // CORS para el panel React.
    const FRONTEND = configuracion.frontendUrl || 'http://localhost:5173'
    const whitelist = [FRONTEND]
    const corsOptions = {
        origin: (origin, callback) => {
            // Los webhooks de Meta y clientes como Postman no necesitan Origin.
            if (!origin || whitelist.includes(origin)) {
                return callback(null, true)
            }

            const error = new Error('Error de CORS: origen no permitido')
            error.status = 403
            callback(error)
        },
        allowedHeaders: ['Content-Type', 'Authorization', 'Accept', 'Origin'],
        exposedHeaders: ['Authorization'],
        methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
        optionsSuccessStatus: 200,
    }

    app.use(cors(corsOptions))

    // Meta firma el cuerpo original: montar esta ruta antes de express.json().
    app.use('/webhooks/whatsapp', crearWebhookRoutes({ configuracion, registrador, ...servicios }))
    app.use(express.json({ limit: '1mb' }))

    // Rutas.
    app.use('/api', habilitarPanel(configuracion))
    app.use('/api/usuarios', usuarioRoutes)
    app.use('/api/conversaciones', conversacionRoutes)
    app.use('/api/eliminaciones', eliminacionRoutes)
    app.use('/api/indicadores', indicadorRoutes)
    app.use('/api/flujo-bot', flujoBotRoutes)
    app.use('/health', crearHealthRoutes(configuracion, comprobarBaseDatos))

    // Manejo global de errores, siempre despues de las rutas.
    app.use((error, req, res, next) => manejarErrores(error, req, res, next, registrador))

    return app
}

export async function iniciarServidor() {
    try {
        const configuracion = leerConfiguracion()
        if (configuracion.baseDatos.modo === 'mysql') {
            await db.authenticate()
            await db.sync()
            await prepararCatalogo()
            await comprobarTablas()
            console.info('Conexion correcta a la base de datos')
        }

        const app = crearAplicacion(configuracion, {
            ...crearServiciosWhatsApp(configuracion),
            comprobarBaseDatos:
                configuracion.baseDatos.modo === 'mysql' ? () => db.authenticate() : null,
        })
        const PORT = configuracion.puerto
        const servidor = app.listen(PORT, () => {
            console.info(
                `Servidor corriendo en el puerto ${PORT} (WhatsApp: ${configuracion.modo}; persistencia: ${configuracion.baseDatos.modo})`,
            )
        })

        configurarCierre(servidor, db)
        return servidor
    } catch (error) {
        await informarFalloInicio(error, db)
    }
}

// Importar index.js desde las pruebas no debe abrir el puerto ni conectar a MySQL.
const esArchivoPrincipal =
    process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href

if (esArchivoPrincipal) {
    await iniciarServidor()
}
