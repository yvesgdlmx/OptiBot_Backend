export function errorHttp(status, mensaje) {
    return Object.assign(new Error(mensaje), { status, publico: true })
}

export function validarId(valor) {
    if (typeof valor !== 'string' || !/^[1-9]\d{0,19}$/.test(valor)) {
        throw errorHttp(400, 'Identificador invalido')
    }

    return valor
}
