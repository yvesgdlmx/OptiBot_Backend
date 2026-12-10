import { Op } from 'sequelize'
import Usuario from '../models/Usuario.js'
import SesionUsuario from '../models/SesionUsuario.js'
import { crearHash, requiereActualizarHash, verificarPassword } from '../helpers/password.js'
import { generarToken, obtenerHashToken } from '../helpers/generarToken.js'

const camposUsuario = ['id', 'nombre', 'email', 'rol', 'activo', 'creado_en']

export const obtenerUsuarios = async (req, res) => {
    try {
        const { busqueda = '', rol = 'todos' } = req.query
        const pagina = Number(req.query.pagina || 1)

        if (
            typeof busqueda !== 'string' ||
            !['todos', 'admin', 'reclutador', 'programador'].includes(rol) ||
            !Number.isInteger(pagina) ||
            pagina < 1 ||
            pagina > 10000
        ) {
            return res.status(400).json({ msg: 'Revisa los filtros de usuarios' })
        }

        const condicion = {}
        if (rol !== 'todos') {
            condicion.rol = rol
        }
        if (busqueda.trim()) {
            const texto = `%${busqueda.trim().slice(0, 100)}%`
            condicion[Op.or] = [{ nombre: { [Op.like]: texto } }, { email: { [Op.like]: texto } }]
        }

        const resultado = await Usuario.findAndCountAll({
            where: condicion,
            attributes: camposUsuario,
            order: [
                ['creado_en', 'DESC'],
                ['id', 'DESC'],
            ],
            limit: 20,
            offset: (pagina - 1) * 20,
        })
        const total = await Usuario.count()
        const administradores = await Usuario.count({ where: { rol: 'admin' } })
        const programadores = await Usuario.count({ where: { rol: 'programador' } })

        return res.json({
            usuarios: resultado.rows.map((usuario) => ({
                ...usuario.get({ plain: true }),
                id: String(usuario.id),
            })),
            total: resultado.count,
            pagina,
            hayMas: pagina * 20 < resultado.count,
            resumen: {
                total,
                administradores,
                programadores,
                reclutadores: total - administradores - programadores,
            },
        })
    } catch {
        console.error('Error al obtener los usuarios.')
        return res.status(500).json({ msg: 'No se pudieron obtener los usuarios' })
    }
}

export const nuevoUsuario = async (req, res) => {
    try {
        const { nombre, email, password, rol = 'reclutador' } = req.body || {}

        if (typeof nombre !== 'string' || nombre.trim().length < 2 || nombre.trim().length > 120) {
            return res.status(400).json({ msg: 'El nombre debe tener entre 2 y 120 caracteres' })
        }
        if (
            typeof email !== 'string' ||
            email.trim().length > 254 ||
            !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())
        ) {
            return res.status(400).json({ msg: 'Escribe un correo electrónico válido' })
        }
        if (
            typeof password !== 'string' ||
            password.length < 12 ||
            !password.trim() ||
            Buffer.byteLength(password, 'utf8') > 72
        ) {
            return res.status(400).json({
                msg: 'La contraseña debe tener al menos 12 caracteres y como máximo 72 bytes',
            })
        }
        if (!['admin', 'reclutador'].includes(rol)) {
            return res.status(400).json({ msg: 'Selecciona un rol válido' })
        }

        const correo = email.trim().toLowerCase()
        const existente = await Usuario.findOne({ where: { email: correo }, attributes: ['id'] })
        if (existente) {
            return res.status(409).json({ msg: 'El correo electrónico ya está registrado' })
        }

        const usuario = await Usuario.create({
            nombre: nombre.trim(),
            email: correo,
            rol,
            password_hash: await crearHash(password),
        })

        return res.status(201).json({
            msg: 'Usuario creado correctamente',
            usuario: {
                id: String(usuario.id),
                nombre: usuario.nombre,
                email: usuario.email,
                rol: usuario.rol,
                activo: usuario.activo,
                creado_en: usuario.creado_en,
            },
        })
    } catch (error) {
        if (error.name === 'SequelizeUniqueConstraintError') {
            return res.status(409).json({ msg: 'El correo electrónico ya está registrado' })
        }
        console.error('Error al crear el usuario.')
        return res.status(500).json({ msg: 'No se pudo crear el usuario. Intenta de nuevo' })
    }
}

export const autenticar = async (req, res) => {
    try {
        const { email, password } = req.body || {}

        if (
            typeof email !== 'string' ||
            email.length > 254 ||
            typeof password !== 'string' ||
            password.length > 256
        ) {
            return res.status(400).json({ msg: 'Revisa el correo y la contraseña' })
        }

        // Buscar el usuario y comprobar su contraseña antes de generar la sesion.
        const usuario = await Usuario.findOne({ where: { email: email.trim().toLowerCase() } })
        const passwordCorrecto = usuario
            ? await usuario.verificarPassword(password)
            : await verificarPassword(password, undefined)

        if (!usuario || !usuario.activo || !passwordCorrecto) {
            return res.status(401).json({ msg: 'Correo o contraseña incorrectos' })
        }

        // Actualizar hashes anteriores sin cambiar la contraseña del usuario.
        if (
            requiereActualizarHash(usuario.password_hash) &&
            Buffer.byteLength(password, 'utf8') <= 72
        ) {
            await Usuario.update(
                { password_hash: await crearHash(password) },
                { where: { id: usuario.id, password_hash: usuario.password_hash } },
            )
        }

        const token = generarToken()

        await SesionUsuario.destroy({ where: { expira_en: { [Op.lt]: new Date() } } })
        await SesionUsuario.create({
            token_hash: obtenerHashToken(token),
            usuario_id: usuario.id,
            expira_en: new Date(Date.now() + 8 * 60 * 60 * 1000),
        })

        return res.json({
            token,
            usuario: {
                id: String(usuario.id),
                nombre: usuario.nombre,
                email: usuario.email,
                rol: usuario.rol,
            },
        })
    } catch {
        console.error('Error al iniciar sesión.')
        return res.status(500).json({ msg: 'No se pudo iniciar sesión. Intenta de nuevo' })
    }
}

export const obtenerPerfil = async (req, res) => {
    const { usuario } = req

    return res.json({
        id: String(usuario.id),
        nombre: usuario.nombre,
        email: usuario.email,
        rol: usuario.rol,
    })
}

export const cerrarSesion = async (req, res) => {
    try {
        const { tokenHash } = req

        await SesionUsuario.destroy({ where: { token_hash: tokenHash } })

        return res.sendStatus(204)
    } catch {
        console.error('Error al cerrar sesión.')
        return res.status(500).json({ msg: 'No se pudo cerrar sesión. Intenta de nuevo' })
    }
}
