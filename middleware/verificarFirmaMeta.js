import { createHmac, timingSafeEqual } from 'node:crypto'

export function crearVerificadorFirma(secretoAplicacion) {
    return function verificarFirmaMeta(req, res, next) {
        const firma = req.get('x-hub-signature-256') || ''

        if (!Buffer.isBuffer(req.body) || !/^sha256=[a-f0-9]{64}$/i.test(firma)) {
            return res.sendStatus(401)
        }

        const firmaEsperada = createHmac('sha256', secretoAplicacion).update(req.body).digest()
        const firmaRecibida = Buffer.from(firma.slice(7), 'hex')

        if (!timingSafeEqual(firmaEsperada, firmaRecibida)) {
            return res.sendStatus(401)
        }

        next()
    }
}
