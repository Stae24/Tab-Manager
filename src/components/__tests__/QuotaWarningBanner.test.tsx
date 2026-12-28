import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import userEvent from '@testing-library/user-event';
import React from 'react';

import { QuotaWarningBanner } from '../QuotaWarningBanner';

describe('QuotaWarningBanner', () => {
  it('shows the local storage message when sync is disabled', () => {
    render(<QuotaWarningBanner warningLevel="none" percentage={0} syncEnabled={false} />);
    expect(screen.getByText('Sync disabled - using local storage')).toBeInTheDocument();
  });

  it('shows dismiss button on the disabled banner only when a callback is given', async () => {
    const onDismiss = vi.fn();
    render(<QuotaWarningBanner warningLevel="none" percentage={0} syncEnabled={false} onDismiss={onDismiss} />);
    const buttons = screen.getAllByRole('button');
    expect(buttons).toHaveLength(1);
    await userEvent.click(buttons[0]);
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it('renders nothing when sync is on and warning level is none', () => {
    const { container } = render(
      <QuotaWarningBanner warningLevel="none" percentage={0.5} syncEnabled={true} />
    );
    expect(container.firstChild).toBeNull();
  });

  it('shows warning message and manage button', async () => {
    const onManage = vi.fn();
    render(
      <QuotaWarningBanner
        warningLevel="warning"
        percentage={0.75}
        syncEnabled={true}
        onManageStorage={onManage}
      />
    );
    expect(screen.getByText('Vault sync storage: 75% used')).toBeInTheDocument();
    await userEvent.click(screen.getByText('Manage'));
    expect(onManage).toHaveBeenCalledTimes(1);
  });

  it('shows critical message for critical level', () => {
    render(
      <QuotaWarningBanner warningLevel="critical" percentage={0.92} syncEnabled={true} />
    );
    expect(screen.getByText('Vault sync storage critical: 92% used')).toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });
});
