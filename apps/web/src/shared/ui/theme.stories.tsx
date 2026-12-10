import type { Meta, StoryObj } from '@storybook/react-vite';
import { useOnline } from './online.tsx';
import { useTheme } from './theme.tsx';

const SWATCHES = ['bg-canvas', 'bg-surface', 'bg-sunken', 'bg-hover', 'bg-primary', 'bg-info-soft', 'bg-signal', 'bg-signal-soft', 'bg-success',
  'bg-success-soft', 'bg-danger', 'bg-danger-soft', 'bg-agent-soft', 'bg-selected', 'bg-raised', 'bg-chart', 'bg-chart-2'] as const;

function Demo() {
  const { preference, resolved, choose, preferences } = useTheme();
  const online = useOnline();
  return (
    <div className="space-y-4">
      <div role="radiogroup" aria-label="Theme" className="inline-flex rounded-[6px] border border-line-strong p-0.5">
        {preferences.map((option) => (
          <button key={option} type="button" role="radio" aria-checked={option === preference} onClick={() => choose(option)} className={`min-h-9 rounded-[4px] px-3 text-sm font-medium ${option === preference ? 'bg-primary text-on-primary' : ''}`}>
            {option}
          </button>
        ))}
      </div>
      <p className="text-sm text-muted">Resolved theme: {resolved} · Network: {online ? 'online' : 'offline'}</p>
      <ul className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {SWATCHES.map((swatch) => (
          <li key={swatch} className="flex items-center gap-2 text-[13px]"><span className={`h-8 w-8 rounded-[6px] border border-line ${swatch}`} />{swatch.replace('bg-', '')}</li>
        ))}
      </ul>
    </div>
  );
}

const meta = { title: 'UI/Theme and tokens', component: Demo } satisfies Meta<typeof Demo>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Switcher: Story = {};
