function manejarErrores(error, req, res, next, registrador = console) {
    registrador.error('Solicitud rechazada por el servidor.')
    if (error.publico && [400, 401, 403, 404, 409, 429].includes(error.status)) {
        return res.status(error.status).json({ msg: error.message })
    }
    if (req.path.startsWith('/api/')) {
        if (error.type === 'entity.parse.failed') {
            return res.status(400).json({ msg: 'El cuerpo JSON es invalido' })
        }
        return res.status(500).json({ msg: 'No se pudo completar la operación. Intenta de nuevo' })
    }
    const estado = [400, 403, 413].includes(error.status) ? error.status : 500
    res.sendStatus(estado)
}

export default manejarErrores
