import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto'
import { promisify } from 'node:util'
import bcrypt from 'bcrypt'

const derivar = promisify(scrypt)
const opciones = { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 }
const COSTO_BCRYPT = 12
const hashFicticio = await bcrypt.hash(randomBytes(32).toString('hex'), COSTO_BCRYPT)

export function esHashBcrypt(hash) {
    return typeof hash === 'string' && /^\$2[ab]\$\d{2}\$[./A-Za-z0-9]{53}$/.test(hash)
}

export function requiereActualizarHash(hash) {
    return !esHashBcrypt(hash) || bcrypt.getRounds(hash) < COSTO_BCRYPT
}

export async function crearHash(password) {
    if (typeof password !== 'string' || Buffer.byteLength(password, 'utf8') > 72) {
        throw new Error('La contraseña debe tener como máximo 72 bytes UTF-8')
    }

    return bcrypt.hash(password, COSTO_BCRYPT)
}

export async function verificarPassword(password, hash) {
    if (typeof password !== 'string') {
        return false
    }

    if (esHashBcrypt(hash)) {
        if (Buffer.byteLength(password, 'utf8') > 72) {
            return false
        }
        return bcrypt.compare(password, hash)
    }

    // Compatibilidad de lectura con usuarios anteriores. Las altas nuevas usan bcrypt.
    if (!hash?.startsWith('scrypt:')) {
        await bcrypt.compare(password, hashFicticio)
        return false
    }
    const [, sal, clave] = (hash || '').split(':')
    const valida = /^[a-f0-9]{32}$/.test(sal || '') && /^[a-f0-9]{128}$/.test(clave || '')
    const calculada = await derivar(password, valida ? sal : '0'.repeat(32), 64, opciones)
    return valida && timingSafeEqual(calculada, Buffer.from(clave, 'hex'))
}
