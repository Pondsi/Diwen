// Non-linguistic deterministic content: measured quantities.
//
// A measurement is not language; it is a determinate predicate with numeric
// payload. Diwen carries it as a canonical structure so that encode/decode is
// lossless and language-independent:
//
//   { kind: 'measurement', quantity: <conceptId>, value: <number>, unit: <conceptId> }
//
// Numbers are normalised to { mantissa, exponent } so that 23.5 and 23.50 are
// the same payload and floats never leak into the wire format.

import { ROOT_SPACE } from '../core/rootcode.js';

export const MEASUREMENT_KIND = 'measurement';

function assertConceptId(id, label) {
  if (!Number.isInteger(id) || id < 0 || id >= ROOT_SPACE) {
    throw new Error(label + ' must be an integer concept id in 0..' + (ROOT_SPACE - 1) + ': ' + id);
  }
}

/** Normalise a finite number to an integer mantissa + base-10 exponent. */
export function normalizeNumber(value) {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new Error('value must be a finite number: ' + value);
  }
  if (value === 0) return { mantissa: 0, exponent: 0 };
  let mantissa = value;
  let exponent = 0;
  // Scale until the mantissa is an integer (bounded loop guards float noise).
  while (!Number.isInteger(mantissa) && exponent > -30) {
    mantissa *= 10;
    exponent -= 1;
  }
  mantissa = Math.round(mantissa);
  while (mantissa !== 0 && mantissa % 10 === 0) {
    mantissa /= 10;
    exponent += 1;
  }
  return { mantissa, exponent };
}

export function denormalizeNumber(n) {
  // Divide for negative exponents: 312/10 lands on the same double as the
  // literal 31.2, whereas 312*0.1 drifts.
  if (n.exponent >= 0) return n.mantissa * Math.pow(10, n.exponent);
  return n.mantissa / Math.pow(10, -n.exponent);
}

/** Measurement -> canonical payload (stable JSON-safe object). */
export function encodeMeasurement({ quantity, value, unit }) {
  assertConceptId(quantity, 'quantity');
  assertConceptId(unit, 'unit');
  const { mantissa, exponent } = normalizeNumber(value);
  return {
    kind: MEASUREMENT_KIND,
    quantity,
    mantissa,
    exponent,
    unit,
  };
}

/** Canonical payload -> measurement object with the original numeric value. */
export function decodeMeasurement(payload) {
  if (!payload || payload.kind !== MEASUREMENT_KIND) {
    throw new Error('not a measurement payload');
  }
  const { quantity, mantissa, exponent, unit } = payload;
  assertConceptId(quantity, 'quantity');
  assertConceptId(unit, 'unit');
  if (!Number.isInteger(mantissa)) throw new Error('mantissa must be integer: ' + mantissa);
  if (!Number.isInteger(exponent)) throw new Error('exponent must be integer: ' + exponent);
  return {
    kind: MEASUREMENT_KIND,
    quantity,
    value: denormalizeNumber({ mantissa, exponent }),
    unit,
  };
}

/** Canonical string form used for equality checks and hashing. */
export function measurementKey(payload) {
  return [MEASUREMENT_KIND, payload.quantity, payload.mantissa, payload.exponent, payload.unit].join(':');
}

export function measurementsEqual(a, b) {
  return measurementKey(encodeMeasurement(a)) === measurementKey(encodeMeasurement(b));
}
