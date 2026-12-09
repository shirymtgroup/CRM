import type { Preview } from '@storybook/react-vite';
import '@fontsource-variable/heebo';
import '../src/index.css';
import { TestProviders } from '../src/test/TestProviders.tsx';

const THEME_STORAGE_KEY = 'ymt.theme';

const preview: Preview = {
  // Toolbar switches: every primitive can be looked at in Hebrew (RTL) or English (LTR), light or dark.
  globalTypes: {
    language: {
      description: 'Language and direction',
      toolbar: { icon: 'globe', dynamicTitle: true, items: [{ value: 'he', title: 'עברית (RTL)' }, { value: 'en', title: 'English (LTR)' }] },
    },
    theme: {
      description: 'Theme',
      toolbar: { icon: 'mirror', dynamicTitle: true, items: [{ value: 'light', title: 'Light' }, { value: 'dark', title: 'Dark' }] },
    },
  },
  initialGlobals: { language: 'he', theme: 'light' },
  parameters: { layout: 'padded' },
  decorators: [
    (Story, context) => {
      const language = context.globals.language === 'en' ? 'en' : 'he';
      const theme = context.globals.theme === 'dark' ? 'dark' : 'light';
      // ThemeProvider reads the stored choice when it mounts; the key remounts it when the toolbar changes.
      window.localStorage.setItem(THEME_STORAGE_KEY, theme);
      return (
        <div key={theme} className="bg-canvas p-4 text-fg">
          <TestProviders language={language}><Story /></TestProviders>
        </div>
      );
    },
  ],
};

export default preview;
