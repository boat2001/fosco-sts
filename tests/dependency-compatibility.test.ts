import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { it } from 'node:test';
import * as XLSX from 'xlsx';
import { getManifest } from 'workbox-build';

it('preserves import columns, leading zeros and exported credentials with patched SheetJS', async () => {
  const directory = await mkdtemp(path.join(tmpdir(), 'sts-spreadsheet-'));
  try {
    const rows = [{ full_name: 'Ama Mensah', index_number: '00123', phone: '+233200000001', password: 'Example-Only-42', level: 100, blank: '' }];
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, XLSX.utils.json_to_sheet(rows), 'Lecturer Credentials');
    const filename = path.join(directory, 'credentials.xlsx');
    // The browser export path serializes the same workbook bytes before download.
    await writeFile(filename, new Uint8Array(XLSX.write(workbook, { type: 'array', bookType: 'xlsx' })));
    const bytes = await readFile(filename);
    const imported = XLSX.read(new Uint8Array(bytes), { type: 'array' });
    assert.deepEqual(XLSX.utils.sheet_to_json(imported.Sheets[imported.SheetNames[0]], { defval: '' }), rows);
    const csv = XLSX.read('full_name,index_number\nAma Mensah,FSCE/JHS/26/0001\n', { type: 'string' });
    assert.deepEqual(XLSX.utils.sheet_to_json(csv.Sheets[csv.SheetNames[0]], { defval: '' }), [{ full_name: 'Ama Mensah', index_number: 'FSCE/JHS/26/0001' }]);
  } finally { await rm(directory, { recursive: true, force: true }); }
});

it('builds the PWA precache with patched glob and respects exclusions in a brace-containing directory', async () => {
  const directory = await mkdtemp(path.join(tmpdir(), 'sts-pwa-{fixture}-'));
  try {
    await mkdir(path.join(directory, 'private'));
    await writeFile(path.join(directory, 'index.html'), '<html>fixture</html>');
    await writeFile(path.join(directory, 'app.js'), 'console.log("fixture")');
    await writeFile(path.join(directory, 'private', 'secret.js'), 'private fixture');
    const result = await getManifest({
      globDirectory: directory,
      globPatterns: ['**/*.{html,js}'],
      globIgnores: [path.join(directory, 'private', '**').replace(/\\/g, '/')]
    });
    assert.deepEqual(result.manifestEntries.map(entry => entry.url).sort(), ['app.js', 'index.html']);
    assert.deepEqual(result.warnings, []);
  } finally { await rm(directory, { recursive: true, force: true }); }
});
