import assert from "node:assert/strict";
import { test } from "node:test";
import { renderLoop } from "./render-loop.ts";
import { preferredQuality, qualityPresets, renderDimensions } from "./render-quality.ts";

test("coalesces requests, limits rendering, and stops after settling or hiding", () => {
  const pending = new Map();
  let id = 0;
  globalThis.requestAnimationFrame = cb => {
    pending.set(++id, cb);
    return id;
  };
  globalThis.cancelAnimationFrame = handle => pending.delete(handle);
  const step = ms => {
    const callbacks = [...pending.values()];
    pending.clear();
    callbacks.forEach(cb => cb(ms));
  };
  try {
    const times = [];
    const loop = renderLoop(ms => {
      times.push(ms);
      return times.length < 2;
    });
    loop.request();
    assert.equal(pending.size, 0);
    loop.pause(false);
    loop.request();
    loop.request();
    assert.equal(pending.size, 1);
    step(0);
    step(16);
    step(33);
    step(75);
    assert.deepEqual(times, [0, 33]);
    assert.equal(pending.size, 0);
    loop.request();
    loop.pause(true);
    loop.request();
    step(100);
    assert.equal(pending.size, 0);
    loop.pause(false);
    loop.pause(false);
    step(130);
    assert.deepEqual(times, [0, 33, 130]);
    assert.equal(pending.size, 0);
  } finally {
    delete globalThis.requestAnimationFrame;
    delete globalThis.cancelAnimationFrame;
  }
});

test("first visits and old defaults choose the preview, explicit settings survive", () => {
  const { performance, original, high } = qualityPresets;
  assert.deepEqual(preferredQuality({}), performance);
  assert.deepEqual(preferredQuality({ rendering: original }), performance);
  assert.deepEqual(preferredQuality({ rendering: { ...performance, transmission: .5 } }), performance);
  assert.deepEqual(preferredQuality({ rendering: original, renderingVersion: 1 }), original);
  assert.deepEqual(preferredQuality({ rendering: high }), high);
  const custom = { ...original, scale: 95 };
  assert.deepEqual(preferredQuality({ rendering: custom }), custom);
});

test("the default 3D buffer stays within its pixel budget on high-DPI screens", () => {
  for (const [width, height] of [[390, 844], [1920, 1080], [3840, 2160], [5120, 1440]]) {
    const size = renderDimensions(qualityPresets.performance, width, height, 1, 3, 8192);
    assert.ok(size.width * size.height <= 1_440_000);
    assert.ok(size.ratio <= .8);
  }
});
