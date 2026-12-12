import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import Welcome from './Welcome';

describe('Welcome', () => {
  it('shows an outcome-led empty state when no graph has been loaded yet', () => {
    const onRequestUpload = vi.fn();
    render(<Welcome onRequestUpload={onRequestUpload} />);

    expect(screen.getByRole('heading', { name: /follow a change/i })).toBeInTheDocument();
    expect(screen.getByText('Upload your project')).toBeInTheDocument();
    // Feature cards
    expect(screen.getByText('Trace a request')).toBeInTheDocument();
    expect(screen.getByText('Check the impact')).toBeInTheDocument();
    expect(screen.getByText('Prepare AI context')).toBeInTheDocument();
  });

  it('calls onRequestUpload when the empty state CTA is clicked', async () => {
    const user = userEvent.setup();
    const onRequestUpload = vi.fn();
    render(<Welcome onRequestUpload={onRequestUpload} />);

    await user.click(screen.getByText('Upload your project'));
    expect(onRequestUpload).toHaveBeenCalledTimes(1);
  });

  it('offers a zero-setup live demo CTA in the empty state', () => {
    render(<Welcome onLoadDemo={vi.fn()} />);

    expect(screen.getByRole('button', { name: /explore demo/i })).toBeInTheDocument();
  });

  it('calls onLoadDemo when the live demo CTA is clicked', async () => {
    const user = userEvent.setup();
    const onLoadDemo = vi.fn();
    render(<Welcome onLoadDemo={onLoadDemo} />);

    await user.click(screen.getByRole('button', { name: /explore demo/i }));
    expect(onLoadDemo).toHaveBeenCalledTimes(1);
  });

  it('does not render export controls before a graph is loaded', () => {
    render(<Welcome />);

    expect(screen.queryByRole('button', { name: 'Export' })).not.toBeInTheDocument();
    expect(screen.queryByRole('menuitem', { name: 'Export as PNG' })).not.toBeInTheDocument();
    expect(screen.queryByRole('menuitem', { name: 'Export as SVG' })).not.toBeInTheDocument();
  });

  it('opens the comparison instead of loading a sample graph', async () => {
    const user = userEvent.setup();
    const onLab = vi.fn();
    const onLoadDemo = vi.fn();
    render(<Welcome onLab={onLab} onLoadDemo={onLoadDemo} />);
    await user.click(screen.getByRole('button', { name: /Compare agents/ }));
    expect(onLab).toHaveBeenCalledOnce();
    expect(onLoadDemo).not.toHaveBeenCalled();
  });
});
