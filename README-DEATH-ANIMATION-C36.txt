Moddcraft Alpha 0.1.36 — Death animation

When a player dies, clients render the player in a red tint. The character tips to the ground over roughly 540 ms, shrinks into the ground over the next 470 ms, then emits a short burst of white particles. The local client briefly moves to a death-view camera so the body animation can be seen beneath the death dialog. Remote death sequences are anchored to the last death position and continue long enough to complete even if Respawn is clicked quickly.

This is a client-side visual effect. The authoritative simulation continues to control death, inventory drops and respawn. The effect uses a bounded particle array and a single Three.js Points draw call.

Validation status: static TypeScript syntax and JSON/ZIP checks can be run locally; the official modd.io CLI build, Security Check and a published multiplayer session must still be verified in the editor.
