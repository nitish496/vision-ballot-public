import { voterFaceProofService as proof } from '../src/services/voterFaceProof.service';
import type { JwtPayload } from '../src/types/jwt.types';

describe('short-lived camera handoff', () => {
  const officer: JwtPayload = { userId: 'proof-officer', role: 'BOOTH_OFFICER', constituencyId: 'c', boothId: 'b' };
  afterEach(() => { jest.restoreAllMocks(); proof.clear(officer, 'v'); });
  test('bound to officer, booth, constituency, voter and current enrollment', () => {
    proof.issue(officer, 'v', 'enrolled-reference');
    expect(proof.valid(officer, 'v', 'enrolled-reference')).toBe(true);
    for (const field of ['userId', 'boothId', 'constituencyId']) {
      expect(proof.valid({ ...officer, [field]: 'other' }, 'v', 'enrolled-reference')).toBe(false);
    }
    expect(proof.valid(officer, 'other-voter', 'enrolled-reference')).toBe(false);
    expect(proof.valid(officer, 'v', 'changed-reference')).toBe(false);
    expect(proof.valid(officer, 'v', 'enrolled-reference')).toBe(false);
  });
  test('expires at two minutes and explicit invalidation prevents reuse', () => {
    const now = jest.spyOn(Date, 'now').mockReturnValue(1000);
    proof.issue(officer, 'v', 'ref');
    now.mockReturnValue(120999);
    expect(proof.valid(officer, 'v', 'ref')).toBe(true);
    now.mockReturnValue(121000);
    expect(proof.valid(officer, 'v', 'ref')).toBe(false);
    proof.issue(officer, 'v', 'ref');
    proof.clear(officer, 'v');
    expect(proof.valid(officer, 'v', 'ref')).toBe(false);
  });
});
