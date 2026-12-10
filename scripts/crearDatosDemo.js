import dotenv from 'dotenv'
import { randomBytes } from 'node:crypto'
import { readFile, writeFile } from 'node:fs/promises'
import db from '../config/db.js'
import modelos from '../models/Index.js'
import { leerConfiguracion } from '../config/entorno.js'
import { prepararCatalogo } from '../config/inicializacion.js'
import { USUARIOS_DEMO, crearDatosDemo, validarEntornoDemo } from '../helpers/datosDemo.js'

dotenv.config({ quiet: true })
const archivo = new URL('../.env.usuarios-demo', import.meta.url)

try {
    const configuracion = leerConfiguracion()
    validarEntornoDemo(configuracion)
    let credenciales
    try {
        credenciales = dotenv.parse(await readFile(archivo, 'utf8'))
    } catch (error) {
        if (error.code !== 'ENOENT') {
            throw error
        }
        const lineas = [
            '# Credenciales locales de demostracion. No compartir ni subir a GitHub.',
            `DEMO_BASE_DATOS=${configuracion.baseDatos.nombre}`,
            `DEMO_NUMERO_EMPRESA=${configuracion.idNumeroTelefono}`,
        ]
        for (const [indice, usuario] of USUARIOS_DEMO.entries()) {
            lineas.push(
                `DEMO_${indice + 1}_EMAIL=${usuario.email}`,
                `DEMO_${indice + 1}_PASSWORD=Opt!${randomBytes(18).toString('base64url')}`,
            )
        }
        try {
            await writeFile(archivo, `${lineas.join('\n')}\n`, {
                encoding: 'utf8',
                flag: 'wx',
                mode: 0o600,
            })
        } catch (errorArchivo) {
            if (errorArchivo.code !== 'EEXIST') {
                throw errorArchivo
            }
        }
        credenciales = dotenv.parse(await readFile(archivo, 'utf8'))
    }
    if (
        credenciales.DEMO_BASE_DATOS !== configuracion.baseDatos.nombre ||
        credenciales.DEMO_NUMERO_EMPRESA !== configuracion.idNumeroTelefono ||
        USUARIOS_DEMO.some(
            (usuario, indice) => credenciales[`DEMO_${indice + 1}_EMAIL`] !== usuario.email,
        )
    ) {
        throw new Error('El archivo de credenciales demo corresponde a otra configuracion')
    }
    await db.authenticate()
    await db.sync()
    await prepararCatalogo()
    const resultado = await crearDatosDemo({
        conexion: db,
        modelos,
        configuracion,
        passwords: USUARIOS_DEMO.map((_, indice) => credenciales[`DEMO_${indice + 1}_PASSWORD`]),
    })
    console.info(
        `Datos demo: ${resultado.usuariosCreados} usuarios y ${resultado.conversacionesCreadas} conversaciones nuevos.`,
    )
    console.info(
        'Credenciales disponibles en backend/.env.usuarios-demo. No se enviaron mensajes a WhatsApp.',
    )
} catch (error) {
    const mensajes = [
        'Los datos demo solo se cargan en MySQL local de desarrollo',
        'Configura WHATSAPP_PHONE_NUMBER_ID para ver los datos en el panel',
        'Faltan las credenciales de las cinco cuentas demo',
        'La cantidad de candidatos debe estar entre 1 y 200',
        'Una cuenta demo existente no coincide. Se conserva sin modificar',
        'Un contacto demo existente no coincide. Se conserva sin modificar',
        'Faltan las vacantes de Produccion y Limpieza',
        'El archivo de credenciales demo corresponde a otra configuracion',
    ]
    console.error(
        mensajes.includes(error.message)
            ? error.message
            : 'No se pudieron cargar los datos demo. Revisa la conexion y los permisos de MySQL.',
    )
    process.exitCode = 1
} finally {
    await db.close()
}
