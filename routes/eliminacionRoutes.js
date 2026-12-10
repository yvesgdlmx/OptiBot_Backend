import { Router } from 'express'
import comprobarAuth from '../middleware/comprobarAuth.js'
import comprobarGestionEliminaciones from '../middleware/comprobarGestionEliminaciones.js'
import {
    listarSolicitudes,
    solicitarEliminacion,
    resolverSolicitud,
} from '../controllers/eliminacionController.js'

const router = Router()
router.use(comprobarAuth, comprobarGestionEliminaciones)
router.get('/', listarSolicitudes)
router.post('/', solicitarEliminacion)
router.put('/:id', resolverSolicitud)

export default router
