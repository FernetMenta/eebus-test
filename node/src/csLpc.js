const { callUnary } = require("./grpc");
const { decideApproveDeny } = require("./policy14a");

async function approvePendingLimits(csLpcClient, ctx) {

  const pending = await callUnary(csLpcClient, "PendingConsumptionLimit", {});
  const map = pending?.load_limits || {}; // protobuf map<uint64, LoadLimit>

  console.log(`[hems] Received PendingConsumptionLimit event with ${Object.keys(map).length} pending limits`);

  for (const [rawKey, loadLimit] of Object.entries(map)) {
    // Protobuf uint64 Key decodieren (binärer String -> BigInt)
    const keyBuffer = Buffer.from(rawKey, 'binary');
    const msgCounter = keyBuffer.readBigUInt64LE(0).toString(); // uint64 als String

    const decision = decideApproveDeny(loadLimit, ctx);

    console.log(
      `[hems] PendingConsumptionLimit msg_counter=${msgCounter} ` +
      `limit=${loadLimit.value} -> decision: ${decision.approve ? "APPROVE" : "DENY"} (${decision.reason})`
    );

    await callUnary(csLpcClient, "ApproveOrDenyConsumptionLimit", {
      msg_counter: msgCounter,  // Jetzt korrekte uint64-String
      approve: decision.approve,
      reason: decision.reason,
    });
  }
}

async function ConsumptionLimit(csLpcClient) {

  console.log(`[hems] Setting Consumption Limit: value=4200  ` +
    `is_changeable=true, is_active=false`);

  let result = await callUnary(csLpcClient, "ConsumptionLimit");
  console.log(`[hems] ConsumptionLimit result: ${JSON.stringify(result)}`);
  return result.load_limit.value;
}

async function SetConsumptionLimit(csLpcClient, { value, is_changeable, is_active }) {

  console.log(`[hems] Setting Consumption Limit: value=${value}  ` +
    `is_changeable=${is_changeable}, is_active=${is_active}`);

  let result = await callUnary(csLpcClient, "SetConsumptionLimit", {
    load_limit: {
      value: value,
      is_changeable: is_changeable,
      is_active: is_active
    }
  });

  console.log(`[hems] SetConsumptionLimit result: ${JSON.stringify(result)}`);
}

async function SetConsumptionNominalMax(csLpcClient, { value }) {

  console.log(`[hems] Setting Consumption Nominal Max: value=${value}`);

  let result = await callUnary(csLpcClient, "SetConsumptionNominalMax", {
    value: value
  });

  console.log(`[hems] SetConsumptionNominalMax result: ${JSON.stringify(result)}`);
}

async function SetFailsafeConsumptionActivePowerLimit(csLpcClient, { value, is_changeable }) {

  console.log(`[hems] Setting FailsafeConsumptionActivePowerLimit: value=${value}  ` +
    `is_changeable=${is_changeable}`);

  let result = await callUnary(csLpcClient, "SetFailsafeConsumptionActivePowerLimit", {
    value: value,
    is_changeable: is_changeable
  });
  
  console.log(`[hems] SetFailsafeConsumptionActivePowerLimit result: ${JSON.stringify(result)}`);
}

async function SetFailsafeDurationMinimum(csLpcClient, { duration_nanoseconds, is_changeable }) {

  console.log(`[hems] Setting FailsafeDurationMinimum: duration_nanoseconds=${duration_nanoseconds}  ` +
    `is_changeable=${is_changeable}`);

  let result = await callUnary(csLpcClient, "SetFailsafeDurationMinimum", {
    duration_nanoseconds: duration_nanoseconds,
    is_changeable: is_changeable
  });
  
  console.log(`[hems] SetFailsafeDurationMinimum result: ${JSON.stringify(result)}`);
} 

async function StartHeartBeat(csLpcClient) {

  await callUnary(csLpcClient, "StartHeartbeat", {
  });
}

module.exports = { approvePendingLimits, StartHeartBeat, SetConsumptionLimit, 
    SetFailsafeConsumptionActivePowerLimit, SetFailsafeDurationMinimum, SetConsumptionNominalMax, ConsumptionLimit };
