// Used before first-time setup, so this must run without installed packages.
const UNSUPPORTED_NODE_EXIT_CODE = 2;

function supportsNode(version) {
  const normalized = String(version ?? '').trim().replace(/^v/i, '');
  const [major, minor] = normalized.split('.').map(Number);
  return !normalized.includes('-') && (major === 24 || (major === 22 && minor >= 13));
}

supportsNode.UNSUPPORTED_NODE_EXIT_CODE = UNSUPPORTED_NODE_EXIT_CODE;
module.exports = supportsNode;

if (require.main === module && !supportsNode(process.versions.node)) {
  console.error(
    'Jotbrink requires Node.js 24 LTS (recommended) or 22 LTS (22.13.0 or newer in 22.x). ' +
    'Detected ' + process.version + '. Install a supported version from https://nodejs.org/.'
  );
  process.exitCode = UNSUPPORTED_NODE_EXIT_CODE;
}
