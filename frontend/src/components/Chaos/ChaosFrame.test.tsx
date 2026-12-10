import { render } from '@test-utils';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Provider } from 'react-redux';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { ChaosProvider } from './ChaosContext';
import { ChaosFrame } from './ChaosFrame';
import { CredentialsPage } from '~/pages/credentials/Credentials.page';
import { createStore } from '~/redux';

describe('ChaosFrame and CredentialsPage', () => {
  it('renders maximalist chaos controls, spawns popups, and keeps auth form interactive', async () => {
    const user = userEvent.setup();
    render(
      <Provider store={createStore()}>
        <MemoryRouter>
          <ChaosProvider>
            <ChaosFrame>
              <CredentialsPage />
            </ChaosFrame>
          </ChaosProvider>
        </MemoryRouter>
      </Provider>
    );

    expect(screen.getByText('Sign in or create an account')).toBeInTheDocument();
    expect(screen.getByLabelText(/^Username/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/^Password/i)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /POPUP/i }));
    expect(screen.getAllByLabelText('Close popup').length).toBeGreaterThan(0);

    await user.click(screen.getByRole('button', { name: /CLR\(/i }));
    await waitFor(() => {
      expect(screen.queryAllByLabelText('Close popup')).toHaveLength(0);
    });

    const chaosToggle = screen.getByRole('button', { name: /MAX/i });
    await user.click(chaosToggle);
    expect(screen.getByRole('button', { name: /MILD/i })).toBeInTheDocument();
  });
});
