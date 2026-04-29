function min14aKw(nSteuVE, gzf2 = 0.8) {
  const base = 4.2;
  if (nSteuVE <= 1) return base;
  return base + (nSteuVE - 1) * gzf2 * base; // 7.56 kW bei n=2
}

function min14aValue(limitUnit, nSteuVE, gzf2) {
  const kw = min14aKw(nSteuVE, gzf2);
  return String(limitUnit).toUpperCase() === "W" ? kw * 1000 : kw;
}

function decideApproveDeny(loadLimit, ctx) {
  const value = Number(loadLimit?.value); // common_types.LoadLimit.value
  const min = min14aValue(ctx.limitUnit, ctx.nSteuVE, ctx.gzf2);

  if (!Number.isFinite(value)) {
    return { approve: false, reason: "invalid LoadLimit.value" };
  }

  if (value < min) {
    return {
      approve: false,
      reason: `§14a Mindestbezug verletzt: ${value}${ctx.limitUnit} < ${min}${ctx.limitUnit} (n=${ctx.nSteuVE},GZF=${ctx.gzf2})`,
    };
  }

  return {
    approve: true,
    reason: `ok: ${value}${ctx.limitUnit} >= §14a min ${min}${ctx.limitUnit} (n=${ctx.nSteuVE},GZF=${ctx.gzf2})`,
  };
}

module.exports = { decideApproveDeny, min14aKw };

