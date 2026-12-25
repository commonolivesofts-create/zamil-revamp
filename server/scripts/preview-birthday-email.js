import { writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { buildBirthdayEmailHtml } from '../src/modules/hr/employee-services/birthday/birthdayEmail.js';

const outputPath = resolve(process.argv[2] || 'birthday-email-preview.html');
await writeFile(outputPath, buildBirthdayEmailHtml('Test Employee'), 'utf8');
console.log(`Birthday email preview written to ${outputPath}`);
