import ExcelJS from 'exceljs'

export async function generarExcelReporte(filas) {
    const libro = new ExcelJS.Workbook()
    const hoja = libro.addWorksheet('Reporte de atencion')
    hoja.columns = [
        { header: 'Candidato', key: 'candidato', width: 34 },
        { header: 'Vacante', key: 'vacante', width: 24 },
        { header: 'Reclutador', key: 'reclutador', width: 32 },
        { header: 'Primera respuesta (min)', key: 'respuesta', width: 26 },
        { header: 'Ultimo cierre (Guadalajara)', key: 'cierre', width: 34 },
    ]
    const fecha = new Intl.DateTimeFormat('es-MX', {
        dateStyle: 'short',
        timeStyle: 'short',
        timeZone: 'America/Mexico_City',
    })
    for (const fila of filas) {
        hoja.addRow({
            candidato: fila.candidato,
            vacante: fila.vacante,
            reclutador: fila.reclutador,
            respuesta:
                fila.primeraRespuestaSegundos === null
                    ? 'Sin datos'
                    : fila.primeraRespuestaSegundos / 60,
            cierre: fila.cierre ? fecha.format(new Date(fila.cierre)) : 'Sin cierre',
        })
    }
    hoja.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } }
    hoja.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF2563EB' } }
    hoja.getRow(1).height = 26
    hoja.getColumn('respuesta').numFmt = '0.00'
    hoja.views = [{ state: 'frozen', ySplit: 1 }]
    hoja.autoFilter = 'A1:E1'
    return libro.xlsx.writeBuffer()
}
