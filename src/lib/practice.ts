/**
 * Practice mode: the same physics, run entirely in the browser, with one
 * person controlling BOTH geckos (keyboard: WASD = left gecko, arrows = right
 * gecko; on phones the buttons drive one gecko at a time and SWAP switches).
 * Nothing is sent to a server and nothing counts toward GTD.
 */
import { NO_INPUT, newWorld, restartStage, step, type Input, type SimEvent, type World } from "../../shared/rush/sim";

/** What the game renderer needs from any client (online or practice). */
export type GameClient = {
  seat: 0 | 1;
  predicted: World | null;
  smooth: { x: number; y: number }[];
  lastDeathAt: number;
  tickLocal(): void;
  setInput(next: Partial<Input>): void;
  pressJump(): void;
  /** practice only */
  local?: boolean;
  setInputFor?(i: 0 | 1, next: Partial<Input>): void;
  pressJumpFor?(i: 0 | 1): void;
  swap?(): void;
};

export class PracticeClient implements GameClient {
  local = true;
  /** the gecko the touch buttons drive */
  seat: 0 | 1 = 0;
  predicted: World;
  smooth = [{ x: 0, y: 0 }, { x: 0, y: 0 }];
  lastDeathAt = -1e9;
  private inputs: [Input, Input] = [{ ...NO_INPUT }, { ...NO_INPUT }];

  constructor(run: number[], private onEvent: (e: SimEvent) => void) {
    this.predicted = newWorld(run);
  }

  setInputFor(i: 0 | 1, next: Partial<Input>) {
    this.inputs[i] = { ...this.inputs[i], ...next };
  }
  pressJumpFor(i: 0 | 1) {
    this.inputs[i] = { ...this.inputs[i], jump: true, jp: this.inputs[i].jp + 1 };
  }
  setInput(next: Partial<Input>) {
    this.setInputFor(this.seat, next);
  }
  pressJump() {
    this.pressJumpFor(this.seat);
  }
  swap() {
    const was = this.seat;
    this.inputs[was] = { ...this.inputs[was], left: false, right: false, jump: false, anchor: false };
    this.seat = was === 0 ? 1 : 0;
  }

  /** Back to the start of this stage. */
  restart() {
    const ev: SimEvent[] = [];
    restartStage(this.predicted, this.seat, ev);
    this.lastDeathAt = performance.now();
    ev.forEach((e) => this.onEvent(e));
  }

  tickLocal() {
    if (this.predicted.status !== "playing") return;
    const events: SimEvent[] = [];
    step(this.predicted, this.inputs, events);
    for (const e of events) {
      if (e.startsWith("death")) this.lastDeathAt = performance.now();
      this.onEvent(e);
    }
  }
}
