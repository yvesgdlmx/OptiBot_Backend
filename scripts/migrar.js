import { createHash } from 'node:crypto'
import { readdir, readFile } from 'node:fs/promises'
import { crearGrupoConexiones } from '../config/mysql.js'

export async function aplicarMigraciones(configuracion) {
    if (!/^[a-zA-Z][a-zA-Z0-9_]{0,63}$/.test(configuracion.nombre)) {
        throw new Error('Nombre de base de datos invalido')
    }

    const grupo = crearGrupoConexiones({ ...configuracion, nombre: undefined })
    let conexion
    const nombreBloqueo = `wa_migraciones_${configuracion.nombre}`.slice(0, 64)
    let bloqueoObtenido = false

    try {
        conexion = await grupo.getConnection()
        const [[bloqueo]] = await conexion.execute('SELECT GET_LOCK(?, 10) AS adquirido', [
            nombreBloqueo,
        ])
        bloqueoObtenido = Number(bloqueo.adquirido) === 1

        if (!bloqueoObtenido) {
            throw new Error('Otra migracion esta en curso')
        }

        await conexion.query(
            `CREATE DATABASE IF NOT EXISTS \`${configuracion.nombre}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`,
        )
        await conexion.query(`USE \`${configuracion.nombre}\``)

        const [tablas] = await conexion.query('SHOW TABLES')
        const nombres = tablas.map((fila) => Object.values(fila)[0])

        if (nombres.length && !nombres.includes('migraciones')) {
            throw new Error(
                'La base ya contiene tablas ajenas a estas migraciones; usa una base nueva',
            )
        }

        await conexion.query(`
            CREATE TABLE IF NOT EXISTS migraciones (
                nombre VARCHAR(255) NOT NULL PRIMARY KEY,
                huella CHAR(64) NOT NULL,
                aplicada_en DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci
        `)

        const carpeta = new URL('../migrations/', import.meta.url)
        const archivos = (await readdir(carpeta)).filter((nombre) => nombre.endsWith('.sql')).sort()

        for (const nombre of archivos) {
            const contenido = await readFile(new URL(nombre, carpeta), 'utf8')
            const huella = createHash('sha256').update(contenido).digest('hex')
            const [[existente]] = await conexion.execute(
                'SELECT huella FROM migraciones WHERE nombre = ?',
                [nombre],
            )

            if (existente) {
                if (existente.huella !== huella) {
                    throw new Error(
                        'Una migracion aplicada fue modificada; crea una migracion nueva',
                    )
                }

                continue
            }

            // Las migraciones contienen DDL simple. MySQL confirma DDL implicitamente.
            const sentencias = contenido
                .split(';')
                .map((sentencia) => sentencia.trim())
                .filter(Boolean)

            for (const sentencia of sentencias) {
                await conexion.query(sentencia)
            }

            await conexion.execute('INSERT INTO migraciones (nombre, huella) VALUES (?, ?)', [
                nombre,
                huella,
            ])
        }
    } finally {
        if (bloqueoObtenido) {
            await conexion.execute('SELECT RELEASE_LOCK(?)', [nombreBloqueo]).catch(() => {})
        }

        conexion?.release()
        await grupo.end()
    }
}
