import { BadRequestException } from '@nestjs/common';
import { EsgService } from './esg.service';

describe('EsgService', () => {
  const service = new EsgService();

  it('computes CO2 savings and EV/high-occupancy bonuses', () => {
    const result = service.calculateRideEsgImpact(
      20,
      3,
      { fuelType: 'Electric', capacity: 4 },
      true,
      true,
    );

    expect(result.co2SavedKg).toBe(10.26);
    expect(result.creditsEarned).toBe(84); // 24 + 25 (EV) + 10 (3+ pax) + 15 (recurring) + 10 (peak)
    expect(result.treesEquivalent).toBeGreaterThan(0);
  });

  it('throws BadRequestException for non-positive distance', () => {
    expect(() =>
      service.calculateRideEsgImpact(
        0,
        2,
        { fuelType: 'Hybrid', capacity: 4 },
        false,
        false,
      ),
    ).toThrow(BadRequestException);
  });

  it('returns penalty deductions', () => {
    expect(service.calculatePenaltyCredits('LateCancellation')).toBe(-25);
    expect(service.calculatePenaltyCredits('NoShow')).toBe(-50);
  });
});
