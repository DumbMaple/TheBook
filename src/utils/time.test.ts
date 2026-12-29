import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { format12HourLabel, normalizeDueTime, parse24Hour, to24Hour } from './time.ts';

describe('scroll time picker helpers', () => {
  it('parses midnight and noon accurately', () => {
    assert.deepEqual(parse24Hour('00:00'), { hour12: 12, minute: 0, period: 'AM' });
    assert.deepEqual(parse24Hour('12:00'), { hour12: 12, minute: 0, period: 'PM' });
    assert.deepEqual(parse24Hour('12:45'), { hour12: 12, minute: 45, period: 'PM' });
  });

  it('parses standard morning and evening times', () => {
    assert.deepEqual(parse24Hour('08:30'), { hour12: 8, minute: 30, period: 'AM' });
    assert.deepEqual(parse24Hour('21:05'), { hour12: 9, minute: 5, period: 'PM' });
  });

  it('falls back to 9:00 AM for empty or malformed values', () => {
    assert.deepEqual(parse24Hour(''), { hour12: 9, minute: 0, period: 'AM' });
    assert.deepEqual(parse24Hour('invalid'), { hour12: 9, minute: 0, period: 'AM' });
  });

  it('converts 12-hour wheel parts back to 24-hour HH:mm strings', () => {
    assert.equal(to24Hour({ hour12: 12, minute: 0, period: 'AM' }), '00:00');
    assert.equal(to24Hour({ hour12: 12, minute: 30, period: 'PM' }), '12:30');
    assert.equal(to24Hour({ hour12: 9, minute: 5, period: 'PM' }), '21:05');
    assert.equal(to24Hour({ hour12: 7, minute: 15, period: 'AM' }), '07:15');
  });

  it('formats labels cleanly and uses emptyLabel when unset', () => {
    assert.equal(format12HourLabel('00:05'), '12:05 AM');
    assert.equal(format12HourLabel('12:00'), '12:00 PM');
    assert.equal(format12HourLabel('21:30'), '9:30 PM');
    assert.equal(format12HourLabel('', 'No time'), 'No time');
    assert.equal(format12HourLabel('bad-val', 'Pick time'), 'Pick time');
  });

  it('normalizes 12-hour and 24-hour Milo task times to HH:mm', () => {
    assert.equal(normalizeDueTime('19:30'), '19:30');
    assert.equal(normalizeDueTime('7:05'), '07:05');
    assert.equal(normalizeDueTime('19:30:00'), '19:30');
    assert.equal(normalizeDueTime('7pm'), '19:00');
    assert.equal(normalizeDueTime('9:30 am'), '09:30');
    assert.equal(normalizeDueTime('12:00 AM'), '00:00');
    assert.equal(normalizeDueTime('12:15 pm'), '12:15');
    assert.equal(normalizeDueTime('invalid'), '');
    assert.equal(normalizeDueTime('25:00'), '');
    assert.equal(normalizeDueTime(''), '');
  });
});
