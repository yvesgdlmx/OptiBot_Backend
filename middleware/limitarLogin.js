// Limite local por IP. En multiples instancias se debe compartir el contador.
function crearLimiteLogin() {
    const intentos = new Map()

    return (req, res, next) => {
        const ahora = Date.now()

        for (const [clave, valor] of intentos) {
            if (valor.hasta <= ahora) {
                intentos.delete(clave)
            }
        }

        const clave = req.ip
        const registro = intentos.get(clave) || { total: 0, hasta: ahora + 15 * 60 * 1000 }

        if (registro.total >= 30 || (!intentos.has(clave) && intentos.size >= 2000)) {
            res.set('Retry-After', '900')
            return res
                .status(429)
                .json({ msg: 'Demasiados intentos. Intenta de nuevo en 15 minutos' })
        }

        registro.total++
        intentos.set(clave, registro)
        next()
    }
}

export default crearLimiteLogin
