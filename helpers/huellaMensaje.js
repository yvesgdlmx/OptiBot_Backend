import { createHash } from 'node:crypto'

export const crearHuellaMensaje = (numeroEmpresa, idMeta) =>
    createHash('sha256').update(`${numeroEmpresa}\0${idMeta}`).digest('hex')
