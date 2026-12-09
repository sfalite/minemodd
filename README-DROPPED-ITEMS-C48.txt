Moddcraft C48 — thrown item drops

Manual G drops now spawn at an exact world-space point in front of the player, beyond the normal pickup radius, and use a deterministic forward/up impulse. If a solid block occupies that point, the server checks side-offset alternatives. An upward/outward fallback prevents loss in a tight space. Shift+G still drops the selected stack; G still drops one item.

Death drops are scattered in a deterministic golden-angle ring around the death location and receive outward/upward velocity instead of all spawning at one coordinate. Regular block-mining drops preserve their block-center behavior.
