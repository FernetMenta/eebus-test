const path = require("path");
const grpc = require("@grpc/grpc-js");
const protoLoader = require("@grpc/proto-loader");

function loadProto(protoDir, relPath) {
  const abs = path.join(protoDir, relPath);
  const def = protoLoader.loadSync(abs, {
    keepCase: true,
    longs: String,
    enums: String,
    defaults: true,
    oneofs: true,
    includeDirs: [protoDir],
  });
  return grpc.loadPackageDefinition(def);
}

function getByPath(root, dotted) {
  return dotted.split(".").reduce((acc, k) => (acc ? acc[k] : undefined), root);
}

function makeClient({ protoDir, protoRelPath, pkg, service, endpoint }) {
  const root = loadProto(protoDir, protoRelPath);
  const pkgObj = getByPath(root, pkg);
  if (!pkgObj) throw new Error(`Package not found: ${pkg} (proto=${protoRelPath})`);
  const ctor = pkgObj[service];
  if (!ctor) throw new Error(`Service not found: ${pkg}.${service} (proto=${protoRelPath})`);
  return new ctor(endpoint, grpc.credentials.createInsecure());
}

function callUnary(client, method, req = {}) {
  return new Promise((resolve, reject) => {
    const fn = client[method];
    if (typeof fn !== "function") return reject(new Error(`RPC not found: ${method}`));
    fn.call(client, req, (err, resp) => (err ? reject(err) : resolve(resp)));
  });
}

module.exports = { makeClient, callUnary };
