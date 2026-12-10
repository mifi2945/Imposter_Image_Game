import '@mantine/core/styles.css';

import { Provider } from 'react-redux';
import { MantineProvider } from '@mantine/core';
import { Router } from './Router';
import { theme } from './theme';
import './styles/fever-dream.css';
import { bindStore } from '~/api';
import { ChaosProvider } from '~/components/Chaos/ChaosContext';
import { ChaosStage } from '~/components/Chaos/ChaosStage';
import { store } from '~/redux';

bindStore(store);

export default function App() {
  return (
    <Provider store={store}>
      <MantineProvider theme={theme} defaultColorScheme="dark">
        <ChaosProvider>
          <ChaosStage />
          <Router />
        </ChaosProvider>
      </MantineProvider>
    </Provider>
  );
}
