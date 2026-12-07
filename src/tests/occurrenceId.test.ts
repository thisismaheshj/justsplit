import { describe, expect, it } from 'vitest';
import { deterministicId, recurringOccurrenceId } from '@/lib/id';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-8[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

describe('recurring occurrence ids', () => {
  it('are identical on every device for the same template and date', () => {
    const template = '5f0c2a8e-1b2c-4d3e-8f90-123456789abc';
    expect(recurringOccurrenceId(template, '2026-12-01')).toBe(recurringOccurrenceId(template, '2026-12-01'));
  });

  it('differ for another date or another template', () => {
    const ids = new Set<string>();
    for (let t = 0; t < 50; t += 1) {
      for (let d = 1; d <= 28; d += 1) {
        ids.add(recurringOccurrenceId(`template-${t}`, `2026-02-${String(d).padStart(2, '0')}`));
      }
    }
    expect(ids.size).toBe(50 * 28);
  });

  it('are well-formed UUIDs, which the database column requires', () => {
    for (const input of ['', 'a', 'recurring:x:2026-01-01', '✓ non-ascii']) {
      expect(deterministicId(input)).toMatch(UUID);
    }
  });
});
