import test from 'node:test';
import assert from 'node:assert/strict';
import {
  NO_CONTROL_EXCEPT_LINES,
  optionalMultiline,
} from '../src/modules/workflow-manager-v2/wf2.validation.js';

// A run of line breaks followed by a control character made the former multi-line pattern
// backtrack exponentially (seconds at ~25 line breaks, minutes at ~35). The check must stay
// linear for input of the maximum accepted length.
const hostile = (lineBreaks) => `a${'\n'.repeat(lineBreaks)}\u0000b`;

test('multi-line text validation rejects control characters in linear time', () => {
  const schema = optionalMultiline(4000);
  const started = process.hrtime.bigint();
  const { error } = schema.validate(hostile(3990));
  const elapsedMs = Number(process.hrtime.bigint() - started) / 1e6;
  assert.ok(error, 'a NUL character is refused');
  assert.ok(elapsedMs < 200, `validation took ${elapsedMs} ms`);
});

test('multi-line text accepts tabs and line breaks but no other control characters', () => {
  for (const ok of ['', 'plain', 'two\nlines', 'tab\tand\r\nCRLF', '\n\n\n', 'ünïcødé 😀'])
    assert.equal(NO_CONTROL_EXCEPT_LINES.test(ok), true, JSON.stringify(ok));
  for (const bad of ['\u0000', 'a\u0007b', 'x\u007f', 'line\n\u001b[31m', '\u0085'])
    assert.equal(NO_CONTROL_EXCEPT_LINES.test(bad), false, JSON.stringify(bad));
});

test('template text fields use the same linear-time check', async () => {
  const { templateConfigSchema } =
    await import('../src/modules/workflow-manager-v2/templates/templates.validation.js');
  const started = process.hrtime.bigint();
  const { error } = templateConfigSchema.validate({
    subject: { en: 'Subject' },
    body: { en: hostile(19990) },
  });
  const elapsedMs = Number(process.hrtime.bigint() - started) / 1e6;
  assert.deepEqual(error?.details[0].path, ['body', 'en']);
  assert.equal(error.details[0].type, 'string.pattern.base');
  assert.ok(elapsedMs < 500, `validation took ${elapsedMs} ms`);
});
