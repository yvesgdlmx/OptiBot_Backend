const comprobarAdmin = (req, res, next) => {
    if (req.usuario?.rol !== 'admin') {
        return res.status(403).json({ msg: 'Solo los administradores pueden gestionar usuarios' })
    }

    return next()
}

export default comprobarAdmin
