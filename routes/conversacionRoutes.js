import { Router } from 'express'
import comprobarAuth from '../middleware/comprobarAuth.js'
import comprobarAccesoConversaciones from '../middleware/comprobarAccesoConversaciones.js'
import {
    listarConversaciones,
    obtenerConversacion,
    cambiarEstado,
    guardarNota,
    enviarMensaje,
    marcarLectura,
} from '../controllers/conversacionController.js'

const router = Router()
router.use(comprobarAuth, comprobarAccesoConversaciones)
router.get('/', listarConversaciones)
router.get('/:id', obtenerConversacion)
router.put('/:id/estado', cambiarEstado)
router.put('/:id/nota', guardarNota)
router.put('/:id/lectura', marcarLectura)
router.post('/:id/mensajes', enviarMensaje)

export default router
