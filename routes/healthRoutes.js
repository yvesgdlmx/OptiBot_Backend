import { Router } from 'express'

const crearHealthRoutes = (configuracion, comprobarBaseDatos) => {
    const router = Router()

    router.get('/', async (req, res) => {
        try {
            await comprobarBaseDatos?.()
            return res.json({
                status: 'ok',
                whatsappMode: configuracion.modo,
                persistencia: configuracion.baseDatos?.modo || 'memoria',
            })
        } catch {
            return res.status(503).json({ status: 'error', persistencia: 'no_disponible' })
        }
    })

    return router
}

export default crearHealthRoutes
