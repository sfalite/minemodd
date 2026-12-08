Moddcraft Alpha 0.1.35 — 3D Held Items

- First-person held objects now reuse the same 3D model builder as dropped world items.
- Remote player avatars also show the selected item's 3D object in their hand.
- Blocks are cubes; pickaxes and sticks use tool geometry; apples use a volume mesh; plants retain crossing planes plus a stem; other items use faceted 3D meshes.
- Swapping the selected hotbar slot replaces the held model. Empty slots and dead players hide it.
- Held model geometry/materials are cleaned up on replacement; shared icon textures remain cached for reuse.

Validation: TypeScript parser diagnostics and JSON syntax checks are included for this package build. The official modd.io test/build still must be run in the editor with dependencies installed.
