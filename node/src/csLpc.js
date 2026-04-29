const { callUnary } = require("./grpc");
const { decideApproveDeny } = require("./policy14a");

async function approvePendingLimits(csLpcClient, ctx) {
  const pending = await callUnary(csLpcClient, "PendingConsumptionLimit", {});
  const map = pending?.load_limits || {}; // protobuf map<uint64, LoadLimit>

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

module.exports = { approvePendingLimits };
