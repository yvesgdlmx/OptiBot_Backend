ALTER TABLE solicitudes_eliminacion
    DROP FOREIGN KEY fk_solicitud_conversacion,
    MODIFY COLUMN conversacion_id BIGINT UNSIGNED NULL,
    ADD COLUMN numero_empresa_id VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NULL,
    ADD COLUMN tipo ENUM('recuperable', 'definitiva') NOT NULL DEFAULT 'recuperable';

UPDATE solicitudes_eliminacion s INNER JOIN conversaciones c ON c.id = s.conversacion_id
SET s.numero_empresa_id = c.numero_empresa_id;

ALTER TABLE solicitudes_eliminacion
    MODIFY COLUMN numero_empresa_id VARCHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
    ADD CONSTRAINT fk_solicitud_conversacion FOREIGN KEY (conversacion_id) REFERENCES conversaciones(id) ON DELETE SET NULL;

CREATE TABLE huellas_mensajes_eliminados (
    huella CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY,
    creado_en DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
