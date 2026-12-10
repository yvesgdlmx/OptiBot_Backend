import { Router } from 'express'
import {
    autenticar,
    obtenerPerfil,
    cerrarSesion,
    obtenerUsuarios,
    nuevoUsuario,
} from '../controllers/usuarioController.js'
import comprobarAdmin from '../middleware/comprobarAdmin.js'
import comprobarAuth from '../middleware/comprobarAuth.js'
import crearLimiteLogin from '../middleware/limitarLogin.js'

const router = Router()
router.post('/login', crearLimiteLogin(), autenticar)
router.get('/perfil', comprobarAuth, obtenerPerfil)
router.post('/cerrar-sesion', comprobarAuth, cerrarSesion)
router.get('/', comprobarAuth, comprobarAdmin, obtenerUsuarios)
router.post('/', comprobarAuth, comprobarAdmin, nuevoUsuario)

export default router
