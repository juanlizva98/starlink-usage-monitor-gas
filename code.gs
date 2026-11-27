// ==========================================
// 1. CONFIGURACIÓN DE CUENTAS Y TELEGRAM
// ==========================================
const CUENTAS_STARLINK = [
  {
    nombre_cuenta: "Cuenta Corporativa Principal",
    client_id: "TU_CLIENT_ID_1",
    client_secret: "TU_CLIENT_SECRET_1",
    filtro_apodo: "EMPRESA-A" // Dejar vacío "" para monitorear todas las antenas
  },
  {
    nombre_cuenta: "Cuenta Operaciones Sur",
    client_id: "TU_CLIENT_ID_2",
    client_secret: "TU_CLIENT_SECRET_2",
    filtro_apodo: "EMPRESA-B"
  }
];

const TELEGRAM_TOKEN = "TU_TELEGRAM_BOT_TOKEN";
const TELEGRAM_CHAT_ID = "TU_TELEGRAM_CHAT_ID";
const UMBRALES = [80, 100]; // Porcentajes de consumo que disparan alerta

// ==========================================
// 2. FUNCIÓN PRINCIPAL (ASIGNAR AL TRIGGER)
// ==========================================
function monitorearStarlink() {
  const props = PropertiesService.getScriptProperties();
  const estadoRaw = props.getProperty("ESTADO_ALERTAS");
  let estadoAlertas = estadoRaw ? JSON.parse(estadoRaw) : {};

  for (const cuenta of CUENTAS_STARLINK) {
    try {
      revisarCuenta(cuenta, estadoAlertas);
    } catch (e) {
      Logger.log("Error revisando " + cuenta.nombre_cuenta + ": " + e.message);
      enviarTelegram("⚠️ <b>Error revisando " + cuenta.nombre_cuenta + ":</b>\n<code>" + e.message + "</code>");
    }
  }

  props.setProperty("ESTADO_ALERTAS", JSON.stringify(estadoAlertas));
}

// ==========================================
// 3. PROCESAR CADA CUENTA
// ==========================================
function revisarCuenta(cuenta, estadoAlertas) {
  const nombreCuenta = cuenta.nombre_cuenta;
  const filtro = (cuenta.filtro_apodo || "").trim().toLowerCase();
  Logger.log("--- Revisando: " + nombreCuenta + " ---");

  // Autenticación OAuth2 con la API de Starlink
  const authRes = UrlFetchApp.fetch("https://api.starlink.com/auth/connect/token", {
    method: "post",
    payload: {
      client_id: cuenta.client_id.trim(),
      client_secret: cuenta.client_secret.trim(),
      grant_type: "client_credentials"
    },
    muteHttpExceptions: true
  });

  if (authRes.getResponseCode() !== 200) {
    throw new Error("Error credenciales (" + authRes.getResponseCode() + "): " + authRes.getContentText());
  }

  const token = JSON.parse(authRes.getContentText()).access_token;
  const headers = {
    "Authorization": "Bearer " + token,
    "Content-Type": "application/json"
  };

  // Listar líneas de servicio con paginación
  const infoLineas = {};
  const serviceLines = [];
  let page = 0;

  while (true) {
    const slUrl = "https://starlink.com/api/public/v2/service-lines?page=" + page + "&limit=100";
    const res = UrlFetchApp.fetch(slUrl, {
      method: "get",
      headers: headers,
      muteHttpExceptions: true
    });

    if (res.getResponseCode() !== 200) {
      throw new Error("Error listando líneas (" + res.getResponseCode() + "): " + res.getContentText());
    }

    const json = JSON.parse(res.getContentText());
    const content = json.content || json;
    const results = content.results || [];

    for (const item of results) {
      const slNum = item.serviceLineNumber;
      const nickname = item.nickname || slNum;
      if (!filtro || nickname.toLowerCase().includes(filtro)) {
        infoLineas[slNum] = {
          nickname: nickname,
          limite_gb: extraerLimitePlan(item)
        };
        serviceLines.push(slNum);
      }
    }

    if (content.isLastPage === true || results.length === 0) break;
    page++;
  }

  if (serviceLines.length === 0) {
    Logger.log("No se encontraron líneas para monitorear en " + nombreCuenta);
    return;
  }

  // Consultar consumo en lotes de 50 líneas
  for (let i = 0; i < serviceLines.length; i += 50) {
    const lote = serviceLines.slice(i, i + 50);
    const usageUrl = "https://starlink.com/api/public/v2/data-usage/query?page=0&limit=100";
    const usageRes = UrlFetchApp.fetch(usageUrl, {
      method: "post",
      headers: headers,
      payload: JSON.stringify({
        serviceLineNumbers: lote,
        previousBillingCycles: 0
      }),
      muteHttpExceptions: true
    });

    if (usageRes.getResponseCode() !== 200) {
      throw new Error("Error consultando consumo (" + usageRes.getResponseCode() + "): " + usageRes.getContentText());
    }

    const usageJson = JSON.parse(usageRes.getContentText());
    const usageContent = usageJson.content || usageJson;

    for (const line of (usageContent.results || [])) {
      const slNum = line.serviceLineNumber;
      const datosSl = infoLineas[slNum] || {};
      const nickname = datosSl.nickname || slNum;
      const cycles = line.billingCycles || [];
      if (cycles.length === 0) continue;

      const cicloActual = cycles[cycles.length - 1];
      const rangoCiclo = formatearRangoCiclo(cicloActual.startDate, cicloActual.endDate);

      const daily = cicloActual.dailyDataUsage || [];
      const prioUsado = daily.reduce(function(acc, d) { return acc + (d.priorityGB || 0); }, 0);
      const overageUsado = daily.reduce(function(acc, d) { return acc + (d.overageGB || 0); }, 0);
      const consumidoTotal = prioUsado + overageUsado;

      const limiteGb = datosSl.limite_gb || cicloActual.recurringDataLimitGB || cicloActual.dataUsageLimitGB;
      if (!limiteGb || limiteGb <= 0) {
        Logger.log("[AVISO] " + nickname + " (" + slNum + "): Sin cuota fija. Consumido: " + consumidoTotal.toFixed(2) + " GB");
        continue;
      }

      const porcentaje = (consumidoTotal / limiteGb) * 100;
      const claveCiclo = slNum + "_" + (cicloActual.startDate || "").substring(0, 10);
      const alertasEnviadas = estadoAlertas[claveCiclo] || [];
      const limiteTxt = formatearCapacidad(limiteGb);

      Logger.log("[" + nickname + "] " + consumidoTotal.toFixed(2) + " GB / " + limiteTxt + " (" + porcentaje.toFixed(1) + "%)");

      const umbralesOrdenados = UMBRALES.slice().sort(function(a, b) { return b - a; });
      for (const umbral of umbralesOrdenados) {
        if (porcentaje >= umbral && alertasEnviadas.indexOf(umbral) === -1) {
          const icono = umbral === 100 ? "🚨" : (umbral === 80 ? "⚠️" : "📊");
          const estadoTxt = umbral === 100 ? "AGOTADO (100%)" : "Superó el " + umbral + "%";

          const msg =
            icono + " <b>ALERTA DE CONSUMO STARLINK</b>\n\n" +
            "<b>Cuenta:</b> " + nombreCuenta + "\n" +
            "<b>Antena:</b> " + nickname + "\n" +
            "<b>Línea:</b> <code>" + slNum + "</code>\n" +
            "<b>Estado:</b> " + estadoTxt + " (" + porcentaje.toFixed(1) + "%)\n" +
            "<b>Consumido:</b> " + consumidoTotal.toFixed(2) + " GB de " + limiteTxt + "\n" +
            "<b>Ciclo:</b> " + rangoCiclo;

          enviarTelegram(msg);

          for (const u of UMBRALES) {
            if (u <= umbral && alertasEnviadas.indexOf(u) === -1) {
              alertasEnviadas.push(u);
            }
          }
          estadoAlertas[claveCiclo] = alertasEnviadas;
          break;
        }
      }
    }
  }
}

// ==========================================
// 4. FUNCIONES AUXILIARES
// ==========================================
function enviarTelegram(mensaje) {
  const url = "https://api.telegram.org/bot" + TELEGRAM_TOKEN + "/sendMessage";
  const res = UrlFetchApp.fetch(url, {
    method: "post",
    contentType: "application/json",
    payload: JSON.stringify({
      chat_id: TELEGRAM_CHAT_ID,
      text: mensaje,
      parse_mode: "HTML"
    }),
    muteHttpExceptions: true
  });
  if (res.getResponseCode() !== 200) {
    Logger.log("ERROR TELEGRAM (" + res.getResponseCode() + "): " + res.getContentText());
  }
}

function formatearRangoCiclo(startIso, endIso) {
  if (!startIso || !endIso) return "";
  const dtInicio = new Date(startIso);
  const dtFin = new Date(endIso);
  const fmtInicio = Utilities.formatDate(dtInicio, "GMT", "dd/MM/yyyy");
  const fmtFin = Utilities.formatDate(dtFin, "GMT-3", "dd/MM/yyyy");
  return fmtInicio + " al " + fmtFin;
}

function formatearCapacidad(gb) {
  if (gb >= 1000 && gb % 1000 === 0) return Math.round(gb) + " GB (" + Math.round(gb / 1000) + " TB)";
  if (gb >= 1000) return gb.toFixed(2) + " GB (" + (gb / 1000).toFixed(2) + " TB)";
  return (Number.isInteger(gb) ? gb : gb.toFixed(2)) + " GB";
}

function extraerLimitePlan(itemSl) {
  let totalGb = 0;
  const dataBlocks = itemSl.dataBlocks || {};
  for (const tipo of ["recurringBlocks", "topUpBlocks"]) {
    for (const bloque of (dataBlocks[tipo] || [])) {
      const gb = bloque.dataAmountGB || bloque.totalDataGB || bloque.amountGB || 0;
      const mb = bloque.dataAmountMB || bloque.amountMB || 0;
      if (gb) totalGb += Number(gb);
      else if (mb) totalGb += Number(mb) / 1000.0;
    }
  }
  if (totalGb > 0) return totalGb;

  for (const clave of ["totalPriorityGB", "recurringDataLimitGB", "dataLimitGB", "priorityDataLimitGB"]) {
    const val = itemSl[clave];
    if (val && Number(val) > 0) return Number(val);
  }

  const textoPlan = JSON.stringify(itemSl).toUpperCase();
  const matchTb = textoPlan.match(/(\d+(?:\.\d+)?)\s*TB/);
  if (matchTb) return parseFloat(matchTb[1]) * 1000.0;

  const matchGb = textoPlan.match(/(\d+(?:\.\d+)?)\s*GB/);
  if (matchGb) return parseFloat(matchGb[1]);

  return null;
}

function reiniciarHistorialAlertas() {
  PropertiesService.getScriptProperties().deleteProperty("ESTADO_ALERTAS");
  Logger.log("Historial de alertas reiniciado.");
}
