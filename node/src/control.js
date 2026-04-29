const { callUnary } = require("./grpc");

// Hilfsfunktionen
const csv = (s) => String(s || "").split(",").map(x => x.trim()).filter(Boolean);

/**
 * SetConfig: nutzt exakt deine messages.proto Felder
 */
function buildSetConfigRequest(env) {
  return {
    port: Number(env.SERVICE_PORT || 4715),
    vendor_code: env.VENDOR_CODE || "",
    device_brand: env.DEVICE_BRAND || "",
    device_model: env.DEVICE_MODEL || "",
    serial_number: env.SERIAL_NUMBER || "",
    device_categories: csv(env.DEVICE_CATEGORIES), // DeviceCategory.Enum (Strings)
    device_type: env.DEVICE_TYPE || "UNKNOWN",     // DeviceType.Enum (String)
    entity_types: csv(env.ENTITY_TYPES),           // EntityType.Enum (Strings)
    heartbeat_timeout_seconds: Number(env.HEARTBEAT_TIMEOUT_SECONDS || 30),
  };
}

/**
 * UseCase für CS-LPC: Actor=ControllableSystem, Name=limitationOfPowerConsumption
 * (Enums sind aus deinem control_service/types.proto)
 */
function buildCsLpcUseCase() {
  return {
    actor: "ControllableSystem",
    name: "limitationOfPowerConsumption"
  };
}

/**
 * EntityAddress: repeated uint32 entity_address
 * Wir nehmen hier bewusst eine einfache, stabile Adresse.
 * Wenn euer Backend ein anderes Adressschema erwartet, passt nur dieses Array an.
 */
function entityAddress(...parts) {
  return { entity_address: parts.map(n => Number(n)) };
}

async function setConfig(controlClient, env) {
  const req = buildSetConfigRequest(env);
  await callUnary(controlClient, "SetConfig", req);
}

async function startService(controlClient) {
  await callUnary(controlClient, "StartService", {});
}

async function resetService(controlClient) {
  await callUnary(controlClient, "ResetService", {});
}

async function startSetup(controlClient) {
  await callUnary(controlClient, "StartSetup", {});
}

/**
 * AddEntity ist hier sinnvoll, damit wir die EntityAddress sicher kennen.
 */
async function addEntity(controlClient, typeEnumString, addrParts) {
  await callUnary(controlClient, "AddEntity", {
    type: typeEnumString,                 // EntityType.Enum
    address: entityAddress(...addrParts), // common_types.EntityAddress
  });
}

async function addCsLpcUseCase(controlClient, csAddr) {
  const res = await callUnary(controlClient, "AddUseCase", {
    entity_address: { entity_address: csAddr }, // NIE leer!
    use_case: { actor: "ControllableSystem", name: "limitationOfPowerConsumption" }
  });
  return res.endpoint;
}

/**
 * SubscribeUseCaseEvents: jetzt sauber gefiltert auf CS Entity + LPC UseCase
 */
function subscribeCsLpcEvents(controlClient, csEntityAddrParts, onEvent) {
  const stream = controlClient.SubscribeUseCaseEvents({
    entity_address: entityAddress(...csEntityAddrParts),
    use_case: buildCsLpcUseCase()
  });

  stream.on("data", onEvent);
  stream.on("error", (err) => console.error("[control] event stream error:", err.message));
  stream.on("end", () => console.warn("[control] event stream ended"));
  return stream;
}

/**
 * Registriert eine ControlBox-SKI als trusted
 */
async function registerRemoteSki(controlClient, ski) {
  if (!ski || ski.length < 40) {
    throw new Error("CONTROLBOX_SKI fehlt oder ungültig");
  }

  await callUnary(controlClient, "RegisterRemoteSki", {
    remote_ski: ski
  });

  console.log("[trust] ControlBox SKI registriert:", ski);
}

module.exports = {
  setConfig, startService, resetService, startSetup,
  addEntity, addCsLpcUseCase,
  subscribeCsLpcEvents,
  registerRemoteSki
};
