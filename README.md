# Práctica 5.2 · Control sensorial del carrito IoT

[Aplicación en GitHub Pages](https://a-common-person.github.io/practica-5-2-sensores-iot/) · [Swagger de la API](https://vehiculo-iot-erik.duckdns.org/docs)

El teléfono convierte orientación y aceleración en transiciones del catálogo de CONTROL. La unidad de prueba es la **1**. La ESP permanece apagada. El modo local funciona aun cuando AWS esté apagado.

## Primera prueba con el teléfono

1. Abre el sitio HTTPS directamente en el navegador, en posición vertical. Deja **Local · sin envío**. Pulsa **Activar sensores**, concede ambos permisos y comprueba α, β, γ y X, Y, Z. Android y iOS pueden entregar datos distintos. En iOS los permisos se solicitan al pulsar el botón. Los guiones indican datos ausentes.
2. Sujeta el teléfono en una postura cómoda, quieto al menos medio segundo, y pulsa **Calibrar neutral**. Mantén presionado **Mantener habilitado** durante 250 ms en neutral. Inclina hacia delante y vuelve al centro. Deben figurar Avanzar (1) y DETENER (9) en la consola.
3. Para publicar, selecciona **AWS · registro RDS sin ESP** e inicia sesión con tu cuenta CONTROL autorizada para la unidad. Espera **WSS Conectado · unidad 1**. Mantén la habilitación y repite el gesto. Consulta el gesto, la solicitud, el HTTP y el evento. Al soltar hay que volver a habilitar en neutral.
4. En **Postman → New → WebSocket**, conecta `wss://vehiculo-iot-erik.duckdns.org/ws/vehiculos/1` antes de mover el teléfono. Deja Postman en la computadora. Cambiar de aplicación en el teléfono desarma el control. Compara el UUID del envío con el de `movimiento`, su código, unidad y hora. El registro conserva el último movimiento propio al llegar un STOP. El primer `estado_actual` es la lectura inicial.
5. Para los controles táctiles, mantén la habilitación con un dedo y el botón con otro. **DETENER** o Escape desarman. Para volver a usar la app después de rotar la pantalla o de ocultar la pestaña, recalibra en vertical.

### Ensayo en escritorio

Sirve la carpeta con Live Server o ejecuta `python -m http.server 5500 --bind 127.0.0.1` y abre `http://127.0.0.1:5500/`. Elige **Simulador de escritorio**, espera medio segundo y calibra. Mantén H y mueve un deslizador con el ratón. Para probar la sacudida, selecciona **Sacudida vertical** en Control del brazo, vuelve a habilitar, centra los tres ejes y pulsa **Sacudir arriba** o **Sacudir abajo** manteniendo H. El simulador genera muestras en el navegador y bloquea el selector AWS. En GitHub Pages el monitor WSS solicita una sesión CONTROL. Al salir del modo AWS se cierra esa conexión.

## Gestos y mandos originales

| Entrada desde la posición calibrada | Comando original | Código |
|---|---|---|
| Inclinar hacia delante / hacia atrás | Avanzar / retroceder | 1 / 2 |
| Inclinar a izquierda / derecha | Avance con una oruga en diagonal izquierda / derecha | 10 / 11 |
| Rotar a izquierda / derecha | Girar la cabina a izquierda / derecha | 4 / 3 |
| Botones Subir / Bajar (predeterminado) | Subir / bajar brazo al mantener el mando | 5 / 6 |
| Inclinación suave hacia delante / atrás (modo solo brazo) | Subir / bajar desde 8° relativos, volver al centro para detener | 5 / 6 |
| Sacudir arriba / abajo y frenar (opcional) | Subir / bajar brazo (pala) | 5 / 6 |
| Volver a neutral / detener | DETENER | 9 |
| Botones de diagonal izquierda / derecha | Diagonal izquierda / derecha | 10 / 11 |
| Botones de velocidad, sonido, luz | Velocidad, sonido, luz | 12 / 13 / 15 |

El mapeo usa los códigos originales y la función mecánica identificada por el operador. Los códigos 7 y 8 carecen de mecanismo físico. El 14 ejecuta la demo integrada y queda fuera del laboratorio de gestos. Los mandos 3 y 4 giran la cabina. Los mandos 10 y 11 hacen avanzar una sola oruga.

Los umbrales iniciales son 10° para β/γ y 15° para α, con histéresis de 3° para desplazamiento y estabilidad de 250 ms. α usa distancia circular. La sacudida usa la componente vertical mundial de la aceleración lineal. Exige una primera fase de al menos 5 m/s² seguida de frenado contrario entre 100 y 300 ms. Produce un pulso de 500 ms y un bloqueo de 800 ms desde el frenado. Si el navegador solo entrega aceleración con gravedad, se muestra la lectura y se deshabilitan las sacudidas. La velocidad angular mide grados/s y no interviene en este mapeo. Los signos y umbrales deben comprobarse en el teléfono utilizado.

## Contratos de AWS

Origen REST `https://vehiculo-iot-erik.duckdns.org`. Origen web permitido `https://a-common-person.github.io`. La aplicación consume el subconjunto de las APIs previas necesario para esta práctica.

| Método y ruta | Autenticación y datos | Resultado utilizado |
|---|---|---|
| GET /health | Pública | 200 con api y database. El indicador RDS usa exclusivamente database |
| POST /auth/login | JSON con correo y password | 200 con access_token. 401 para credenciales rechazadas |
| GET /vehiculos/1 | Bearer | 200 con id_vehiculo, activo y nombre |
| GET /vehiculos/1/comandos | Bearer | 200 con filas que incluyen id_comando, codigo, activo y nombre. 401 sin sesión |
| POST /vehiculos/1/sensores/movimientos | Bearer, JSON con codigo entero e id_evento UUID v4 | 201 con evento movimiento, id_vehiculo, codigo e id_evento. Se muestra el detalle de 403 o 422 |
| WSS /ws/vehiculos/1 | Postman externo: monitor público de la unidad 1. Pages: primera trama JSON con tipo autenticar y token de sesión | estado_actual al suscribirse y eventos posteriores con timestamp. Se correlacionan los propios por UUID, unidad, tipo y código |

El GET de catálogo informa los mandos habilitados para el modelo físico. El registro sensorial requiere un código original activo en el catálogo RDS de la unidad y una sesión con permiso de operación.

El servicio actualiza el estado y escribe el historial en una transacción RDS con origen SENSORES_5_2. Después del commit difunde movimiento con el nombre y código del catálogo, el UUID y la hora. Conserva el indicador conectado registrado en la base. La ESP permanece apagada.

### Fallos y recuperación

- `1006` indica cierre anormal, con varias causas posibles. `1011` indica fallo del servidor. Comprueba primero /health y después el evento inicial en Postman. La app hace hasta tres reintentos con espera creciente y conserva el desarme. El puente Vercel de 5.1 está restringido al origen de esa práctica. Pages abre el canal AWS directo después del login. El servidor espera la trama de autenticación dentro de cinco segundos. Un 4401 indica que falta una sesión válida y un 4403, permisos de lectura.
- Al cruzar dos ejes, el control detiene el movimiento y conserva la habilitación. Al quedar un solo eje estable durante 250 ms, acepta la nueva dirección. La página oculta, un conflicto entre gesto y mando táctil, un sensor perdido o un cierre WSS desarman el control. Si estaba habilitado en AWS, se intenta STOP por REST. Una pérdida de red deja incierta la recepción. Las respuestas HTTP antiguas se ignoran tras STOP. Una orden que ya llegó al servidor podría completarse después. La temporización de motores y el watchdog corresponden al futuro firmware.
- Las credenciales se introducen en el navegador mediante HTTPS. El token queda en memoria. Los eventos remotos se muestran como texto. Las lecturas crudas de sensores permanecen en el teléfono.

## Módulos e integración posterior

| Archivo | Responsabilidad |
|---|---|
| index.html, css/styles.css, favicon.svg, vendor/ | Interfaz móvil y Bootstrap Grid 5.3.3 (MIT) incluido localmente |
| js/config.js | Unidad, URLs, códigos y umbrales |
| js/sensor-manager.js | Permisos y ciclo de vida de las lecturas |
| js/orientation-engine.js | Calibración estable, ángulos relativos, zona muerta y conflictos |
| js/shake-engine.js | Proyección vertical y detección bifásica |
| js/command-controller.js | iniciar, actualizar y detener con un único adaptador de salida |
| js/api-client.js | Login, vehículo, catálogo y publicación REST |
| js/publication.js, js/ws-client.js | Acuses de transporte, correlación y reconexión |
| js/ui.js, js/app.js | Instrumentos, bitácora y conexión de módulos |
| tests/ | Pruebas reproducibles con Node.js 22+ mediante `node --test` |

Al integrar en CONTROL, comparte su sesión y cliente REST mediante el adaptador. Selecciona una sola fuente entre joystick, cámara y sensores. Detén la anterior, elimina sus listeners y rearma la nueva en neutral. La práctica 5.2 se sirve desde GitHub Pages, rama main y carpeta raíz.

## Pruebas de aceptación

| Prueba | Qué observar |
|---|---|
| A · teléfono local | Anotar modelo, navegador, permiso, seis lecturas en reposo y neutral calibrado |
| B · órdenes | Cada gesto o botón compatible produce un código y un UUID visibles en HTTP y en Postman. Comprobar por separado ambas rotaciones de cabina y ambas diagonales |
| C · estabilidad | Cruce 359°/0°, cambio de dirección, sacudidas con frenado, pulso y retorno a neutral. Comprobar movimiento y STOP por separado |
| D · fallos | Desconectar WSS, interrumpir la red y provocar error HTTP en un entorno de ensayo. Verificar desarme y rearme manual sin reenvío |
| E · presentación | Probar pantalla vertical, horizontal, permiso denegado y ausencia de sensores. Abrir la URL HTTPS publicada |

En la preparación se verificaron las rutas en Swagger, el preflight de Pages para login y publicación, el 401 del catálogo sin sesión y el evento inicial real de la unidad 1. Tras encender EC2 se observó primero database=error y WSS 1011, y después database=ok y estado_actual con código 9. Las pruebas unitarias usan muestras sintéticas y dobles de REST/WSS. El modelo de teléfono, el navegador móvil, los signos de los gestos y la correlación de cada movimiento con la cuenta CONTROL quedan pendientes de la sesión del operador.

Referencias de sensores: [DeviceOrientationEvent](https://developer.mozilla.org/en-US/docs/Web/API/DeviceOrientationEvent) y [DeviceMotionEvent](https://developer.mozilla.org/en-US/docs/Web/API/DeviceMotionEvent).

