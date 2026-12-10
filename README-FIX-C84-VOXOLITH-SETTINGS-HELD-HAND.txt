Moddcraft V0.1 ALPHA.84

Graphics settings are stored locally and restored before the first match/render frame. The same manual values are passed through the Voxolith bridge and replayed if the WebGPU host initializes later. The renderer does not adjust quality based on FPS/GPU timing.

The Voxolith renderer uses quality tier for render scale, cloud density, and mob culling; resolution scale is applied to the WebGPU canvas; shadows, reflections, textures, and post-processing are applied from the saved Settings values.

In first person, a non-empty selected slot hides the entire bare hand and displays the selected item/block. Selecting an empty slot restores the hand. This behavior is implemented in Three.js and Voxolith.

Validation note: source syntax and package integrity are checked locally; live visual behavior still requires testing in the modd.io runtime.
