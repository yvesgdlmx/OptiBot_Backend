import { AREAS_MAESTRO, NODOS_MAESTRO, TURNOS_MAESTRO } from '../config/flujoMaestro.js'
import { REFERENCIA_DOCUMENTO } from '../config/referenciaFlujo.js'

export const TRAMITES_PENDIENTES = ['I00', 'I01', 'I02', 'C00', 'C01', 'C02']
export const REDIRECCIONES_HISTORICAS = { P03: 'P00', L03: 'L00' }
const textoRhAnterior =
    'El horario de atención de Recursos Humanos es de lunes a viernes de 09:00 a 17:00 h.\nEscribe MENÚ para regresar.'

export function quitarNodosRetirados(configuracion) {
    if (!Array.isArray(configuracion?.nodos)) {
        return configuracion
    }
    return {
        ...configuracion,
        nodos: configuracion.nodos
            .filter((nodo) => !Object.hasOwn(REDIRECCIONES_HISTORICAS, nodo?.codigo))
            .map((nodo) => {
                if (!nodo || typeof nodo !== 'object') {
                    return nodo
                }
                return {
                    ...nodo,
                    estado:
                        nodo.estado === 'retirado' && nodo.habilitado === undefined
                            ? 'activo'
                            : nodo.estado,
                    habilitado:
                        nodo.habilitado === undefined
                            ? nodo.estado !== 'retirado' &&
                              (
                                  configuracion.areas?.find((area) => area?.nodo === nodo.codigo) ||
                                  configuracion.turnos?.[nodo.codigo]
                              )?.activo !== false
                            : nodo.habilitado,
                    nota: nodo.nota === REFERENCIA_DOCUMENTO[nodo.codigo]?.nota ? '' : nodo.nota,
                    // Actualizar solo el texto anterior de fabrica; conservar las ediciones del administrador.
                    texto:
                        nodo.codigo === 'H00' && nodo.texto === textoRhAnterior
                            ? NODOS_MAESTRO.H00.texto
                            : nodo.texto,
                    opciones: Array.isArray(nodo.opciones)
                        ? nodo.opciones.map((opcion) =>
                              opcion && typeof opcion === 'object'
                                  ? {
                                        ...opcion,
                                        destino:
                                            REDIRECCIONES_HISTORICAS[opcion.destino] ||
                                            opcion.destino,
                                    }
                                  : opcion,
                          )
                        : nodo.opciones,
                    redireccion: REDIRECCIONES_HISTORICAS[nodo.redireccion] || nodo.redireccion,
                    continuacion: REDIRECCIONES_HISTORICAS[nodo.continuacion] || nodo.continuacion,
                }
            }),
    }
}
const grupos = {
    M: 'Inicio',
    V: 'Vacantes',
    P: 'Producción',
    T: 'Mantenimiento',
    L: 'Intendencia',
    I: 'Incapacidades',
    C: 'Constancias',
    H: 'Recursos Humanos',
    F: 'Inasistencias',
}

export function crearFlujoInicial() {
    return {
        nodos: Object.entries(REFERENCIA_DOCUMENTO)
            .filter(([codigo]) => !Object.hasOwn(REDIRECCIONES_HISTORICAS, codigo))
            .sort(
                ([a], [b]) =>
                    'MVPTLICHF'.indexOf(a[0]) - 'MVPTLICHF'.indexOf(b[0]) || a.localeCompare(b),
            )
            .map(([codigo, referencia]) => {
                const original = NODOS_MAESTRO[codigo]
                let texto = original?.texto || referencia.texto
                let opciones = (original?.opciones || []).map(([numero, etiqueta, destino]) => ({
                    numero,
                    etiqueta,
                    destino,
                }))
                if (original?.rutas) {
                    const lineas = texto.split('\n')
                    const indice = lineas.findIndex((linea) => /^\d+\./.test(linea))
                    opciones = lineas.slice(indice).map((linea) => {
                        const coincidencia = linea.match(/^(\d+)\.\s*(.+)$/)
                        return {
                            numero: coincidencia[1],
                            etiqueta: coincidencia[2],
                            destino: original.rutas[coincidencia[1]],
                        }
                    })
                    texto = lineas.slice(0, indice).join('\n')
                }
                if (codigo === 'V00') {
                    opciones = [
                        ...AREAS_MAESTRO.map((area) => ({
                            numero: area.opcion,
                            etiqueta: area.nombre,
                            destino: area.nodo,
                        })),
                        { numero: '0', etiqueta: 'Menú principal', destino: 'M00' },
                    ]
                }
                if (codigo === 'I00') {
                    texto = texto.split('\n1.')[0]
                    opciones = [
                        { numero: '1', etiqueta: 'Continuar', destino: 'I01' },
                        { numero: '2', etiqueta: 'Menú principal', destino: 'M00' },
                    ]
                }
                if (codigo === 'C00') {
                    texto = texto.split('\n1.')[0]
                    opciones = [
                        { numero: '1', etiqueta: 'Solicitar constancia', destino: 'C01' },
                        { numero: '2', etiqueta: 'Menú principal', destino: 'M00' },
                    ]
                }
                return {
                    codigo,
                    habilitado: true,
                    titulo: original?.titulo || referencia.titulo,
                    texto,
                    grupo: grupos[codigo[0]] || 'Otros',
                    estado: TRAMITES_PENDIENTES.includes(codigo) ? 'pendiente' : 'activo',
                    area: original?.area || '',
                    opciones,
                    pie: codigo === 'M00' ? 'Escribe el número de tu elección.' : '',
                    nota: '',
                    redireccion: '',
                    continuacion: codigo === 'I01' ? 'I02' : codigo === 'C01' ? 'C02' : '',
                    avisoNoDisponible: TRAMITES_PENDIENTES.includes(codigo)
                        ? 'Este trámite todavía no está habilitado en este canal.'
                        : '',
                }
            }),
        turnos: structuredClone(TURNOS_MAESTRO),
        areas: AREAS_MAESTRO.map((area) => ({
            ...area,
            activo: true,
            vigenteDesde: null,
            vigenteHasta: null,
        })),
    }
}

export function validarEstructuraFlujo(configuracion) {
    const errores = []
    if (
        !configuracion ||
        !Array.isArray(configuracion.nodos) ||
        configuracion.nodos.length < 1 ||
        configuracion.nodos.length > 100
    ) {
        return ['El flujo debe contener entre 1 y 100 pasos']
    }
    const codigos = new Set()
    const posiciones = new Set()
    if (configuracion.grupos !== undefined) {
        if (!Array.isArray(configuracion.grupos) || configuracion.grupos.length > 100) {
            errores.push('El mapa admite hasta 100 grupos')
        } else {
            const nombres = new Set()
            const columnas = new Set()
            for (const grupo of configuracion.grupos) {
                if (
                    !grupo ||
                    typeof grupo.nombre !== 'string' ||
                    !grupo.nombre.trim() ||
                    grupo.nombre.length > 50 ||
                    !Number.isInteger(grupo.columna) ||
                    grupo.columna < 0 ||
                    grupo.columna > 99
                ) {
                    errores.push('Cada grupo debe tener un nombre y una columna entre 0 y 99')
                    continue
                }
                const nombre = grupo.nombre.trim().toLocaleLowerCase('es-MX')
                if (nombres.has(nombre) || columnas.has(grupo.columna)) {
                    errores.push('Los grupos deben tener nombres y columnas diferentes')
                }
                nombres.add(nombre)
                columnas.add(grupo.columna)
            }
            for (const nodo of configuracion.nodos) {
                if (nodo && !configuracion.grupos.some((grupo) => grupo?.nombre === nodo.grupo)) {
                    errores.push(`${nodo.codigo}: selecciona un grupo existente`)
                }
            }
        }
    }
    for (const nodo of configuracion.nodos) {
        if (
            !nodo ||
            typeof nodo.codigo !== 'string' ||
            !/^[A-Z][0-9]{2}$/.test(nodo.codigo) ||
            codigos.has(nodo.codigo)
        ) {
            errores.push('Cada paso debe tener un código único como P01')
            continue
        }
        codigos.add(nodo.codigo)
        if (nodo.habilitado !== undefined && typeof nodo.habilitado !== 'boolean') {
            errores.push(`${nodo.codigo}: habilitado debe ser verdadero o falso`)
        }
        if (
            ['M00', 'V00', 'H00', ...TRAMITES_PENDIENTES].includes(nodo.codigo) &&
            nodo.habilitado === false
        ) {
            errores.push(`${nodo.codigo}: este paso está protegido o es un trámite pendiente`)
        }
        if (
            nodo.posicion !== undefined &&
            (!nodo.posicion ||
                typeof nodo.posicion !== 'object' ||
                !['columna', 'fila'].every((eje) => {
                    return (
                        Number.isInteger(nodo.posicion[eje]) &&
                        nodo.posicion[eje] >= 0 &&
                        nodo.posicion[eje] <= 99
                    )
                }))
        ) {
            errores.push(`${nodo.codigo}: la posición debe tener fila y columna entre 0 y 99`)
        } else if (nodo.posicion) {
            const clave = `${nodo.posicion.columna}:${nodo.posicion.fila}`
            if (posiciones.has(clave)) {
                errores.push(`${nodo.codigo}: dos pasos no pueden ocupar la misma posición`)
            }
            posiciones.add(clave)
        }
        for (const [campo, maximo] of [
            ['titulo', 120],
            ['texto', 4096],
            ['grupo', 50],
            ['nota', 3000],
            ['pie', 300],
            ['avisoNoDisponible', 1000],
        ]) {
            if (
                typeof nodo[campo] !== 'string' ||
                nodo[campo].length > maximo ||
                (['titulo', 'grupo'].includes(campo) && !nodo[campo].trim())
            ) {
                errores.push(`${nodo.codigo}: revisa ${campo} (máximo ${maximo} caracteres)`)
            }
        }
        if (
            !['activo', 'pendiente', 'retirado'].includes(nodo.estado) ||
            (TRAMITES_PENDIENTES.includes(nodo.codigo) && nodo.estado !== 'pendiente')
        ) {
            errores.push(
                `${nodo.codigo}: estado no permitido; los trámites requieren implementación técnica antes de activarse`,
            )
        }
        if (
            typeof nodo.area !== 'string' ||
            !['', 'produccion', 'mantenimiento', 'limpieza'].includes(nodo.area)
        ) {
            errores.push(`${nodo.codigo}: área no válida`)
        }
        for (const campo of ['redireccion', 'continuacion']) {
            if (
                typeof nodo[campo] !== 'string' ||
                (nodo[campo] && !/^[A-Z][0-9]{2}$/.test(nodo[campo]))
            ) {
                errores.push(`${nodo.codigo}: conexión no válida`)
            }
        }
        if (!Array.isArray(nodo.opciones) || nodo.opciones.length > 12) {
            errores.push(`${nodo.codigo}: admite hasta 12 opciones`)
            continue
        }
        const numeros = new Set()
        for (const opcion of nodo.opciones) {
            if (
                !opcion ||
                typeof opcion.numero !== 'string' ||
                !/^([0-9]|[1-9][0-9])$/.test(opcion.numero) ||
                numeros.has(opcion.numero) ||
                typeof opcion.etiqueta !== 'string' ||
                !opcion.etiqueta.trim() ||
                opcion.etiqueta.length > 180 ||
                typeof opcion.destino !== 'string' ||
                !/^[A-Z][0-9]{2}$/.test(opcion.destino)
            ) {
                errores.push(
                    `${nodo.codigo}: revisa números únicos, etiquetas y destinos de las opciones`,
                )
            }
            numeros.add(opcion?.numero)
        }
        if (
            `${nodo.texto}\n${nodo.opciones.map((opcion) => `${opcion?.numero}. ${opcion?.etiqueta}`).join('\n')}\n${nodo.pie}`
                .length > 4096
        ) {
            errores.push(`${nodo.codigo}: el mensaje completo supera 4096 caracteres`)
        }
        if (nodo.estado === 'activo' && (typeof nodo.texto !== 'string' || !nodo.texto.trim())) {
            errores.push(`${nodo.codigo}: escribe un mensaje para el usuario`)
        }
    }
    if (
        !['M00', 'V00', 'H00'].every((codigo) =>
            configuracion.nodos.some((nodo) => nodo?.codigo === codigo && nodo.estado === 'activo'),
        )
    ) {
        errores.push('Conserva M00, V00 y H00 activos para el menú, las vacantes y ASESOR')
    }
    if (
        !Array.isArray(configuracion.areas) ||
        configuracion.areas.length !== 3 ||
        !configuracion.turnos ||
        typeof configuracion.turnos !== 'object' ||
        Array.isArray(configuracion.turnos)
    ) {
        errores.push('La configuración de áreas y turnos está incompleta')
    } else {
        for (const base of AREAS_MAESTRO) {
            const area = configuracion.areas.find((fila) => fila?.clave === base.clave)
            if (!area || area.nodo !== base.nodo || typeof area.activo !== 'boolean') {
                errores.push(`Conserva la identidad del área ${base.nombre}`)
            }
        }
        const controles = [...configuracion.areas, ...Object.values(configuracion.turnos)]
        for (const control of controles) {
            if (
                !control ||
                typeof control.activo !== 'boolean' ||
                [control.vigenteDesde, control.vigenteHasta].some(
                    (valor) =>
                        valor !== null &&
                        (typeof valor !== 'string' ||
                            !/Z$/.test(valor) ||
                            !Number.isFinite(Date.parse(valor))),
                ) ||
                (control.vigenteDesde &&
                    control.vigenteHasta &&
                    control.vigenteDesde >= control.vigenteHasta)
            ) {
                errores.push(
                    'Revisa disponibilidad y fechas UTC: el fin debe ser posterior al inicio',
                )
            }
        }
        for (const codigo of Object.keys(TURNOS_MAESTRO)) {
            if (!configuracion.turnos[codigo]) {
                errores.push(`Falta el control del turno ${codigo}`)
            }
        }
        if (
            Object.keys(configuracion.turnos).some(
                (codigo) => !Object.hasOwn(TURNOS_MAESTRO, codigo),
            )
        ) {
            errores.push('Los controles de turno deben conservar sus códigos originales')
        }
    }
    if (!errores.length) {
        const menu = configuracion.nodos.find((nodo) => nodo.codigo === 'M00')
        const longitudMenu = [
            menu.texto,
            ...menu.opciones.map((opcion) => `${opcion.numero}. ${opcion.etiqueta}`),
            menu.pie,
        ].join('\n').length
        for (const nodo of configuracion.nodos.filter((fila) =>
            ['I00', 'C00'].includes(fila.codigo),
        )) {
            if (longitudMenu + nodo.avisoNoDisponible.length + 2 > 4096) {
                errores.push(`${nodo.codigo}: el aviso y el menú juntos superan 4096 caracteres`)
            }
        }
    }
    return [...new Set(errores)]
}

export function revisarConexionesFlujo(configuracion) {
    const errores = []
    const avisos = []
    const nodos = new Map(configuracion.nodos.map((nodo) => [nodo.codigo, nodo]))
    const entradas = new Set(['M00', 'H00'])
    for (const nodo of configuracion.nodos) {
        const destinos = [
            ...nodo.opciones.map((opcion) => opcion.destino),
            nodo.redireccion,
            nodo.continuacion,
        ].filter(Boolean)
        for (const destino of destinos) {
            entradas.add(destino)
            if (!nodos.has(destino)) {
                errores.push(`${nodo.codigo} conecta con ${destino}, que no existe`)
            }
            if (
                nodo.estado === 'activo' &&
                nodos.has(destino) &&
                nodos.get(destino).estado === 'pendiente' &&
                !['I00', 'C00'].includes(destino)
            ) {
                errores.push(`${nodo.codigo}: conecta con ${destino}, que no está activo`)
            }
        }
        if (nodo.estado === 'activo' && nodo.continuacion) {
            errores.push(
                `${nodo.codigo}: las conexiones automáticas solo se muestran como referencia en trámites pendientes`,
            )
        }
        if (nodo.estado === 'retirado') {
            const visitados = new Set([nodo.codigo])
            let siguiente = nodo.redireccion
            while (siguiente && nodos.get(siguiente)?.estado === 'retirado') {
                if (visitados.has(siguiente)) {
                    errores.push(`${nodo.codigo}: hay un ciclo de redirecciones`)
                    break
                }
                visitados.add(siguiente)
                siguiente = nodos.get(siguiente).redireccion
            }
            if (!siguiente || (nodos.has(siguiente) && nodos.get(siguiente).estado !== 'activo')) {
                errores.push(`${nodo.codigo}: redirige a un paso activo`)
            }
        }
    }
    for (const nodo of configuracion.nodos) {
        if (nodo.estado === 'activo' && !entradas.has(nodo.codigo)) {
            avisos.push(
                `${nodo.codigo} no tiene una entrada numérica; revisa cómo llegará el usuario`,
            )
        }
    }
    return { errores: [...new Set(errores)], avisos }
}

export function compilarFlujo(configuracion) {
    configuracion = quitarNodosRetirados(configuracion)
    const nodos = Object.fromEntries(
        configuracion.nodos
            .filter((nodo) => nodo.estado === 'activo')
            .map((nodo) => [
                nodo.codigo,
                {
                    titulo: nodo.titulo,
                    texto: nodo.texto,
                    pie: nodo.pie,
                    area: nodo.area,
                    habilitado: nodo.habilitado !== false,
                    opciones: nodo.opciones.map((opcion) => [
                        opcion.numero,
                        opcion.etiqueta,
                        opcion.destino,
                    ]),
                },
            ]),
    )
    const opcionesVacantes =
        configuracion.nodos.find((nodo) => nodo.codigo === 'V00')?.opciones || []
    const areas = configuracion.areas.map((area) => {
        const opcion = opcionesVacantes.find((fila) => fila.destino === area.nodo)
        return {
            ...area,
            activo: !!nodos[area.nodo] && nodos[area.nodo].habilitado && !!opcion,
            opcion: opcion?.numero || area.opcion,
            nombre: opcion?.etiqueta || area.nombre,
        }
    })
    const turnos = Object.fromEntries(
        Object.entries(configuracion.turnos).map(([codigo, control]) => [
            codigo,
            { ...control, activo: !!nodos[codigo] && nodos[codigo].habilitado },
        ]),
    )
    const redirecciones = {
        ...REDIRECCIONES_HISTORICAS,
        ...Object.fromEntries(
            configuracion.nodos
                .filter((nodo) => nodo.estado === 'retirado')
                .map((nodo) => [nodo.codigo, nodo.redireccion]),
        ),
    }
    const avisosPendientes = Object.fromEntries(
        configuracion.nodos
            .filter((nodo) => TRAMITES_PENDIENTES.includes(nodo.codigo))
            .map((nodo) => [nodo.codigo, nodo.avisoNoDisponible]),
    )
    return { nodos, areas, turnos, redirecciones, avisosPendientes }
}
