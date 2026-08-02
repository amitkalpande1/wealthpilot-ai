import { eveChannel } from "eve/channels/eve";
import { localDev } from "eve/channels/auth";

// This agent runs locally only (`eve dev` on http://localhost:2000).
// localDev() accepts requests addressed to a loopback hostname, which is
// exactly the browser + curl traffic we get in local development.
// CORS lets the Next.js app at http://localhost:3000 call the eve HTTP
// session routes directly from the browser.
export default eveChannel({
  auth: [localDev()],
  cors: {
    origin: ["http://localhost:3000", "http://127.0.0.1:3000"],
    methods: ["GET", "POST"],
    allowedHeaders: ["content-type"],
  },
});
