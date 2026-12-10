import { Op } from 'sequelize'
import Usuario from '../models/Usuario.js'
import SesionUsuario from '../models/SesionUsuario.js'
import { obtenerHashToken } from '../helpers/generarToken.js'

const comprobarAuth = async (req, res, next) => {
    try {
        const autorizacion = req.headers.authorization
        const token = autorizacion?.match(/^Bearer ([a-f0-9]{64})$/)?.[1]

        if (!token) {
            return res.status(401).json({ msg: 'Inicia sesión para continuar' })
        }

        const tokenHash = obtenerHashToken(token)
        const sesion = await SesionUsuario.findOne({
            where: { token_hash: tokenHash, expira_en: { [Op.gt]: new Date() } },
            include: [
                {
                    model: Usuario,
                    as: 'usuario',
                    attributes: ['id', 'nombre', 'email', 'rol', 'activo'],
                },
            ],
        })

        if (!sesion || !sesion.usuario?.activo) {
            return res.status(401).json({ msg: 'Tu sesión terminó. Vuelve a iniciar sesión' })
        }

        req.usuario = {
            id: String(sesion.usuario.id),
            nombre: sesion.usuario.nombre,
            email: sesion.usuario.email,
            rol: sesion.usuario.rol,
        }
        req.tokenHash = tokenHash
        return next()
    } catch {
        console.error('Error al comprobar la sesión.')
        return res.status(500).json({ msg: 'No se pudo comprobar la sesión. Intenta de nuevo' })
    }
}

export default comprobarAuth
