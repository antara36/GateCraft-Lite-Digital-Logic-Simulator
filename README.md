# GateCraft Lite — Digital Logic Simulator

Vanilla HTML, CSS and JavaScript logic simulator. The workspace is SVG rebuilt from state on every change. No libraries, no build step, no external requests.

**Live demo:** https://YOUR-USERNAME.github.io/YOUR-REPO-NAME/

## Run
Open `index.html` directly or use VS Code Live Server.

## Features
- **Checkpoint 1:** place, drag, wire and delete AND, OR, NOT, XOR, NAND, NOR, Toggle (`IN`), Clock (`CLK`) and LED (`OUT`) parts on a 20px snap grid. Output pin → input pin wiring; click a wire to delete it. HIGH is lime, LOW is lavender, floating inputs are amber.
- **Checkpoint 2:** double-buffered tick engine with Play, Pause, Step, Reset and a 1–20 Hz speed slider.
- **Checkpoint 3:** Export/Import JSON with full validation, auto-save to `localStorage`, and presets for SR-Latch, Half Adder and Ring Oscillator. If the saved circuit cannot be read, it is copied to `gatecraft.v1.backup` before the SR-Latch preset loads.
- **Extra — Timing diagram:** a live logic-analyzer view of every toggle, clock and LED over the last 80 ticks.
- **Extra — Clock Pulse component:** square wave that flips every 2 ticks.
- **Extra — Undo/Redo:** Ctrl+Z, Ctrl+Y or Ctrl+Shift+Z, plus buttons. Up to 50 steps.
- **Extra — Floating-pin warnings and tooltips:** unconnected inputs turn amber and are counted in the header. Hovering a gate shows its Boolean expression, current inputs and output.

## Tick loop
`step()` in `script.js` has two phases. The read phase builds `inp` (a Map of `"gateId:pin"` → wire value) from the wires' previous values and computes every gate's result into `next`. The write phase copies `next` into each `gate.out` and then into every `wire.v`. No gate ever sees a value written in the same tick, so loops cannot recurse.

Each wire adds one tick of delay. A change at an input reaches an LED after one tick per gate in the chain: a two-level circuit such as the Half Adder shows its settled result three ticks after an input changes. Step through with **Step** to see this.

## Undo / Redo
Undo is snapshot-based. Before every edit that changes the circuit (placing, moving, wiring, unwiring, deleting, toggling an input, loading a preset, clearing, importing), the current state is serialized with `ser()` and pushed onto `undoSnap` by `checkpoint()` or `pushUndo()`. Any new edit clears `redoSnap`.

- **Undo:** the current state goes onto `redoSnap`, and the popped snapshot is restored through `applySnap()` → `load()`.
- **Redo:** mirrors undo with `redoSnap` and `undoSnap` swapped.
- **Depth:** 50 snapshots (`MAX_UNDO`). The oldest is discarded first.
- **Dragging** a gate records one entry for the whole drag, taken when the gate first moves.
- **Limitations:** undo/redo reloads the circuit, so the tick counter returns to 0 and the timing diagram history is cleared. Play/Pause is not changed. Simulation Reset is not an edit and is not undoable.

## JSON schema
```json
{ "version": 1,
  "gates": [{ "id": 1, "type": "NOR", "x": 240, "y": 60, "on": 0 }],
  "wires": [{ "id": 7, "from": 3, "to": 1, "pin": 1 }] }
```
`type` is one of `AND OR XOR NAND NOR NOT IN CLK OUT`. `on` is the switch state for `IN`. `pin` is the input pin index on the `to` gate.

`load()` validates the whole file before changing the board. If any check fails, the board is left unchanged and an error is shown. It rejects:
- unknown gate types,
- duplicate gate IDs,
- non-numeric coordinates,
- wires whose `from` or `to` gate does not exist,
- wires whose `from` gate is an `OUT` LED (an LED has no output pin),
- pin indexes outside the target gate's input range,
- two wires on the same input pin.

Wires with a missing or duplicate `id` are accepted and given a fresh ID.

## Question 01 — Two SR-Latch ticks, and why the second buffer matters
Preset: `Q = NOR(R, Qb)` is gate G2, `Qb = NOR(S, Q)` is gate G3. R=0, S=1. After `reset()` all wires are 0 except the S wire (`w.v=1`).

**Tick 1.** The read phase fills `inp`: G2 sees R=0 and the Qb wire=0, G3 sees S=1 and the Q wire=0. So `next` = {G2: NOR(0,0)=1, G3: NOR(1,0)=0}. The write phase sets `G2.out=1`, `G3.out=0`, then the wires `w.v` (G2→G3 becomes 1, G3→G2 stays 0).

**Tick 2.** G2 reads R=0 and Qb=0, so `next` G2=1. G3 reads S=1 and Q=1, so G3=0. Nothing changes, so the latch holds Q=1. Set S back to 0 and it still holds, because Q keeps G3 at 0.

```js
wires.forEach(w=>inp.set(w.to+":"+w.pin,w.v));   // read phase
gates.forEach(g=>{ ... next.set(g.id, ...) });   // compute all
next.forEach((v,id)=>{gates.get(id).out=v});     // write phase
wires.forEach(w=>{w.v=next.get(w.from)});
```
**If wires were updated directly:** G3 would see G2's new output within the same tick, so results would depend on the order gates sit in the `gates` Map. Several gates would change in one "tick", and the latch could settle differently depending on which gate was evaluated first. Per-tick behaviour, the oscillation of a ring oscillator and the timing diagram would all be wrong. If it were done by recursion instead, the Q↔Qb loop would never terminate (stack overflow).

## Question 02 — Deleting a gate with 3 wires, and ID clashes
`removeGate(id)` cleans up:
```js
checkpoint();                                  // undo snapshot first
wires=wires.filter(w=>w.from!==id&&w.to!==id); // all 3 wires, in and out
gates.delete(id); hist.delete(id);             // gate + its timing history
if(selected===id)selected=null; if(pending===id)pending=null;
commit(...)                                    // save() to localStorage, then render()
```
On screen, `render()` rebuilds the SVG from state, so the gate card, its pins, the 3 wires and any rubber-band wire disappear. The timing diagram drops its row. Pins on other gates that lost a wire turn amber automatically, because the floating count is derived from the remaining wires. The status line reports how many wires were removed.

**ID clashes:** `load()` sets `nextId = max(all imported gate and wire IDs) + 1`, and `uid()` also skips any ID already used by a gate or wire. A gate placed after an import therefore always gets a fresh ID. Imported wires with a missing or duplicate ID get a new one.

## Test checklist
- [ ] Place all part types, drag them, delete one with wires attached
- [ ] Wire output → input, replace a wire on an occupied pin, delete a wire by clicking it
- [ ] Try to wire from an LED: nothing happens
- [ ] SR-Latch: toggle S and R, step tick by tick
- [ ] Ring Oscillator runs at 1×–20 Hz without freezing
- [ ] Half Adder truth table (00, 01, 10, 11)
- [ ] Undo and redo: place, move, wire, delete, toggle an input, load a preset, clear
- [ ] Ctrl+Z / Ctrl+Y / Ctrl+Shift+Z; a new edit after undo clears redo
- [ ] Export, clear, import: circuit restored; place a new gate (no ID clash)
- [ ] Import a file whose wire starts at an LED: error shown, board unchanged
- [ ] Reload: circuit restored from localStorage
- [ ] Corrupt the saved JSON in devtools, reload: backup kept, SR-Latch loaded
- [ ] Import an invalid file: error shown, board unchanged
- [ ] Console clean; mobile viewport

## Screenshots

1. **Editor** (`screenshots/Editor.png`)
   The whole website when first opened.

   ![Editor](screenshots/Editor.png)

2. **Switch, wire and LED** (`screenshots/image1.png`)
   The app with a switch, wire and LED connected. The LED is lit and the wire is green (HIGH).

   ![Switch, wire and LED](screenshots/image1.png)

3. **SR-Latch at tick 2** (`screenshots/SRLatch.png`)
   The SR-Latch preset after two Step presses. The header shows `TICK 2` and the Q output is lit.

   ![SR-Latch at tick 2](screenshots/SRLatch.png)

4. **Timing diagram** (`screenshots/Ringosc1.png`)
   The live waveform panel after running the Ring Oscillator for about 10 seconds.

   ![Timing diagram](screenshots/Ringosc1.png)

5. **Clean browser console** (`screenshots/Console.png`)
   The browser DevTools Console with no errors after wiring, deleting, importing and exporting.

   ![Clean console](screenshots/Console.png)

## Source code
https://github.com/antara36/GateCraft-Lite-Digital-Logic-Simulator.git

## Live Demo
https://antara36.github.io/GateCraft-Lite-Digital-Logic-Simulator/

## Deploy
Settings → Pages → Deploy from a branch → `main` → `/ (root)` → Save.
