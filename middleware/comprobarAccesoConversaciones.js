const comprobarAccesoConversaciones = (req, res, next) => {
    if (!['admin', 'reclutador'].includes(req.usuario?.rol)) {
        return res
            .status(403)
            .json({ msg: 'Tu cuenta solo tiene acceso a la gestión de eliminaciones' })
    }
    next()
}

export default comprobarAccesoConversaciones
