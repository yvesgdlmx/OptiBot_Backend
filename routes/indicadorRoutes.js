import { Router } from 'express'
import comprobarAuth from '../middleware/comprobarAuth.js'
import comprobarAccesoConversaciones from '../middleware/comprobarAccesoConversaciones.js'
import { obtenerIndicadores } from '../controllers/indicadorController.js'
import { obtenerReporteAtencion } from '../controllers/reporteAtencionController.js'

const router = Router()
router.get('/', comprobarAuth, comprobarAccesoConversaciones, obtenerIndicadores)
router.get(
    '/reporte-atencion',
    comprobarAuth,
    comprobarAccesoConversaciones,
    obtenerReporteAtencion,
)

export default router
