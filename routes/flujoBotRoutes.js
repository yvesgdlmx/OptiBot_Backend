import { Router } from 'express'
import comprobarAuth from '../middleware/comprobarAuth.js'
import {
    obtenerFlujoBot,
    guardarFlujoBot,
    publicarFlujoBot,
    simularFlujoBot,
} from '../controllers/flujoBotController.js'

const router = Router()
router.use(comprobarAuth)
router.use((req, res, next) => {
    if (req.usuario.rol !== 'admin') {
        return res
            .status(403)
            .json({ msg: 'Solo los administradores pueden gestionar el flujo del bot' })
    }
    return next()
})
router.get('/', obtenerFlujoBot)
router.put('/', guardarFlujoBot)
router.post('/publicar', publicarFlujoBot)
router.post('/simular', simularFlujoBot)

export default router
