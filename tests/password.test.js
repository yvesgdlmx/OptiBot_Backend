import test from 'node:test'
import assert from 'node:assert/strict'
import { scryptSync } from 'node:crypto'
import {
    crearHash,
    esHashBcrypt,
    requiereActualizarHash,
    verificarPassword,
} from '../helpers/password.js'

test('bcrypt usa costo 12 y sal distinta, y valida solo la contraseña correcta', async () => {
    const password = 'Una clave de prueba 2026'
    const primero = await crearHash(password)
    const segundo = await crearHash(password)
    assert.match(primero, /^\$2b\$12\$/)
    assert.notEqual(primero, segundo)
    assert.equal(esHashBcrypt(primero), true)
    assert.equal(requiereActualizarHash(primero), false)
    assert.equal(await verificarPassword(password, primero), true)
    assert.equal(await verificarPassword('Otra clave', primero), false)
    assert.equal(await verificarPassword(password, undefined), false)
})

test('bcrypt no trunca silenciosamente contraseñas de mas de 72 bytes', async () => {
    const limite = 'a'.repeat(72)
    const hash = await crearHash(limite)
    assert.equal(await verificarPassword(limite, hash), true)
    assert.equal(await verificarPassword(`${limite}b`, hash), false)
    await assert.rejects(() => crearHash(`${limite}b`), /72 bytes/)
    await assert.rejects(() => crearHash('ñ'.repeat(37)), /72 bytes/)
})

test('un hash scrypt anterior sigue verificandose para poder migrar al iniciar sesion', async () => {
    const password = 'Clave anterior de prueba'
    const sal = 'a'.repeat(32)
    const clave = scryptSync(password, sal, 64, { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 })
    const hash = `scrypt:${sal}:${clave.toString('hex')}`
    assert.equal(requiereActualizarHash(hash), true)
    assert.equal(await verificarPassword(password, hash), true)
    assert.equal(await verificarPassword('Incorrecta', hash), false)
})
