// Every story of every primitive must render in both languages without an error or a React warning.
// A story cannot go stale without failing here.

import { composeStories, setProjectAnnotations, type composeStory } from '@storybook/react-vite';
import { cleanup } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import preview from '../../../.storybook/preview.tsx';

type StoryModule = Parameters<typeof composeStories>[0];
type ComposedStory = ReturnType<typeof composeStory>;

const modules = import.meta.glob<StoryModule>('./*.stories.tsx', { eager: true });
setProjectAnnotations(preview);

describe.each(Object.entries(modules))('%s', (_file, module) => {
  const stories: [name: string, Story: ComposedStory][] = Object.entries(composeStories(module));

  it('has stories', () => {
    expect(stories.length).toBeGreaterThan(0);
  });

  it.each(stories)('renders %s in Hebrew and in English', async (_name, Story) => {
    const consoleError = vi.spyOn(console, 'error');
    for (const language of ['he', 'en']) {
      await Story.run({ globals: { language } });
      expect(document.documentElement).toHaveAttribute('lang', language);
      cleanup();
    }
    expect(consoleError).not.toHaveBeenCalled();
    consoleError.mockRestore();
  });
});
