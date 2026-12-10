ALTER TABLE mensajes MODIFY COLUMN procesamiento ENUM('recibido', 'pendiente', 'enviando', 'aceptado', 'fallido', 'incierto', 'simulado', 'cancelado') NOT NULL;
