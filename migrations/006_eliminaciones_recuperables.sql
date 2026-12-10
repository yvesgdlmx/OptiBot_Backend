ALTER TABLE usuarios MODIFY COLUMN rol ENUM('admin', 'reclutador', 'programador') NOT NULL DEFAULT 'reclutador';

ALTER TABLE conversaciones ADD COLUMN eliminado_en DATETIME(3) NULL;

CREATE TABLE solicitudes_eliminacion (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    conversacion_id BIGINT UNSIGNED NOT NULL,
    solicitante_id BIGINT UNSIGNED NOT NULL,
    motivo VARCHAR(1000) NOT NULL,
    estado ENUM('pendiente', 'ejecutada', 'rechazada', 'restaurada') NOT NULL DEFAULT 'pendiente',
    creado_en DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    actualizado_en DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    KEY ix_solicitud_estado (estado, creado_en),
    CONSTRAINT fk_solicitud_conversacion FOREIGN KEY (conversacion_id) REFERENCES conversaciones(id),
    CONSTRAINT fk_solicitud_solicitante FOREIGN KEY (solicitante_id) REFERENCES usuarios(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE eventos_eliminacion (
    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
    solicitud_id BIGINT UNSIGNED NOT NULL,
    usuario_id BIGINT UNSIGNED NULL,
    accion ENUM('solicitada', 'eliminada', 'rechazada', 'restaurada', 'reactivada') NOT NULL,
    motivo VARCHAR(1000) NOT NULL,
    creado_en DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    CONSTRAINT fk_evento_solicitud FOREIGN KEY (solicitud_id) REFERENCES solicitudes_eliminacion(id),
    CONSTRAINT fk_evento_actor FOREIGN KEY (usuario_id) REFERENCES usuarios(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
