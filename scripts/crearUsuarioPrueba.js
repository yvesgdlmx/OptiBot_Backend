import dotenv from 'dotenv'
import { randomBytes } from 'node:crypto'
import { readFile, writeFile } from 'node:fs/promises'
import db from '../config/db.js'
import Usuario from '../models/Usuario.js'
import { crearHash, verificarPassword } from '../helpers/password.js'

dotenv.config({ quiet: true })

const archivo = new URL('../.env.usuario-prueba', import.meta.url)
const email = 'prueba@optimex.local'

try {
    if (process.env.NODE_ENV === 'production') {
        throw new Error('La cuenta de prueba solo se crea en desarrollo')
    }

    await db.authenticate()
    const usuario = await Usuario.findOne({ where: { email } })
    let credenciales

    try {
        credenciales = dotenv.parse(await readFile(archivo, 'utf8'))
    } catch (error) {
        if (error.code !== 'ENOENT') {
            throw error
        }
    }

    if (usuario) {
        if (
            credenciales?.USUARIO_PRUEBA_EMAIL !== email ||
            !credenciales.USUARIO_PRUEBA_PASSWORD ||
            !(await verificarPassword(credenciales.USUARIO_PRUEBA_PASSWORD, usuario.password_hash))
        ) {
            throw new Error('El correo de prueba ya existe. Se conserva su contraseña actual')
        }
        console.info(
            'El usuario de prueba ya existe. Sus credenciales estan en backend/.env.usuario-prueba',
        )
    } else {
        const password =
            credenciales?.USUARIO_PRUEBA_PASSWORD || `Opt!${randomBytes(18).toString('base64url')}`
        if (credenciales && credenciales.USUARIO_PRUEBA_EMAIL !== email) {
            throw new Error(
                'El archivo de credenciales existente no corresponde a la cuenta de prueba',
            )
        }
        const passwordHash = await crearHash(password)
        await db.transaction(async (transaccion) => {
            await Usuario.create(
                {
                    nombre: 'Administrador de pruebas',
                    email,
                    rol: 'admin',
                    password_hash: passwordHash,
                },
                { transaction: transaccion },
            )
            if (!credenciales) {
                await writeFile(
                    archivo,
                    `USUARIO_PRUEBA_EMAIL=${email}\nUSUARIO_PRUEBA_PASSWORD=${password}\n`,
                    { encoding: 'utf8', flag: 'wx', mode: 0o600 },
                )
            }
        })
        console.info(
            'Usuario de prueba creado. Sus credenciales estan en backend/.env.usuario-prueba',
        )
    }
} catch (error) {
    const mensajes = [
        'La cuenta de prueba solo se crea en desarrollo',
        'El correo de prueba ya existe. Se conserva su contraseña actual',
        'El archivo de credenciales existente no corresponde a la cuenta de prueba',
    ]
    console.error(
        mensajes.includes(error.message)
            ? error.message
            : 'No se pudo crear el usuario de prueba. Revisa MySQL y las migraciones.',
    )
    process.exitCode = 1
} finally {
    await db.close()
}
