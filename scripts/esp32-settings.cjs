const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const root = path.resolve(__dirname, '..');
const sketch = path.join(root, 'esp32-firmware', 'evm_connectivity_test');
const local = path.join(sketch, 'config.local.h');
const saved = process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, 'VisionBallot', 'esp32-config.local.h');
if (!saved) throw new Error('Windows LOCALAPPDATA is unavailable.');
fs.mkdirSync(path.dirname(saved), { recursive: true });

if (process.argv.includes('--edit')) {
  if (!fs.existsSync(local)) fs.copyFileSync(fs.existsSync(saved) ? saved : path.join(sketch, 'config.example.h'), local);
  console.log('Edit the settings in Notepad, save the file, then close Notepad.');
  const result = spawnSync('notepad.exe', [local], { stdio: 'inherit' });
  if (result.error || result.status !== 0) throw new Error('Could not open Notepad.');
  const contents = fs.readFileSync(local, 'utf8');
  if (/YOUR_2_4_GHZ_WIFI|YOUR_WIFI_PASSWORD|YOUR_BOOTH_UUID/.test(contents)) {
    console.log('Some placeholders remain. Run this setup again after filling them.');
  }
  fs.copyFileSync(local, saved);
  console.log('Settings saved on this Windows computer and in the sketch folder.');
} else if (fs.existsSync(local)) {
  // Keep an existing sketch configuration; never silently overwrite it.
  if (!fs.existsSync(saved)) fs.copyFileSync(local, saved);
} else if (fs.existsSync(saved)) {
  fs.copyFileSync(saved, local);
  console.log('Restored saved ESP32 settings to this project folder.');
} else {
  console.log('For one-time ESP32 setup, run setup-esp32-windows.bat.');
}
