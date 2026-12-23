/** A header panel hangs from its trigger's right edge; on a phone that put its left part outside the window. */
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent } from '@testing-library/react';
vi.mock('next/font/google', () => { const f = () => ({ className: 'm', variable: '--m' }); return { IBM_Plex_Mono: f, Inter: f, JetBrains_Mono: f }; });
import { LabOverflowMenu } from '@/components/layout-lab/LabOverflowMenu';

afterEach(() => { cleanup(); vi.restoreAllMocks(); });
const openAt = (left: number, width: number) => {
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({ left, width, right: left + width, top: 0, bottom: 0, height: 0, x: left, y: 0, toJSON: () => ({}) });
  render(<LabOverflowMenu><button>One</button></LabOverflowMenu>);
  fireEvent.click(screen.getByTestId('lab-overflow'));
  return screen.getByTestId('lab-overflow-panel');
};

describe('header panels stay inside the window', () => {
  it('a panel that starts 79 px left of the window moves right by 87 px', () => {
    expect(openAt(-79, 359).style.right).toBe('-87px');
  });
  it('a panel that fits stays where it was', () => {
    expect(openAt(900, 359).style.right).toBe('0px');
  });
});
