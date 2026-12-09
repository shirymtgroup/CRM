import type { Meta, StoryObj } from '@storybook/react-vite';
import { ExternalLink } from './ExternalLink.tsx';

const meta = { title: 'UI/ExternalLink', component: ExternalLink, args: { href: 'https://example.com/about' } } satisfies Meta<typeof ExternalLink>;
export default meta;
type Story = StoryObj<typeof meta>;

export const BareAddress: Story = {};
export const WithText: Story = { args: { children: 'אתר החברה' } };
