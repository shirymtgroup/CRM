import type { Meta, StoryObj } from '@storybook/react-vite';
import { Loaded } from './Loaded.tsx';

const refetch = () => Promise.reject(new Error('Stories do not load data'));
const names = (data: string[]) => <ul>{data.map((name) => <li key={name}>{name}</li>)}</ul>;

const meta = { title: 'UI/Loaded' } satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

export const Loading: Story = { render: () => <Loaded query={{ data: undefined, error: null, refetch }}>{names}</Loaded> };
export const Failed: Story = {
  render: () => <Loaded query={{ data: undefined, error: new Error('Could not reach the database'), refetch }}>{names}</Loaded>,
};
export const Ready: Story = { render: () => <Loaded query={{ data: ['Negev Irrigation', 'Galil Foods'], error: null, refetch }}>{names}</Loaded> };
