import { readFile, readdir, writeFile } from 'node:fs/promises';
import { resolve, dirname, basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const project = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const runtime = resolve(project, '.runtime/n8n/node_modules');
const require = createRequire(resolve(runtime, 'n8n/package.json'));
const packages = new Map();
const checked = new Map();
const errors = [];
const evidence = { checkedAt: new Date().toISOString(), installedN8n: null, nodes: [], workflows: [] };

async function description(type, version) {
  const separator = type.lastIndexOf('.');
  const packageName = type.slice(0, separator);
  let nodeName = type.slice(separator + 1);
  const isTool = nodeName === 'httpRequestTool';
  if (isTool) nodeName = 'httpRequest';
  if (!packages.has(packageName)) {
    const packagePath = resolve(runtime, packageName, 'package.json');
    const directory = dirname(packagePath);
    const manifest = JSON.parse(await readFile(packagePath, 'utf8'));
    const catalog = JSON.parse(await readFile(resolve(directory, 'dist/known/nodes.json'), 'utf8'));
    packages.set(packageName, { directory, manifest, catalog });
  }
  const pkg = packages.get(packageName);
  const registered = pkg.catalog[nodeName];
  const file = registered?.sourcePath ?? pkg.manifest.n8n.nodes.find((value) => basename(value).replace(/\.node\.(js|json)$/, '').toLowerCase() === nodeName.toLowerCase());
  if (!file) throw new Error(`Installed ${packageName} does not contain ${nodeName}`);
  const module = require(resolve(pkg.directory, file));
  const Constructor = module[registered?.className ?? basename(file).replace(/\.node\.js$/, '')];
  if (typeof Constructor !== 'function') throw new Error(`Cannot load ${file}`);
  const instance = new Constructor();
  const declared = instance.description;
  const versions = [...new Set([].concat(declared.version ?? []).concat(Object.keys(instance.nodeVersions ?? {}).map(Number)))];
  if (!versions.includes(version)) throw new Error(`${type} v${version} unsupported; installed versions: ${versions.join(', ')}`);
  // httpRequestTool is n8n's dedicated tool wrapper around HttpRequest; unlike generic
  // application nodes it does not need the base node's optional usableAsTool marker.
  const selected = instance.nodeVersions?.[version] ?? instance;
  const actual = selected.description ?? declared;
  return { declared, actual, file, packageVersion: pkg.manifest.version, isTool };
}

try {
  evidence.installedN8n = JSON.parse(await readFile(resolve(runtime, 'n8n/package.json'), 'utf8')).version;
  require('reflect-metadata');
} catch {
  console.error('BLOCKED: install native n8n first with scripts/n8n.ps1 install. No schema compatibility claim can be made.');
  process.exit(2);
}
for (const filename of (await readdir(resolve(project, 'workflows'))).filter((x) => x.endsWith('.json'))) {
  const flow = JSON.parse(await readFile(resolve(project, 'workflows', filename), 'utf8'));
  const names = new Set(flow.nodes.map((n) => n.name));
  if (flow.active !== false) errors.push(`${filename}: exports must be inactive until credentials are configured`);
  for (const item of flow.nodes) {
    const key = `${item.type}@${item.typeVersion}`;
    try {
      if (!checked.has(key)) {
        const inspected = await description(item.type, item.typeVersion);
        checked.set(key, inspected);
        evidence.nodes.push({ type: item.type, version: item.typeVersion, source: inspected.file, packageVersion: inspected.packageVersion });
      }
      const inspected = checked.get(key);
      const allowed = new Set(inspected.actual.properties.map((p) => p.name));
      if (inspected.isTool) allowed.add('toolDescription');
      for (const key of Object.keys(item.parameters)) {
        if (!allowed.has(key)) errors.push(`${filename}/${item.name}: unsupported parameter ${key}`);
      }
    } catch (error) { errors.push(`${filename}/${item.name}: ${error.message}`); }
  }
  for (const [source, ports] of Object.entries(flow.connections)) {
    if (!names.has(source)) errors.push(`${filename}: missing source ${source}`);
    for (const [port, outputs] of Object.entries(ports)) for (const edges of outputs) for (const edge of edges) {
      if (!names.has(edge.node)) errors.push(`${filename}: missing target ${edge.node}`);
      if (edge.type !== port) errors.push(`${filename}: connection port mismatch`);
    }
  }
  const serialized = JSON.stringify(flow);
  if (/AIza[\w-]{20,}|postgres(?:ql)?:\/\/[^\s"]+:[^\s"]+@/.test(serialized)) errors.push(`${filename}: potential credential material`);
  evidence.workflows.push({ file: filename, name: flow.name, nodes: flow.nodes.length });
}
evidence.errors = errors;
await writeFile(resolve(project, '.runtime/workflow-schema-validation.json'), JSON.stringify(evidence, null, 2) + '\n');
if (errors.length) {
  console.error(errors.join('\n'));
  process.exit(1);
}
console.log(`PASS: ${evidence.workflows.length} workflows and ${evidence.nodes.length} node/version definitions match installed n8n ${evidence.installedN8n}.`);
console.log('This validates node existence, exported version, top-level properties, and wiring. It does not validate external credentials or live AI behavior.');
