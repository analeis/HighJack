// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@solidjs/testing-library';
import userEvent from '@testing-library/user-event';
import { EntryPanel } from '../../src/components/EntryPanel.tsx';
import { gameStore } from '../../src/state/game-store.ts';

beforeEach(() => {
  gameStore.reset();
});

function renderEntry(over: Partial<Parameters<typeof EntryPanel>[0]> = {}) {
  const props = {
    name: 'Ace',
    setName: vi.fn(),
    onEnter: vi.fn(),
    onJoin: vi.fn(),
    busy: false,
    ...over,
  };
  render(() => <EntryPanel {...props} />);
  return props;
}

describe('EntryPanel', () => {
  it('keeps the labels and buttons the browser suite pins', () => {
    renderEntry();
    expect(screen.getByRole('heading', { name: 'Open a private table' })).toBeInTheDocument();
    expect(screen.getByLabelText('Display name')).toBeInTheDocument();
    expect(screen.getByLabelText('Match id')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Create a table' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Join' })).toBeDisabled();
  });

  it('shows the busy wording while creating a match', () => {
    renderEntry({ busy: true });
    expect(screen.getByRole('button', { name: 'Creating match…' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Join' })).toBeDisabled();
  });

  it('reports the display name as it is typed', async () => {
    const props = renderEntry();
    await userEvent.clear(screen.getByLabelText('Display name'));
    await userEvent.type(screen.getByLabelText('Display name'), 'Bit');
    expect(props.setName).toHaveBeenCalledWith('Bit');
  });

  it('joins by the id the player typed', async () => {
    const props = renderEntry();
    await userEvent.type(screen.getByLabelText('Match id'), 'm_abc');
    await userEvent.click(screen.getByRole('button', { name: 'Join' }));
    expect(props.onJoin).toHaveBeenCalledWith('m_abc');
  });

  it('surfaces a connection error as an alert', () => {
    gameStore.setLastError('action could not be sent');
    renderEntry();
    expect(screen.getByRole('alert')).toHaveTextContent('action could not be sent');
  });
});
