const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const html = fs.readFileSync(path.join(__dirname, '../stitch-pages/officer-auth.html'), 'utf8');
test('sign-in does not ship prefilled account credentials', () => {
  for (const id of ['officer-id-input', 'security-pwd-input']) {
    const input = html.match(new RegExp('<input[^>]*id="' + id + '"[^>]*>'))[0];
    assert.doesNotMatch(input, /value="[^"]+"/);
  }
});
test('switching each role clears credentials and restores password masking', () => {
  const elements = new Map();
  const document = { getElementById(id) {
    if (!elements.has(id)) elements.set(id, { value: '', type: '', textContent: '', addEventListener() {}, classList: { add() {}, toggle() {} } });
    return elements.get(id);
  } };
  const script = html.slice(html.indexOf("  let selectedRole ="), html.indexOf('  function toggleCleanPassword'));
  const context = vm.createContext({ document, VG_I18N: { getLang: () => 'en', setLang() {}, onChange() {} } });
  vm.runInContext(script, context);
  for (const role of ['admin', 'deo', 'saeo', 'officer']) {
    document.getElementById('officer-id-input').value = 'previous-user';
    document.getElementById('security-pwd-input').value = 'previous-secret';
    document.getElementById('security-pwd-input').type = 'text';
    vm.runInContext(`selectRole('${role}')`, context);
    assert.equal(document.getElementById('officer-id-input').value, '');
    assert.equal(document.getElementById('security-pwd-input').value, '');
    assert.equal(document.getElementById('security-pwd-input').type, 'password');
  }
  document.getElementById('security-pwd-input').value = 'in-progress';
  vm.runInContext("selectRole('officer')", context);
  assert.equal(document.getElementById('security-pwd-input').value, 'in-progress');
});
