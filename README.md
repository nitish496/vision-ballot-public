# Vision Ballot

**An election workflow prototype you can run locally with fictional data.**

Follow a demo from officer sign-in through ballot activation and vote recording. The project includes a browser interface, an Express API, a SQLite database, and an optional ESP32 test device.

![Illustration of the Vision Ballot prototype terminal](frontend/stitch-pages/assets/hero.jpg)

`TypeScript` · `Express` · `SQLite` · `ESP32`

> **Coursework demo.** Use fictional voter records. The database can link a voter record to a vote. This project is unsuitable for real elections or real enrollment data.

## Run the browser demo

Install Node.js 22 or newer and npm. From the repository root, run:

```sh
node scripts/start-demo.cjs
```

On Windows, you can also launch [start-windows.bat](start-windows.bat). The launcher creates a local configuration on first run, migrates and seeds the demo database, and starts the website. Open the frontend URL it prints and keep the launcher running.

## Follow the workflow

1. Sign in with a fictional account and open its role-specific view.
2. Use the officer interface to verify a fictional voter and activate a ballot.
3. Record a demo vote and inspect the result through the app.

The optional ESP32 checks the active ballot and submits a button selection over the local network. Keep its settings in the ignored `config.local.h` file. The [hardware guide](docs/HARDWARE_EVM.md) covers wiring, the matching device key, and troubleshooting.

| Read next | What's inside |
| --- | --- |
| [Architecture](docs/ARCHITECTURE.md) | Frontend, API, roles, and data flow |
| [Camera verification](docs/FACE_RECOGNITION.md) | Simulated and strict modes |
| [Deployment](docs/DEPLOYMENT.md) | Placeholder endpoints and hosted demo account settings |
| [Backend guide](backend/README.md) | API development and testing |

```sh
npm --prefix backend ci
npm --prefix backend run build
npm --prefix backend test
node --test frontend/tests/evm.test.js
```

[MIT](LICENSE) covers the original project code. See the [license scope](LICENSE-SCOPE.md) for bundled material.
