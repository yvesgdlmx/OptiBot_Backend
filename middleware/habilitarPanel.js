const habilitarPanel = (configuracion) => (req, res, next) => {
    res.set('Cache-Control', 'no-store')

    if (configuracion.baseDatos?.modo !== 'mysql') {
        return res.status(503).json({ msg: 'El panel requiere MySQL' })
    }

    return next()
}

export default habilitarPanel
