Moddcraft Alpha 0.1.41 (C41)

Fix for startup error: "cannot read properties of undefined (reading elements)".

Cause: SSAOEffect was incorrectly constructed with (scene, camera, options). The API expects (camera, normalBufferTexture, options). C41 adds a NormalPass and passes its texture to SSAOEffect. If SSAO initialization fails, the game uses the lighter postprocessing chain; if postprocessing fails during rendering on a device, it falls back to WebGLRenderer.render(scene, camera).

This fix is in client/renderer.ts. The official modd.io build and in-editor startup still need to be tested.
