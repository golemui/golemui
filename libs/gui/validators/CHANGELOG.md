## 3.0.0-alpha.3 (2026-12-08)

This was a version bump only for gui-validators to align it with other projects, there were no code changes.

## 3.0.0-alpha.2 (2026-11-30)

### 🚀 Features

- ⚠️  require Vue 3.5 and move the internal helpers out of the main entry of @golemui/core ([#639](https://github.com/golemui/golemui/pull/639))

### ⚠️  Breaking Changes

- require Vue 3.5 and move the internal helpers out of the main entry of @golemui/core  ([#639](https://github.com/golemui/golemui/pull/639))
  two changes of the package surface.
  @golemui/core: filterTap, assertNoPropCollisions, cloneObject and shortUUID are internal helpers in @golemui/core/internals, which is not public API. makeRepeaterItemConfig is removed. Copy a helper into your code if you used it.
  @golemui/vue and @golemui/gui-vue need Vue 3.5 or later. The optional vue peer of @golemui/gui-components is ^3.5.0, which its generated Vue typings already needed.

### ❤️ Thank You

- Joan Llenas

## 3.0.0-alpha.1 (2026-11-23)

This was a version bump only for gui-validators to align it with other projects, there were no code changes.

## 3.0.0-alpha.0 (2026-11-22)

This was a version bump only for gui-validators to align it with other projects, there were no code changes.

## 2.3.0 (2026-11-17)

This was a version bump only for gui-validators to align it with other projects, there were no code changes.

## 2.3.0-rc.0 (2026-11-17)

This was a version bump only for gui-validators to align it with other projects, there were no code changes.

## 2.2.1 (2026-11-16)

This was a version bump only for gui-validators to align it with other projects, there were no code changes.

## 2.2.1-rc.0 (2026-11-16)

This was a version bump only for gui-validators to align it with other projects, there were no code changes.

## 2.2.0 (2026-11-13)

This was a version bump only for gui-validators to align it with other projects, there were no code changes.

## 2.2.0-rc.2 (2026-11-13)

This was a version bump only for gui-validators to align it with other projects, there were no code changes.

## 2.2.0-rc.1 (2026-11-12)

This was a version bump only for gui-validators to align it with other projects, there were no code changes.

## 2.2.0-rc.0 (2026-11-12)

This was a version bump only for gui-validators to align it with other projects, there were no code changes.

## 2.1.2 (2026-11-10)

This was a version bump only for gui-validators to align it with other projects, there were no code changes.

## 2.1.2-rc.0 (2026-11-09)

This was a version bump only for gui-validators to align it with other projects, there were no code changes.

## 2.1.1 (2026-11-04)

### 🩹 Fixes

- **gui-validators:** accept an empty string in an optional string field and check uniqueItems ([#557](https://github.com/golemui/golemui/pull/557))

### ❤️ Thank You

- Mud Scientist @mudscientist

## 2.1.1-rc.0 (2026-11-03)

### 🩹 Fixes

- **gui-validators:** accept an empty string in an optional string field and check uniqueItems ([#557](https://github.com/golemui/golemui/pull/557))

### ❤️ Thank You

- Mud Scientist @mudscientist

## 2.1.0 (2026-10-30)

### 🚀 Features

- add OTP widget and exactLength validator ([#467](https://github.com/golemui/golemui/pull/467))
- add slider and range slider widgets ([#464](https://github.com/golemui/golemui/pull/464))

### ❤️ Thank You

- Raúl Jiménez @Elecash

## 2.1.0-rc.3 (2026-10-30)

This was a version bump only for gui-validators to align it with other projects, there were no code changes.

## 2.1.0-rc.2 (2026-10-29)

This was a version bump only for gui-validators to align it with other projects, there were no code changes.

## 2.1.0-rc.1 (2026-10-23)

### 🚀 Features

- add OTP widget and exactLength validator ([#467](https://github.com/golemui/golemui/pull/467))
- add slider and range slider widgets ([#464](https://github.com/golemui/golemui/pull/464))

### ❤️ Thank You

- Raúl Jiménez @Elecash

## 2.1.0-rc.0 (2026-10-15)

This was a version bump only for gui-validators to align it with other projects, there were no code changes.

# 2.0.0 (2026-10-13)

This was a version bump only for gui-validators to align it with other projects, there were no code changes.

## 2.0.0-rc.5 (2026-10-13)

This was a version bump only for gui-validators to align it with other projects, there were no code changes.

## 2.0.0-rc.4 (2026-10-11)

This was a version bump only for gui-validators to align it with other projects, there were no code changes.

## 2.0.0-rc.3 (2026-10-11)

This was a version bump only for gui-validators to align it with other projects, there were no code changes.

## 2.0.0-rc.2 (2026-10-10)

This was a version bump only for gui-validators to align it with other projects, there were no code changes.

## 2.0.0-rc.1 (2026-10-09)

This was a version bump only for gui-validators to align it with other projects, there were no code changes.

## 2.0.0-rc.0 (2026-10-08)

This was a version bump only for gui-validators to align it with other projects, there were no code changes.

## 1.6.0 (2026-10-03)

This was a version bump only for gui-validators to align it with other projects, there were no code changes.

## 1.6.0-rc.1 (2026-10-02)

This was a version bump only for gui-validators to align it with other projects, there were no code changes.

## 1.6.0-rc.0 (2026-10-02)

This was a version bump only for gui-validators to align it with other projects, there were no code changes.

## 1.5.1 (2026-09-23)

This was a version bump only for gui-validators to align it with other projects, there were no code changes.

## 1.5.1-rc.0 (2026-09-23)

This was a version bump only for gui-validators to align it with other projects, there were no code changes.

## 1.5.0 (2026-09-14)

### 🚀 Features

- **gui-components:** add file upload widgets ([#332](https://github.com/golemui/golemui/pull/332))

### 🩹 Fixes

- **gui-validators:** report the required message when a required files value is absent ([#355](https://github.com/golemui/golemui/pull/355))

### ❤️ Thank You

- Mud Scientist @mudscientist
- Raúl Jiménez @Elecash

## 1.5.0-rc.2 (2026-09-14)

This was a version bump only for gui-validators to align it with other projects, there were no code changes.

## 1.5.0-rc.1 (2026-09-07)

### 🩹 Fixes

- **gui-validators:** report the required message when a required files value is absent ([#355](https://github.com/golemui/golemui/pull/355))

### ❤️ Thank You

- Mud Scientist @mudscientist

## 1.5.0-rc.0 (2026-09-04)

### 🚀 Features

- **gui-components:** add file upload widgets ([#332](https://github.com/golemui/golemui/pull/332))

### ❤️ Thank You

- Raúl Jiménez @Elecash

## 1.4.0 (2026-08-26)

This was a version bump only for gui-validators to align it with other projects, there were no code changes.

## 1.4.0-rc.0 (2026-08-26)

This was a version bump only for gui-validators to align it with other projects, there were no code changes.

## 1.3.0 (2026-08-16)

This was a version bump only for gui-validators to align it with other projects, there were no code changes.

## 1.3.0-rc.0 (2026-08-14)

This was a version bump only for gui-validators to align it with other projects, there were no code changes.

## 1.2.1 (2026-08-11)

This was a version bump only for gui-validators to align it with other projects, there were no code changes.

## 1.2.1-rc.0 (2026-08-11)

This was a version bump only for gui-validators to align it with other projects, there were no code changes.

## 1.2.0 (2026-08-04)

### 🩹 Fixes

- **gui-validators:** fail loudly on unknown custom rules and string formats ([024b41db](https://github.com/golemui/golemui/commit/024b41db))
- **gui-validators:** make initValidators fail loudly on unknown configs ([#237](https://github.com/golemui/golemui/pull/237))

### ❤️ Thank You

- Mud Scientist @mudscientist

## 1.1.1-rc.3 (2026-08-04)

This was a version bump only for gui-validators to align it with other projects, there were no code changes.

## 1.1.1-rc.2 (2026-08-03)

This was a version bump only for gui-validators to align it with other projects, there were no code changes.

## 1.1.1-rc.1 (2026-08-02)

This was a version bump only for gui-validators to align it with other projects, there were no code changes.

## 1.1.1-rc.0 (2026-08-01)

### 🩹 Fixes

- **gui-validators:** fail loudly on unknown custom rules and string formats ([024b41db](https://github.com/golemui/golemui/commit/024b41db))
- **gui-validators:** make initValidators fail loudly on unknown configs ([#237](https://github.com/golemui/golemui/pull/237))

### ❤️ Thank You

- Mud Scientist @mudscientist

## 1.1.0 (2026-07-21)

### 🚀 Features

- add time input ([#217](https://github.com/golemui/golemui/pull/217))

### ❤️ Thank You

- Raúl Jiménez @Elecash

## 1.0.3 (2026-07-02)

This was a version bump only for gui-validators to align it with other projects, there were no code changes.

## 1.0.2 (2026-06-26)

This was a version bump only for gui-validators to align it with other projects, there were no code changes.

## 1.0.1 (2026-06-15)

This was a version bump only for gui-validators to align it with other projects, there were no code changes.

# 1.0.0 (2026-06-14)

### 🩹 Fixes

- added license field and copied license to all publishable packages ([#189](https://github.com/golemui/golemui/pull/189))

### ❤️ Thank You

- Mud Scientist @mudscientist

## 1.0.0-rc.5 (2026-06-14)

This was a version bump only for gui-validators to align it with other projects, there were no code changes.

## 1.0.0-rc.4 (2026-06-14)

### 🩹 Fixes

- added license field and copied license to all publishable packages ([#189](https://github.com/golemui/golemui/pull/189))

### ❤️ Thank You

- Mud Scientist @mudscientist

## 1.0.0-rc.3 (2026-06-13)

This was a version bump only for gui-validators to align it with other projects, there were no code changes.

## 1.0.0-rc.2 (2026-06-10)

This was a version bump only for gui-validators to align it with other projects, there were no code changes.

## 1.0.0-rc.1 (2026-06-10)

This was a version bump only for gui-validators to align it with other projects, there were no code changes.

## 1.0.0-rc.0 (2026-06-09)

This was a version bump only for gui-validators to align it with other projects, there were no code changes.

## 0.17.0 (2026-06-08)

This was a version bump only for gui-validators to align it with other projects, there were no code changes.

## 0.16.2 (2026-05-30)

This was a version bump only for gui-validators to align it with other projects, there were no code changes.

## 0.16.1 (2026-05-30)

This was a version bump only for gui-validators to align it with other projects, there were no code changes.

## 0.16.0 (2026-05-30)

This was a version bump only for gui-validators to align it with other projects, there were no code changes.

## 0.15.1 (2026-05-27)

This was a version bump only for gui-validators to align it with other projects, there were no code changes.

## 0.15.0 (2026-05-26)

### 🩹 Fixes

- release from 0.0.0 ([#134](https://github.com/golemui/golemui/pull/134))

### ❤️ Thank You

- Mud Scientist
- Raúl Jiménez @Elecash

## 0.14.0 (2026-05-21)

This was a version bump only for gui-validators to align it with other projects, there were no code changes.

## 0.13.3 (2026-05-19)

This was a version bump only for gui-validators to align it with other projects, there were no code changes.

## 0.13.2 (2026-05-19)

This was a version bump only for gui-validators to align it with other projects, there were no code changes.

## 0.13.1 (2026-05-18)

This was a version bump only for gui-validators to align it with other projects, there were no code changes.

## 0.13.0 (2026-05-18)

This was a version bump only for gui-validators to align it with other projects, there were no code changes.

## 0.12.2 (2026-05-16)

This was a version bump only for gui-validators to align it with other projects, there were no code changes.

## 0.12.1 (2026-05-16)

This was a version bump only for gui-validators to align it with other projects, there were no code changes.

## 0.12.0 (2026-05-16)

This was a version bump only for gui-validators to align it with other projects, there were no code changes.