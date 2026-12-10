import dotenv from 'dotenv'
import { emitKeypressEvents } from 'node:readline'
import { createInterface } from 'node:readline/promises'
import db from '../config/db.js'
import Usuario from '../models/Usuario.js'
import { crearHash } from '../helpers/password.js'

dotenv.config({ quiet: true })

function leerPassword(etiqueta) {
    if (!process.stdin.isTTY) {
        throw new Error('Ejecuta este comando en una terminal interactiva')
    }
    process.stdout.write(etiqueta)
    emitKeypressEvents(process.stdin)
    process.stdin.setRawMode(true)
    process.stdin.resume()

    return new Promise((resolve, reject) => {
        let valor = ''
        const finalizar = () => {
            process.stdin.removeListener('keypress', manejarTecla)
            process.stdin.setRawMode(false)
            process.stdin.pause()
            process.stdout.write('\n')
        }
        const manejarTecla = (texto, tecla = {}) => {
            if (tecla.ctrl && tecla.name === 'c') {
                finalizar()
                reject(new Error('Cancelado'))
            } else if (tecla.name === 'return') {
                finalizar()
                resolve(valor)
            } else if (tecla.name === 'backspace') {
                valor = valor.slice(0, -1)
            } else if (
                texto &&
                !tecla.ctrl &&
                !tecla.meta &&
                !/[\x00-\x1f\x7f]/.test(texto) &&
                valor.length < 256
            ) {
                valor += texto
            }
        }
        process.stdin.on('keypress', manejarTecla)
    })
}

try {
    const preguntas = createInterface({ input: process.stdin, output: process.stdout })
    const nombre = (await preguntas.question('Nombre del usuario: ')).trim()
    const email = (await preguntas.question('Correo electrónico: ')).trim().toLowerCase()
    const rol = (await preguntas.question('Rol (admin, reclutador o programador): ')).trim()
    preguntas.close()

    if (
        nombre.length < 2 ||
        nombre.length > 120 ||
        email.length > 254 ||
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
        !['admin', 'reclutador', 'programador'].includes(rol)
    ) {
        throw new Error('Revisa el nombre, correo y rol')
    }
    const password = await leerPassword('Contraseña (mínimo 12 caracteres, no se mostrará): ')
    const confirmacion = await leerPassword('Repite la contraseña: ')
    if (password.length < 12 || password !== confirmacion) {
        throw new Error('Las contraseñas deben coincidir y tener al menos 12 caracteres')
    }
    if (Buffer.byteLength(password, 'utf8') > 72) {
        throw new Error('La contraseña debe tener como máximo 72 bytes UTF-8')
    }
    await db.authenticate()
    await Usuario.create({ nombre, email, rol, password_hash: await crearHash(password) })
    console.info('Usuario creado. Ya puedes iniciar sesión en el panel.')
} catch (error) {
    const mensajes = [
        'Cancelado',
        'La contraseña debe tener como máximo 72 bytes UTF-8',
        'Revisa el nombre, correo y rol',
        'Las contraseñas deben coincidir y tener al menos 12 caracteres',
        'Ejecuta este comando en una terminal interactiva',
    ]
    console.error(
        mensajes.includes(error.message)
            ? error.message
            : 'No se pudo crear el usuario. Comprueba las migraciones, MySQL y que el correo no esté registrado.',
    )
    process.exitCode = 1
} finally {
    await db.close()
}
