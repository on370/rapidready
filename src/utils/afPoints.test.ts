import {
  type AfBox,
  projectAfBoxToOrientation,
  isAspectCompatibleWithSensor,
} from './afPoints.ts';

function assert(condition: boolean, msg?: string) {
  if (!condition) throw new Error(msg || 'Assertion failed');
}

function assertClose(actual: number, expected: number, eps = 1e-9, label = '') {
  if (Math.abs(actual - expected) > eps) {
    throw new Error(`${label ? label + ': ' : ''}Expected ${expected}, got ${actual}`);
  }
}

console.log('Testing AF points orientation projection & aspect guard...');

const baseBox: AfBox = {
  cx: 0.25,
  cy: 0.10,
  width: 0.06,
  height: 0.04,
  kind: 'active',
};

// Orientation 1 (Normal)
{
  const p = projectAfBoxToOrientation(baseBox, 1);
  assertClose(p.cx, 0.25, 1e-9, 'o1 cx');
  assertClose(p.cy, 0.10, 1e-9, 'o1 cy');
  assertClose(p.width, 0.06, 1e-9, 'o1 w');
  assertClose(p.height, 0.04, 1e-9, 'o1 h');
}

// Orientation 3 (180 deg)
{
  const p = projectAfBoxToOrientation(baseBox, 3);
  assertClose(p.cx, 0.75, 1e-9, 'o3 cx');
  assertClose(p.cy, 0.90, 1e-9, 'o3 cy');
  assertClose(p.width, 0.06, 1e-9, 'o3 w');
  assertClose(p.height, 0.04, 1e-9, 'o3 h');
}

// Orientation 6 (90 deg CW portrait)
{
  const p = projectAfBoxToOrientation(baseBox, 6);
  assertClose(p.cx, 0.90, 1e-9, 'o6 cx');
  assertClose(p.cy, 0.25, 1e-9, 'o6 cy');
  assertClose(p.width, 0.04, 1e-9, 'o6 w');
  assertClose(p.height, 0.06, 1e-9, 'o6 h');
}

// Orientation 8 (270 deg CW / 90 deg CCW portrait)
{
  const p = projectAfBoxToOrientation(baseBox, 8);
  assertClose(p.cx, 0.10, 1e-9, 'o8 cx');
  assertClose(p.cy, 0.75, 1e-9, 'o8 cy');
  assertClose(p.width, 0.04, 1e-9, 'o8 w');
  assertClose(p.height, 0.06, 1e-9, 'o8 h');
}

// Aspect ratio crop guard
{
  // Uncropped 3:2 landscape
  assert(isAspectCompatibleWithSensor(6000, 4000, 1.5, 1), '3:2 landscape should match');
  // Uncropped 3:2 portrait (90 deg CW)
  assert(isAspectCompatibleWithSensor(4000, 6000, 1.5, 6), '3:2 portrait (o=6) should match');
  // 1:1 square crop from 3:2 sensor -> incompatible
  assert(!isAspectCompatibleWithSensor(4000, 4000, 1.5, 1), '1:1 crop from 3:2 should be rejected');
  // 4:5 portrait crop from 3:2 portrait -> incompatible (0.8 vs 0.667 => ~20% diff)
  assert(!isAspectCompatibleWithSensor(4000, 5000, 1.5, 6), '4:5 crop from 3:2 portrait should be rejected');
  // Missing sensor aspect -> permissive true
  assert(isAspectCompatibleWithSensor(4000, 4000, null, 1), 'null sensorAspect should return true');
}

console.log('All AF points tests passed.');
