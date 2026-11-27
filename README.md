# 🛰️ Starlink Enterprise Data Usage Monitor (Google Apps Script)

Sistema automatizado *serverless* desarrollado en **Google Apps Script** para monitorear el consumo de datos de múltiples cuentas corporativas de Starlink a través de su API oficial y enviar alertas preventivas a Telegram.

## ✨ Características Principales

* **Arquitectura Serverless:** Se ejecuta directamente en la nube de Google mediante *Time-driven Triggers* sin necesidad de servidores VPS ni mantenimiento de infraestructura.
* **Soporte Multi-Cuenta y Filtrado:** Consulta múltiples credenciales OAuth2 (`client_credentials`) en paralelo y permite filtrar terminales específicas mediante palabras clave en su `nickname`.
* **Optimización de Consultas (Batching & Paginación):** Recorre todas las páginas de líneas de servicio y consulta métricas de tráfico en lotes de 50 terminales por petición para evitar límites de tasa (*rate limits*).
* **Control de Estado sin Duplicados:** Utiliza `PropertiesService` para registrar qué umbrales (80% y 100%) ya fueron notificados en el ciclo de facturación actual, reiniciándose automáticamente al cambiar de mes.
* **Detección Dinámica de Planes:** Calcula el límite contratado combinando bloques recurrentes (`recurringBlocks`), recargas (`topUpBlocks`) o metadatos del plan en GB/TB.

 ## 🛠️ Funciones Útiles

Puedes seleccionar y ejecutar cualquiera de estas funciones desde el menú superior del editor de Google Apps Script:

* `monitorearStarlink()`: Función principal que audita el consumo y envía alertas a Telegram (asignar al *Trigger* horario).
* `probarTelegram()`: Envía un mensaje de verificación para comprobar que el token y el `chat_id` estén bien configurados.
* `listarTodasLasAntenas()`: Imprime en el registro de ejecución todas las terminales de tus cuentas con su apodo y límite en GB.
* `reiniciarHistorialAlertas()`: Limpia la memoria de alertas enviadas en `PropertiesService` (útil durante pruebas).

## 🔄 Flujo de Funcionamiento

```text
[Trigger Horario] ──▶ [Auth OAuth2 Starlink API] ──▶ [Listado y Filtro de Líneas]
                                                                  │
[Alerta Telegram] ◀── [Validación Umbrales 80%/100%] ◀── [Consulta Consumo por Lotes]# 🛰️ Starlink Enterprise Data Usage Monitor (Google Apps Script)

Sistema automatizado *serverless* desarrollado en **Google Apps Script** para monitorear el consumo de datos de múltiples cuentas corporativas de Starlink a través de su API oficial y enviar alertas preventivas a Telegram.

## ✨ Características Principales

* **Arquitectura Serverless:** Se ejecuta directamente en la nube de Google mediante *Time-driven Triggers* sin necesidad de servidores VPS ni mantenimiento de infraestructura.
* **Soporte Multi-Cuenta y Filtrado:** Consulta múltiples credenciales OAuth2 (`client_credentials`) en paralelo y permite filtrar terminales específicas mediante palabras clave en su `nickname`.
* **Optimización de Consultas (Batching & Paginación):** Recorre todas las páginas de líneas de servicio y consulta métricas de tráfico en lotes de 50 terminales por petición para evitar límites de tasa (*rate limits*).
* **Control de Estado sin Duplicados:** Utiliza `PropertiesService` para registrar qué umbrales (80% y 100%) ya fueron notificados en el ciclo de facturación actual, reiniciándose automáticamente al cambiar de mes.
* **Detección Dinámica de Planes:** Calcula el límite contratado combinando bloques recurrentes (`recurringBlocks`), recargas (`topUpBlocks`) o metadatos del plan en GB/TB.

## 🔄 Flujo de Funcionamiento

```text
[Trigger Horario] ──▶ [Auth OAuth2 Starlink API] ──▶ [Listado y Filtro de Líneas]
                                                                  │
[Alerta Telegram] ◀── [Validación Umbrales 80%/100%] ◀── [Consulta Consumo por Lotes]
