// Contenido del documento OptiBot_Flujo_Maestro_v3, 04 de diciembre de 2026.
// Las notas IT y los pendientes de liberacion no son mensajes para WhatsApp.
export const AREAS_MAESTRO = [
    { opcion: '1', clave: 'produccion', nombre: 'Producción', nodo: 'P00' },
    { opcion: '2', clave: 'mantenimiento', nombre: 'Mantenimiento', nodo: 'T00' },
    { opcion: '3', clave: 'limpieza', nombre: 'Intendencia', nodo: 'L00' },
]

// Estos controles son configuracion interna hasta acordar la administracion por RH.
// Las fechas de vigencia son ISO UTC o null. Desactivar no cambia las opciones restantes.
export const TURNOS_MAESTRO = {
    P01: { activo: true, vigenteDesde: null, vigenteHasta: null },
    P02: { activo: true, vigenteDesde: null, vigenteHasta: null },
    P04: { activo: true, vigenteDesde: null, vigenteHasta: null },
    P05: { activo: true, vigenteDesde: null, vigenteHasta: null },
    T01: { activo: true, vigenteDesde: null, vigenteHasta: null },
    T02: { activo: true, vigenteDesde: null, vigenteHasta: null },
    L01: { activo: true, vigenteDesde: null, vigenteHasta: null },
    L02: { activo: true, vigenteDesde: null, vigenteHasta: null },
    L04: { activo: true, vigenteDesde: null, vigenteHasta: null },
    L05: { activo: true, vigenteDesde: null, vigenteHasta: null },
}

const opcionesTurno = (prefijo, requisitos, postulacion) => ({
    1: requisitos,
    2: postulacion,
    3: `${prefijo}00`,
    4: 'M00',
})
const menuTurno =
    '1. Consultar requisitos\n2. ¿Cómo postularme?\n3. Consultar otro turno\n4. Menú principal'
const menuTecnico = '1. Requisitos\n2. ¿Cómo postularme?\n3. Otro turno\n4. Menú principal'

export const NODOS_MAESTRO = {
    M00: {
        titulo: 'Menú principal',
        texto: '¡Hola! Bienvenido(a) a Laboratorio Optimex. Soy OptiBot, tu asistente virtual. ¿En qué podemos ayudarte hoy?',
        opciones: [
            ['1', 'Vacantes disponibles', 'V00'],
            ['2', 'Información sobre el proceso de contratación', 'P20'],
            ['3', 'Notificar una incapacidad', 'I00'],
            ['4', 'Solicitar una constancia laboral', 'C00'],
            ['5', 'Contactar a Recursos Humanos', 'H00'],
        ],
    },
    V00: {
        titulo: 'Vacantes',
        texto: '¡Conoce nuestras vacantes disponibles! ¿En qué área te gustaría trabajar?',
    },
    P00: {
        titulo: 'Producción: información general',
        area: 'produccion',
        texto: 'OPERADOR DE PRODUCCIÓN\nEmpleo permanente, no temporal. Turnos fijos, no rotativos. Pago semanal.\nPrimer mes: $2,226.00 + $222.60 en vales de despensa.\nPlanta: $2,310.00 + $231.00 en vales de despensa.\nPrestaciones superiores: vales 10%, fondo de ahorro 10%, bono de puntualidad, bonos de productividad, bono de capacitación, capacitación pagada, día de cumpleaños y regalía de armazón. Bono de permanencia: $1,000.00. Bono por recomendado: $3,000.00.\nPrestaciones de ley: IMSS, INFONAVIT, FONACOT, vacaciones, prima vacacional, aguinaldo y PTU.\n¿Qué turno te interesa?',
        opciones: [
            ['1', 'Matutino', 'P01'],
            ['2', 'Vespertino', 'P02'],
            ['3', 'Nocturno lunes a viernes', 'P04'],
            ['4', 'Nocturno fin de semana', 'P05'],
            ['0', 'Menú principal', 'M00'],
        ],
    },
    P01: {
        titulo: 'Producción: matutino',
        area: 'produccion',
        texto: `Lunes a sábado, 06:30 a 14:22 h. Descanso: domingo. Turno fijo, empleo permanente.\n${menuTurno}`,
        rutas: opcionesTurno('P', 'P10', 'P20'),
    },
    P02: {
        titulo: 'Producción: vespertino',
        area: 'produccion',
        texto: `Lunes a sábado, 14:25 a 21:30 h. Descanso: domingo. Turno fijo, empleo permanente.\n${menuTurno}`,
        rutas: opcionesTurno('P', 'P10', 'P20'),
    },
    P04: {
        titulo: 'Producción: nocturno regular',
        area: 'produccion',
        texto: `Lunes a viernes de 22:00 a 06:00 h del día siguiente. Sin entrada sábado y domingo. Turno fijo.\n${menuTurno}`,
        rutas: opcionesTurno('P', 'P10', 'P20'),
    },
    P05: {
        titulo: 'Producción: nocturno fin de semana',
        area: 'produccion',
        texto: `Viernes, sábado y lunes: 22:00 a 06:00 h. Domingo: 20:00 a 06:00 h. Las salidas son al día siguiente. Sin entrada martes, miércoles y jueves. Turno fijo.\n${menuTurno}`,
        rutas: opcionesTurno('P', 'P10', 'P20'),
    },
    P10: {
        titulo: 'Producción: requisitos',
        area: 'produccion',
        texto: 'Experiencia mínima de un año en producción; habilidad manual, trabajo en equipo, manejo básico de herramientas y organización. Documentación: RFC, certificado de secundaria e INE vigente.\n1. ¿Cómo postularme?\n2. Otro turno\n3. Menú principal',
        rutas: { 1: 'P20', 2: 'P00', 3: 'M00' },
    },
    P20: {
        titulo: 'Postulación presencial',
        texto: 'Preséntate con tu solicitud de empleo elaborada y copia de INE, de lunes a viernes de 10:00 a 14:00 y de 16:00 a 17:00 h.\nCapulín #1986, Col. Los Robles, Zapopan, Jalisco. ¡Te esperamos!\n1. Consultar vacantes\n2. Menú principal',
        rutas: { 1: 'V00', 2: 'M00' },
    },
    T00: {
        titulo: 'Técnico en mantenimiento',
        area: 'mantenimiento',
        texto: 'Sueldo mensual: $16,500.00. Bonos de productividad semanales conforme a las políticas generales; bono KPI semanal según desempeño individual evaluado por el jefe directo. Bono por recomendado: $3,000.00. Prestaciones de ley y superiores. No aplica bono de permanencia.\n¿Qué turno te interesa?',
        opciones: [
            ['1', 'Vespertino', 'T01'],
            ['2', 'Nocturno de fin de semana', 'T02'],
            ['0', 'Menú principal', 'M00'],
        ],
    },
    T01: {
        titulo: 'Mantenimiento: vespertino',
        area: 'mantenimiento',
        texto: `Lunes a sábado de 14:25 a 21:30 h.\n${menuTecnico}`,
        rutas: opcionesTurno('T', 'T10', 'T20'),
    },
    T02: {
        titulo: 'Mantenimiento: fin de semana',
        area: 'mantenimiento',
        texto: `Viernes, sábado y lunes de 22:00 a 06:00 h; domingo de 20:00 a 06:00 h. Salida al día siguiente.\n${menuTecnico}`,
        rutas: opcionesTurno('T', 'T10', 'T20'),
    },
    T10: {
        titulo: 'Mantenimiento: perfil técnico',
        area: 'mantenimiento',
        texto: 'Carrera técnica industrial o afín. La vacante corresponde a un perfil técnico, no de ingeniería. Documentación: RFC, INE vigente y comprobante de carrera técnica. Experiencia en mantenimiento correctivo y preventivo; diagnóstico eléctrico, mecánico, hidráulico, neumático y electromecánico; montaje y desmontaje de componentes, interpretación de planos, instrumentos de medición, automatización y control industrial.\n1. Postularme\n2. Otro turno\n3. Menú principal',
        rutas: { 1: 'T20', 2: 'T00', 3: 'M00' },
    },
    T20: {
        titulo: 'Postulación técnica',
        area: 'mantenimiento',
        texto: 'Envía tu CV al correo Leticia.flores@laboptimex.com.\n1. Vacantes\n2. Menú principal',
        rutas: { 1: 'V00', 2: 'M00' },
    },
    L00: {
        titulo: 'Intendencia',
        area: 'limpieza',
        texto: 'INTENDENCIA\nPago semanal: $2,310.00 + $231.00 en vales de despensa.\nPrestaciones superiores: vales 10%, fondo de ahorro 10%, bono de puntualidad, día de cumpleaños y regalía de armazón. Bono de permanencia: $1,000.00. Bono por recomendado: $3,000.00.\nPrestaciones de ley: IMSS, INFONAVIT, FONACOT, vacaciones, prima vacacional, aguinaldo y PTU.\n¿Qué turno te interesa?',
        opciones: [
            ['1', 'Matutino', 'L01'],
            ['2', 'Vespertino', 'L02'],
            ['3', 'Nocturno lunes a viernes', 'L04'],
            ['4', 'Nocturno fin de semana', 'L05'],
            ['0', 'Menú principal', 'M00'],
        ],
    },
    L01: {
        titulo: 'Intendencia: matutino',
        area: 'limpieza',
        texto: `Lunes a sábado, 06:30 a 14:22 h. Descanso: domingo.\n${menuTurno}`,
        rutas: opcionesTurno('L', 'L10', 'P20'),
    },
    L02: {
        titulo: 'Intendencia: vespertino',
        area: 'limpieza',
        texto: `Lunes a sábado, 14:25 a 21:30 h. Descanso: domingo.\n${menuTurno}`,
        rutas: opcionesTurno('L', 'L10', 'P20'),
    },
    L04: {
        titulo: 'Intendencia: nocturno regular',
        area: 'limpieza',
        texto: `Lunes a viernes de 22:00 a 06:00 h del día siguiente. Sin entrada sábado y domingo.\n${menuTurno}`,
        rutas: opcionesTurno('L', 'L10', 'P20'),
    },
    L05: {
        titulo: 'Intendencia: nocturno fin de semana',
        area: 'limpieza',
        texto: `Viernes, sábado y lunes: 22:00 a 06:00 h; domingo: 20:00 a 06:00 h. Salidas al día siguiente. Sin entrada martes, miércoles y jueves.\n${menuTurno}`,
        rutas: opcionesTurno('L', 'L10', 'P20'),
    },
    L10: {
        titulo: 'Intendencia: requisitos',
        area: 'limpieza',
        texto: 'Experiencia en intendencia, trabajo en equipo, organización, discreción y disponibilidad para el turno seleccionado. Documentación: RFC, INE vigente y comprobante de estudios (mínimo primaria).\n1. ¿Cómo postularme?\n2. Otro turno\n3. Menú principal',
        rutas: { 1: 'P20', 2: 'L00', 3: 'M00' },
    },
    H00: {
        titulo: 'Contacto con RH',
        texto: 'Tu conversación quedó pendiente de atención por Recursos Humanos. Una persona del equipo te atenderá por este chat.\nNuestro horario de atención es de lunes a viernes de 09:00 a 17:00 h.',
    },
    F00: {
        titulo: 'Faltas e inasistencias',
        texto: 'Si no puedes asistir, comunícalo directamente a tu supervisor. El seguimiento de las faltas corresponde al supervisor de cada área; RH recibe las notificaciones correspondientes. Este chat no sustituye el aviso al supervisor ni justifica una inasistencia.\nEscribe MENÚ para regresar.',
    },
}
