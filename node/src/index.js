require("dotenv").config();

const { makeClient } = require("./grpc");
const { 
  approvePendingLimits, StartHeartBeat, 
  SetConsumptionLimit, SetFailsafeConsumptionActivePowerLimit,
  SetFailsafeDurationMinimum, SetConsumptionNominalMax,
  ConsumptionLimit
} = require("./csLpc");
const {
  setConfig, startService, resetService, startSetup,
  addEntity, addCsLpcUseCase,
  subscribeCsLpcEvents, registerRemoteSki
} = require("./control");
const { registerAdminService } = require("@grpc/grpc-js/build/src/admin");

async function main() {
  const env = process.env;
  const protoDir = env.PROTO_DIR;
  const baseEndpoint = env.EEBUS_GRPC_ENDPOINT; // ControlService endpoint (z.B. 127.0.0.1:50051)

   // 1) ControlService Client (immer am base endpoint)
  const controlClient = makeClient({
    protoDir,
    protoRelPath: env.CONTROL_PROTO,
    pkg: env.CONTROL_PKG,
    service: env.CONTROL_SERVICE,
    endpoint: baseEndpoint
  });

  await resetService(controlClient);

  // SetConfig + Start
  await setConfig(controlClient, env);
  await startSetup(controlClient);

  // Entities anlegen (empfohlen, damit entity_address eindeutig ist)
  // Beispiel-Adressen: CEM=[1], CS=[2]  (bei Bedarf an euer Schema anpassen)
  const cemAddr = [1];

  //await addEntity(controlClient, "CEM", cemAddr);
  //await addEntity(controlClient, "ControllableSystem", cemAddr);

  // CS-LPC UseCase hinzufügen → endpoint zurück
  const cemLpcEndpoint = await addCsLpcUseCase(controlClient, cemAddr);
  if (!cemLpcEndpoint) throw new Error("AddUseCase returned empty endpoint");

  console.log(`[hems] CS-LPC UseCase added with endpoint: ${cemLpcEndpoint}`);

  // CS-LPC Client am *UseCase Endpoint* erstellen (nicht zwingend baseEndpoint!) [2](https://github.com/enbility/eebus-grpc)
  const csLpcClient = makeClient({
    protoDir,
    protoRelPath: env.CS_LPC_CONTROL_PROTO,
    pkg: env.CS_LPC_PKG,
    service: env.CS_LPC_SERVICE,
    endpoint: cemLpcEndpoint
  });

  await SetConsumptionNominalMax(csLpcClient, {
    value: 32000
  });

  await SetConsumptionLimit(csLpcClient, {
    is_changeable: true,
    is_active: false,
    value: 4200,
  });

  await SetFailsafeConsumptionActivePowerLimit(csLpcClient, {
    is_changeable: false,
    value: 4200,
  });

  await SetFailsafeDurationMinimum(csLpcClient, {
    is_changeable: false,
    duration_nanoseconds: 2*3600*1000000000, // 2h in ns
  });

  await registerRemoteSki(controlClient, process.env.CONTROLBOX_SKI);

  await startService(controlClient);

  // §14a Kontext (2 SteuVE)
  const ctx = {
    limitUnit: (env.LIMIT_UNIT || "W").toUpperCase(),
    nSteuVE: 2,
    gzf2: 0.8
  };

  subscribeCsLpcEvents(controlClient, cemAddr, async (evt) => {
    // evt.use_case_event enthält { use_case, event } – du hast das so definiert
    // Wir triggern bei jedem Event für LPC (du hast bereits per Subscribe gefiltert)
    console.log("----- Start of EVENT -----");
    console.log("[hems] received CS-LPC event:", JSON.stringify(evt));
    console.log("----- END of EVENT -----");
    if (evt.use_case_event.event === "UseCaseSupportUpdate") {
      console.log("[hems] UseCaseSupportUpdate event received, but no action needed for CS-LPC");
    } else if (evt.use_case_event.event === "WriteApprovalRequired") {
      console.log("[hems] WriteApprovalRequired event received, checking pending limits...");
      await approvePendingLimits(csLpcClient, ctx);
    } else if (evt.use_case_event.event === "DataUpdateLimit") {
      console.log("[hems] DataUpdateLimit event received for CS-LPC");
      const currentLimit = await ConsumptionLimit(csLpcClient);
      console.log(`[hems] Current Consumption Limit is ${currentLimit} ${ctx.limitUnit}`);
    } else if (evt.use_case_event.event === "ConfigurationWriteApprovalRequired") {
      console.log("[hems] ConfigurationWriteApprovalRequired event received, checking pending limits...");
    } else if (evt.use_case_event.event === "DataUpdateFailsafeConsumptionActivePowerLimit") {
      console.log("[hems] DataUpdateFailsafeConsumptionActivePowerLimit event received, but no action needed for CS-LPC");
    } else if (evt.use_case_event.event === "DataUpdateFailsafeDurationMinimum") {
      console.log("[hems] DataUpdateFailsafeDurationMinimum event received, but no action needed for CS-LPC");
    }
  });

  console.log("[hems] running: subscribed to CS-LPC usecase events; approve/deny is event-driven");
}

main().catch((e) => {
  console.error("fatal:", e);
  process.exit(1);
});
