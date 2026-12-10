const comprobarGestionEliminaciones = (req, res, next) => {
    if (!['admin', 'programador'].includes(req.usuario?.rol)) {
        return res.status(403).json({ msg: 'No tienes permiso para gestionar eliminaciones' })
    }
    next()
}

export default comprobarGestionEliminaciones
