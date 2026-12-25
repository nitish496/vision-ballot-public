// Start the strict-face backend in a loopback-only, read-only password
// preview mode for local UI evaluation. Normal `npm run dev` is unchanged.
process.env.NODE_ENV = "development";
process.env.FACE_MODE = "strict";
process.env.LOCAL_PASSWORD_PREVIEW = "true";
require("../src/server");
