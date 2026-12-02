// Compatibility smoke test for security overrides used by electron-builder.
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { createRequire } = require('node:module');
const fromBuilder = createRequire(require.resolve('app-builder-lib/package.json'));
const tar = fromBuilder('tar');
const { FileMatcher } = require('app-builder-lib/out/fileMatcher');
(async () => {
  const temp = await fs.mkdtemp(path.join(os.tmpdir(), 'oshi-build-deps-'));
  try {
    const src = path.join(temp, 'source'), dest = path.join(temp, 'result');
    await fs.mkdir(src); await fs.mkdir(dest);
    await fs.writeFile(path.join(src, 'sample.txt'), 'OSHI archive check\n');
    const file = path.join(temp, 'check.tar');
    await tar.create({ file, cwd: src, portable: true }, ['sample.txt']);
    await tar.extract({ file, cwd: dest });
    assert.equal(await fs.readFile(path.join(dest, 'sample.txt'), 'utf8'), 'OSHI archive check\n');
    const matcher = new FileMatcher(process.cwd(), dest, x => x, require('../package.json').build.files);
    const filter = matcher.createFilter();
    for (const name of ['main.js','preload.js','engine.js','payments.js','history.js','index.html']) {
      assert.equal(filter(path.resolve(name), { isDirectory: () => false }), true, name);
    }
    assert.equal(filter(path.resolve('README.md'), { isDirectory: () => false }), false);
    // Universal macOS packager also imports the named minimatch API.
    const universal = createRequire(fromBuilder.resolve('@electron/universal/package.json'));
    const mm = universal('minimatch');
    assert.equal(mm.minimatch('sample.node', '*.node'), true);
    console.log('Build dependency smoke: tar create/extract, builder file filters, minimatch APIs — OK');
  } finally { await fs.rm(temp, { recursive: true, force: true }); }
})().catch(error => { console.error(error); process.exitCode=1; });
