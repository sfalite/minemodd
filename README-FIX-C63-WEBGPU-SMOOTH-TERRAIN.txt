Moddcraft C63 — WebGPU destination usage and smoother terrain

- Explicitly configures the WebGPU canvas swapchain with COPY_DST + RENDER_ATTACHMENT so browser/Dawn presentation-copy paths do not fail with the reported destination texture usage validation error.
- Fixes the precise failing upload path: the atlas destination texture passed to `copyExternalImageToTexture()` now includes COPY_DST, TEXTURE_BINDING, and RENDER_ATTACHMENT, as required by Chromium/Dawn's external-image upload validation. The placeholder atlas uses the same flags. The offscreen scene color target also includes COPY_DST while preserving texture sampling and render-pass usage.
- Splits the terrain's unsmoothed and smoothed height caches and applies a deterministic weighted 5x5 low-pass filter to terrain, preserving the flat spawn platform and keeping wet columns below their water plane. The shared absolute-coordinate neighborhood keeps chunk boundaries seamless.
- Lowers small-scale terrain noise, ridge breakup, ravine depth, dune amplitude, and mountain spine intensity; smooths volcanic uplift and lake-edge masks; and uses spatially coherent noise for lake/river beds instead of per-column random depth changes.
- Bumps the terrain cache namespace to C63 so persisted terrain cannot hide the new surface profile.

Validation note: static validation and deterministic chunk tests should be run on the packaged source. The WebGPU usage correction specifically addresses the reported descriptor error, but actual browser presentation must still be verified in the modd.io iframe.
