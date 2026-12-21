// Used before first-time setup, so this must run without installed packages.
function supportsNode(version) {
  const [major, minor] = version.split('.').map(Number);
  return !version.includes('-') && (major === 24 || (major === 22 && minor >= 13));
}

module.exports = supportsNode;

if (require.main === module && !supportsNode(process.versions.node)) {
  console.error(
    'Jotbrink requires Node.js 24 LTS (recommended) or 22 LTS (22.13.0 or newer in 22.x). ' +
    'Detected ' + process.version + '. Install a supported version from https://nodejs.org/.'
  );
  process.exitCode = 1;
}
