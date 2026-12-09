C54 notes

Experimental full-scene WebGPU compatibility host. Renders current terrain chunks, sky, world-anchored clouds, sun/moon, player/mob proxies, held items, drops, falling sand, rain, and combat/death particles. Terrain atlas and scene stream arrive through the Voxolith bridge protocol. Three.js is kept as the safe fallback until the complete upstream Voxolith renderer can be bundled with its required Bun/Vite build setup and validated in Modd.io.
