require("dotenv").config();

const { makeClient } = require("./grpc");
const { approvePendingLimits } = require("./csLpc");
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
  //const csAddr = [3];

  //await addEntity(controlClient, "CEM", cemAddr);
  //await addEntity(controlClient, "ControllableSystem", cemAddr);

   // CS-LPC UseCase hinzufügen → endpoint zurück
  const cemLpcEndpoint = await addCsLpcUseCase(controlClient, cemAddr);
  if (!cemLpcEndpoint) throw new Error("AddUseCase returned empty endpoint");

  // CS-LPC Client am *UseCase Endpoint* erstellen (nicht zwingend baseEndpoint!) [2](https://github.com/enbility/eebus-grpc)
  const csLpcClient = makeClient({
    protoDir,
    protoRelPath: env.CS_LPC_CONTROL_PROTO,
    pkg: env.CS_LPC_PKG,
    service: env.CS_LPC_SERVICE,
    endpoint: cemLpcEndpoint
  });

  // Service Setup starten
   await registerRemoteSki(controlClient, process.env.CONTROLBOX_SKI);

   await startService(controlClient);

  // §14a Kontext (2 SteuVE)
  const ctx = {
    limitUnit: (env.LIMIT_UNIT || "KW").toUpperCase(),
    nSteuVE: 2,
    gzf2: 0.8
  };

  // 8) Event-driven: bei LPC Event -> PendingConsumptionLimit -> Approve/Deny (kein Polling)
  let inFlight = false, queued = false;
  const runOnce = async () => {
    if (inFlight) { queued = true; return; }
    inFlight = true;
    try {
      await approvePendingLimits(csLpcClient, ctx);
    } finally {
      inFlight = false;
      if (queued) { queued = false; await runOnce(); }
    }
  };

  subscribeCsLpcEvents(controlClient, cemAddr, async (evt) => {
    // evt.use_case_event enthält { use_case, event } – du hast das so definiert
    // Wir triggern bei jedem Event für LPC (du hast bereits per Subscribe gefiltert)
    console.log("[hems] received CS-LPC event:", JSON.stringify(evt));
    await runOnce();
  });

  console.log("[hems] running: subscribed to CS-LPC usecase events; approve/deny is event-driven");
}

main().catch((e) => {
  console.error("fatal:", e);
  process.exit(1);
});
