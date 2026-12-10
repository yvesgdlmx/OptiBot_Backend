CREATE TABLE lecturas_conversacion (
    usuario_id BIGINT UNSIGNED NOT NULL,
    conversacion_id BIGINT UNSIGNED NOT NULL,
    ultimo_mensaje_id BIGINT UNSIGNED NOT NULL DEFAULT 0,
    actualizado_en DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    PRIMARY KEY (usuario_id, conversacion_id),
    CONSTRAINT fk_lectura_usuario FOREIGN KEY (usuario_id) REFERENCES usuarios(id),
    CONSTRAINT fk_lectura_conversacion FOREIGN KEY (conversacion_id) REFERENCES conversaciones(id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
