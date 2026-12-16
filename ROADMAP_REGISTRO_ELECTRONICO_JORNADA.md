# ROADMAP — Registro electrónico de la jornada (Control de Asistencias)

Fecha: 2026-12-16 · Estado: **arranque el 1 de enero de 2027 con ambos patrones; aviso de privacidad y Fases 1 a 6 construidos y verificados en local, sin desplegar** · Norma: Disposiciones de la STPS sobre el Registro Electrónico de la Jornada Laboral (DOF 16/12/2026) · Fecha límite para UNILABOR como empresa mediana (51 a 250 personas): **1 de enero de 2029**.

## 1. Objetivo

Cubrir lo que falta en Control de Asistencias para cumplir la norma, sin rehacer lo que ya funciona: identificación por reloj, checadas inalterables, cola sin internet, incidencias y vacaciones.

## 2. Resumen de fases

| Fase | Resultado | Disposición | Depende de |
|---|---|---|---|
| 0. Operación | Todos con turno, número y checadas a su nombre; aviso de privacidad entregado | 4.ª I, 10.ª, 11.ª | RH |
| 1. Datos obligatorios | CURP y datos del patrón completos | 4.ª II y III | — |
| 2. Jornada completa y trazable | Horas ordinarias, extra y descansos reales, con historial | 4.ª I, 7.ª III | Fase 0 (turnos) |
| 3. Documento para la autoridad | PDF, CSV y JSON con folio y sello verificable | 3.ª, 7.ª V, 9.ª | Fases 1 y 2 |
| 4. Mi asistencia | El colaborador consulta y pide aclaraciones | 6.ª, 11.ª III | Fase 2 |
| 5. Privacidad y conservación | Biométricos protegidos y reglas de conservación | 7.ª IV, 8.ª, 10.ª | Plazo legal confirmado por Jurídico |
| 6. Contingencia | Registro continuo ante fallas | 7.ª VI | — |

Cada fase se puede desplegar por separado.

### Arranque del 1 de enero de 2027

La norma da hasta 2029; UNILABOR arranca antes, con ambos patrones desde el primer día.

| Debe estar listo antes del arranque | Quién |
|---|---|
| Aviso de privacidad publicado y firmado (Parámetros → Privacidad) | Jurídico y RH; el desarrollo está en local |
| Turno vigente, número y checadas vinculadas de todos (Fase 0) | RH |
| Relojes conectados en las demás sucursales (Fase 0) | Sistemas |
| Patrones y patrón de cada colaborador con inicio 1-ene-2027; CURP (Fase 1) | Desarrollo y RH |

Las fases 2 a 6 siguen después del arranque. Los registros se guardan desde el primer día, así que los documentos de la Fase 3 podrán cubrir desde el 1 de enero.

## 3. Reglas de diseño para todas las pantallas

Se usan las piezas actuales del módulo:

- **Color del módulo** (`moduleVisuals.ts`), también en el foco de los campos.
- **Encabezado de página** igual al de Días y Checadas: título con ícono, resumen y botones a la derecha.
- **Altas, edición y detalle** en drawer (`schedule/DrawerShell`); confirmaciones con el modal del sistema, nunca diálogos del navegador.
- **Secciones** en pestañas con `?tab=`, como Parámetros y Vacaciones.
- **Campos:** `DateField` y `MonthField` para fechas, `Toggle` en lugar de checkbox, `SearchableSelect` con más de 10 opciones, misma altura por fila (42 px).
- **Tablas:** nombre en un renglón, sin desplazamiento horizontal, paginación solo si hace falta, búsqueda sin acentos.
- **Estados vacío, cargando y error con Reintentar** en cada vista.
- **Textos cortos** y acciones con ícono y tooltip.

## 4. Fases

### Fase 0 · Operación (casi sin código)

| Acción | Dónde se hace hoy |
|---|---|
| Asignar turno vigente a todos, en todas las sucursales y puestos (hoy 2 personas) | Calendario |
| Confirmar números con la lista del reloj o de RH y habilitar (hoy 40 de 88) | Colaboradores |
| Vincular las 748 checadas sin dueño | Checadas, una por una |
| Publicar el aviso de privacidad y recabar la firma | Parámetros → Privacidad; cada colaborador firma en Mis vacaciones |
| Conectar los relojes de las demás sucursales | Relojes |

**Único desarrollo (construido en local, 2026-12-16):** al guardar el número en la ficha, SafeDoc ofrece vincular las checadas anteriores de ese número, que llegaron sin dueño. Pide confirmar de quién son, porque una checada se vincula una sola vez. Quien ya tiene su número lo hace desde el aviso de su ficha. Las checadas nuevas se vinculan solas, como hasta ahora.

**Terminada cuando:** no hay checadas sin dueño de personal activo y todo el personal activo tiene turno y número.

### Fase 1 · Datos obligatorios

**Construida en local (2026-12-16), sin desplegar.** No incluye la importación desde Excel: los colaboradores ya están en SafeDoc y el patrón se asigna a varias personas a la vez. Se agrega solo si RH la pide.

**Pantallas**
- **Parámetros → pestaña nueva «Patrones»:** los dos patrones de UNILABOR, con tipo (persona física o moral), nombre o razón social, RFC y registro patronal. Alta y edición en drawer; un patrón con colaboradores no se elimina, se desactiva.
- **Colaboradores → ficha → Datos de asistencia:** patrón del colaborador y CURP, con validación de formato y dígito verificador. En consulta, la CURP se muestra parcialmente oculta.
- **Colaboradores → tabla, filtro y chips:** filtro por patrón y chips «Sin patrón» y «Sin CURP». Patrón y sucursal son independientes: en una sucursal puede haber personal de ambos.
- **Colaboradores → Asignar patrón:** selección de varias personas con toggles, con el mismo modal de «Habilitar».

**Datos y permisos:** columna `curp` en `attendance.employee_profiles` (única; no en `public.employees`, para que no salga en otros módulos), tabla `attendance.employers` y tabla `attendance.employee_employers` con fecha de inicio y fin. Si alguien cambia de patrón, sus registros anteriores conservan el que tenía. Ver la CURP completa requiere el permiso `ATTENDANCE.IDENTITY.MANAGE` y queda en la bitácora.

**Terminada cuando:** el 100 % de los activos tiene CURP válida y un patrón vigente.

### Fase 2 · Jornada completa y trazable

**Pantallas**
- **Días → tabla:** horas ordinarias y extra separadas. Si el tiempo excede el turno sin autorización, se muestra a RH como «Excedente sin autorizar», no como hora extra.
- **Parámetros → Reglas → «Horas extra»:** regla global, con «Solo autorizadas» por defecto o «Automáticas».
- **Colaboradores → ficha:** «Usar regla global» (por defecto), «Solo autorizadas» o «Automáticas». La regla individual tiene prioridad; sin ella aplica la global.
- **Días → acción «Historial»:** drawer con cada versión del resultado: qué cambió, cuándo, quién o qué proceso, y el motivo.
- **Días → «Autorizar extra»:** drawer que crea la incidencia que ya usa el motor.
- **Turnos:** indicar si el descanso se descuenta fijo o se toma de las checadas de descanso.
- **Parámetros → Reglas:** límite semanal de horas por año, conforme a la reducción de la jornada.

**Cálculo**
- Solo cuenta como hora extra lo que permite la regla vigente del colaborador. El excedente queda guardado y visible para RH, porque la entrada y la salida reales lo muestran de cualquier forma.
- Un cambio de regla aplica desde su fecha; no recalcula periodos anteriores.
- Contar también las horas trabajadas en festivo y en descanso.

**Datos**
- Tabla `attendance.daily_result_versions`, de solo inserción y protegida por trigger como las checadas. Se guarda una versión únicamente si el resultado cambió.
- En checadas e incidencias, la bitácora se escribe en la misma transacción: si no se puede registrar quién lo hizo, la acción no procede.

**Terminada cuando:** recalcular un día deja visible el resultado anterior y las horas extra coinciden con casos revisados por RH.

### Fase 3 · Documento para la autoridad

**Pantalla nueva:** Operación → **«Registro de jornada»** (`/attendance/labor-record`), con dos pestañas.
- **Generar:** patrón (obligatorio), periodo, sucursal y colaborador; vista previa y aviso de datos faltantes (CURP, patrón, checadas pendientes). Botones PDF, CSV y JSON.
- **Emitidos:** folio, periodo, alcance, quién lo generó, descarga y verificación.

Cada documento corresponde a un solo patrón.

**Contenido por persona y día:** patrón, RFC o registro patronal; nombre, CURP, puesto; fecha, entrada, salida, descansos, horas ordinarias, horas extra e incidencias. Las correcciones se indican con su historial.

**Autenticidad:** cada emisión guarda una copia fija de los datos, su folio y un sello calculado con una llave del servidor. «Verificar» recibe el archivo y responde si es idéntico al emitido. Una corrección posterior genera un folio nuevo y no altera el anterior.

**Datos y permisos:** tabla `attendance.labor_record_exports` y permiso `ATTENDANCE.LABOR_RECORD.EXPORT`. Emisión y descarga quedan en la bitácora.

**Terminada cuando:** los tres formatos tienen los mismos datos y un archivo alterado no pasa la verificación.

### Fase 4 · Mi asistencia

**Colaborador:** página **«Mi asistencia»** (`/rh/my-attendance`), junto a «Mis vacaciones» y con su mismo estilo.
- Encabezado con foto, sucursal y resumen del mes: días, horas ordinarias, horas extra y pendientes.
- Calendario mensual; al tocar un día se abre un drawer con checadas, turno y resultado.
- Botón **«Pedir aclaración»** en el drawer: qué ocurrió, hora correcta, comentario y archivo opcional. Muestra la fecha límite y los días que quedan.
- «Mis aclaraciones» con su estado y la respuesta de RH.
- Descarga de su registro mensual en PDF (Fase 3).
- Ayuda breve de uso, que sirve de apoyo a la capacitación.

**RH:** **Incidencias → pestaña nueva «Aclaraciones»**, con contador de pendientes. El drawer muestra la solicitud junto a las checadas del día y permite aceptar o rechazar con motivo. Aceptar crea la checada manual o la incidencia; nunca modifica la original. El colaborador recibe aviso.

**Parámetros → Reglas → «Aclaraciones»:** cantidad de días y tipo, naturales o hábiles. Por defecto, **15 días hábiles**. Los hábiles se cuentan con los días laborables del módulo (lunes a sábado) y sin festivos. No admite menos de 15 días, que es lo que fija la norma.

**Datos y permisos:** tabla `attendance.clarifications` y permiso `ATTENDANCE.SELF.RECORDS`, limitado a los registros propios.

**Terminada cuando:** nadie puede ver registros ajenos y una aclaración aceptada se refleja en el día con su historial.

### Fase 5 · Privacidad y conservación

**Construido en local (2026-12-16):** el aviso se publica por versiones en Parámetros → Privacidad, con la lista de firmados y pendientes. Cada colaborador lo firma en «Mis vacaciones». RH decide si la falta de firma bloquea las solicitudes y desde qué día (sugerido: 15 días después de publicar), y puede cambiarlo sin pedir otra firma. Desde esa fecha, sin firma la solicitud lleva candado en la pantalla y en el servidor; al firmar desaparecen el aviso y el candado. Una versión nueva vuelve a pedir firma. Sin aviso publicado no hay candado. Las solicitudes que captura RH no lo exigen.

**Construido en local (2026-12-16), además del aviso:**
- Desde la fecha de bloqueo, sin firma no se guarda la foto, no se captura rostro ni huella y la persona no se da de alta en el reloj. Quien ya está en el reloj sigue checando. Al firmar, la sincronización automática lo da de alta.
- Fotos de rostro y de checadas cifradas en disco; las anteriores las cifra el proceso nocturno. Abrir una foto queda en la bitácora; las miniaturas de la lista no.
- Conservación no pide «años a conservar»: checadas, resultados y bitácora no se borran nunca, lo que supera el mínimo legal.
- Plazo inicial para eliminar biométricos: 30 días, por confirmar con Jurídico. Los respaldos del servidor conservan la foto hasta que roten.
- Restauración de respaldo probada en local: mismos conteos y triggers. Falta probarla con un respaldo de producción.

**Pantallas**
- **Ficha del colaborador:** estado del aviso de privacidad, con versión y fecha de firma.
- **Colaboradores → chip «Sin aviso firmado».**
- **Captura de foto o huella:** bloqueada si no hay aviso firmado del patrón vigente. También se bloquea enviar a esa persona al reloj.
- **Solo rostro o huella:** las checadas con tarjeta o PIN entran a revisión de RH. La captura manual y la de contingencia siguen disponibles, porque la norma exige un registro alternativo.
- **Parámetros → pestaña «Conservación»:** años a conservar, con mínimo legal, plazo configurable para eliminar biométricos tras la baja y listado de bajas con fecha de cumplimiento.

**Seguridad:** fotos cifradas en disco y registro de quién abre la foto completa.

**Al causar baja:** el expediente de asistencias se desactiva solo, la persona se retira del reloj con su rostro y huella, y su foto se elimina al cumplirse el plazo legal. Queda constancia de la eliminación (fecha, responsable y motivo), sin la imagen.

**Conservación:** checadas, resultados y bitácora no se borran; la eliminación aplica únicamente a los biométricos. RH confirma cada eliminación desde el listado. Se verifica además que la base tenga respaldos y que se puedan restaurar.

**Terminada cuando:** no se puede capturar un biométrico nuevo fuera de la regla definida y hay una restauración de respaldo probada.

### Fase 6 · Contingencia

**Construido en local (2026-12-16):** Checadas → Contingencia. La hoja firmada es obligatoria; la captura no se edita ni se borra y no admite repetir las mismas horas.

- **Checadas → «Capturar contingencia»:** registro de varias personas a la vez por corte de luz o falla del reloj, con motivo, hora original y la hoja firmada como evidencia.
- **Hoja de contingencia** en PDF por sucursal, para imprimirla antes de que haga falta.

**Terminada cuando:** un simulacro sin reloj queda completo en el sistema con su evidencia.

## 5. Decisiones cerradas (2026-12-16)

| # | Decisión |
|---|---|
| 1 | Dos patrones: una persona física y una persona moral. Sus colaboradores están repartidos entre las sucursales |
| 2 | Hora extra solo autorizada. Configurable de forma global e individual; sin regla individual aplica la global |
| 3 | Plazo de aclaración configurable en cantidad y tipo de días. Por defecto, 15 hábiles |
| 4 | Aviso de privacidad firmado obligatorio. Registro solo biométrico: rostro o huella |
| 5 | Tras la baja, el biométrico se elimina conforme a la ley y el expediente de asistencias se desactiva. Es una excepción a la regla de no borrar evidencia |
| 6 | No hay teletrabajo; la 11.ª II no aplica |
| 7 | Registran todos, en todas las sucursales, sin usar las excepciones |
| 8 | Arranque el 1 de enero de 2027 con ambos patrones |
| 9 | El plazo para eliminar biométricos es configurable |
| 10 | El aviso se firma en Mis vacaciones; sin firma no se puede solicitar, desde la fecha de bloqueo que configure RH |

**Por confirmar con Jurídico (no detienen la Fase 1):**
- **Fecha límite:** si el tamaño se mide por patrón, cada uno tendría la suya según su plantilla. El plan toma la más cercana para 88 personas: 1 de enero de 2029.
- **Valor inicial del plazo para eliminar biométricos** después de la baja (Fase 5).
- **Candado en vacaciones:** las vacaciones son un derecho de la LFT; condicionar la solicitud a la firma puede impugnarse y restar validez al consentimiento.
- **Aviso único o uno por patrón:** hoy el sistema publica un solo aviso vigente para todos; debe nombrar a ambos patrones.
- **Qué hacer si alguien no firma el aviso,** ya que sin firma no hay rostro ni huella (Fase 5).

## 6. Consideraciones técnicas

- La base de producción es PostgreSQL 10.9: triggers con `EXECUTE PROCEDURE` y sin columnas generadas.
- Horas en SQL siempre con `sqlTimeZone()`; nunca `America/Mexico_City` directo.
- Migraciones aditivas. Cada fase lleva pruebas y despliegue con autorización expresa.
- Las pantallas nuevas agregan su permiso por opción del menú, como en Calidad y Desempeño analítico.

## 7. Fuera de alcance

Adecuar contratos, redactar el aviso de privacidad, impartir la capacitación, y calcular nómina o pago de horas extra.
