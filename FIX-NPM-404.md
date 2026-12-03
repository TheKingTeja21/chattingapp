# Fix for the LiveKit npm 404

The Node backend imports `livekit-server-sdk`. The matching npm package is also named `livekit-server-sdk` (unscoped), not `@livekit/server-sdk`.

The dependency in `package.json` is corrected to:

```json
"livekit-server-sdk": "^2.13.3"
```

After extracting this project, run `npm install` from this folder.
