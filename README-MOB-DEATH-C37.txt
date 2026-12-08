Moddcraft ALPHA.37 — mob death animation

All animal types (pig, sheep, cow and chicken) now play the same client-side death sequence as players: red tint, fall/tumble, shrinking disappearance, then white particles. The authoritative simulation emits a short-lived serializable animalDeathEvents list before removing the animal; drops and XP remain server-authoritative.

Validation: TypeScript syntax, JSON manifests and ZIP integrity were checked locally. The official modd.io build, Security Check and a published multiplayer session were not run in this environment.
