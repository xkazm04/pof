/** The names of the header's More and Search have to list what they really open. */
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
vi.mock('next/font/google', () => { const f = () => ({ className: 'm', variable: '--m' }); return { IBM_Plex_Mono: f, Inter: f, JetBrains_Mono: f }; });
import { LabOverflowMenu } from '@/components/layout-lab/LabOverflowMenu';
import { LabSearch } from '@/components/layout-lab/LabSearch';

afterEach(cleanup);

describe('the lab shell names what is there', () => {
  it('More does not offer the deleted legacy shell', () => {
    render(<LabOverflowMenu><button>One</button></LabOverflowMenu>);
    expect(screen.getByTestId('lab-overflow').getAttribute('aria-label')).not.toMatch(/legacy/i);
  });

  it('search does not ask for modules, which it cannot find', () => {
    render(<LabSearch open onClose={() => {}} currentEntityId={null} onSelectCatalog={() => {}} onNavigate={() => {}} />);
    const input = screen.getByTestId('lab-search-input');
    expect(input.getAttribute('aria-label')).not.toMatch(/module/i);
    expect(input.getAttribute('placeholder')).not.toMatch(/module/i);
  });
});
