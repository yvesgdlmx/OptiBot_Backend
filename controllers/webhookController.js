export const verificarSuscripcion = (req, res, configuracion) => {
    const modo = req.query['hub.mode']
    const token = req.query['hub.verify_token']
    const desafio = req.query['hub.challenge']

    if (
        modo !== 'subscribe' ||
        token !== configuracion.tokenVerificacion ||
        typeof desafio !== 'string' ||
        !desafio
    ) {
        return res.sendStatus(403)
    }

    res.type('text/plain').send(desafio)
}

export const recibirEvento = async (req, res, webhooks, registrador) => {
    let evento

    try {
        evento = JSON.parse(req.body.toString('utf8'))
    } catch {
        return res.sendStatus(400)
    }

    if (!evento || typeof evento !== 'object' || Array.isArray(evento)) {
        return res.sendStatus(400)
    }

    try {
        await webhooks.procesarWebhook(evento)
        res.sendStatus(200)
    } catch (error) {
        registrador.error('No se pudo procesar el webhook; se permite reintento.')

        if (Number.isInteger(error.estadoHttp)) {
            registrador.error(
                `Envio rechazado: HTTP ${error.estadoHttp}; codigo Meta ${error.codigoMeta ?? 'desconocido'}; subcodigo ${error.subcodigoMeta ?? 'ninguno'}.`,
            )
        }

        res.sendStatus(503)
    }
}
