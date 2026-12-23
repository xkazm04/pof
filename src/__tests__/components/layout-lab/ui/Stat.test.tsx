import { describe, it, expect, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import { Stat } from '@/components/layout-lab/ui/Stat';

afterEach(cleanup);

describe('Stat', () => {
  it('renders label + value', () => {
    render(<Stat label="lifecycle" value="verified" />);
    expect(screen.getByText('lifecycle')).toBeTruthy();
    expect(screen.getByText('verified')).toBeTruthy();
  });
});
